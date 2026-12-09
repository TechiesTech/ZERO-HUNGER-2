import mongoose from 'mongoose';
import { Meal } from '../models/schemas/mealSchema.js';
import { Order } from '../models/schemas/orderSchema.js';
import { OrderItem } from '../models/schemas/orderItemSchema.js';
import { User } from '../models/schemas/userSchema.js';

const toId = (id) => new mongoose.Types.ObjectId(String(id));

// Adds customer details from users
const customerStages = [
    {
        $lookup: {
            from: 'users',
            localField: 'customerId',
            foreignField: '_id',
            pipeline: [{ $project: { _id: 0, name: 1, email: 1, phone: 1 } }],
            as: 'customer',
        },
    },
    { $set: { customer: { $arrayElemAt: ['$customer', 0] } } },
];

// Adds deliveryAddress from the customer's saved addresses (deleted ones stay, so old orders still find theirs)
const addressStages = [
    {
        $lookup: {
            from: 'addresses',
            localField: 'customerId',
            foreignField: 'userId',
            let: { orderAddressId: '$addressId' },
            pipeline: [
                {
                    $project: {
                        _id: 0,
                        address: {
                            $arrayElemAt: [
                                {
                                    $filter: {
                                        input: '$addresses',
                                        as: 'saved',
                                        cond: { $eq: ['$$saved._id', '$$orderAddressId'] },
                                    },
                                },
                                0,
                            ],
                        },
                    },
                },
            ],
            as: 'savedAddress',
        },
    },
    { $set: { deliveryAddress: { $arrayElemAt: ['$savedAddress.address', 0] } } },
    { $unset: ['savedAddress', 'deliveryAddress.isDefault', 'deliveryAddress.isDeleted'] },
];

const itemStage = { $lookup: { from: 'orderItems', localField: '_id', foreignField: 'orderId', as: 'items' } };

// Meals that are available (one find, one database call)
const getActiveMeals = async (mealIds) => {
    return Meal.find({ _id: { $in: mealIds }, isDeleted: false, isAvailable: true })
        .select('mealName priceInRupees kitchenId')
        .lean();
};

// Saves the order, then its items (two writes, no transaction)
const createOrder = async (orderData, orderItems) => {
    const order = await Order.create(orderData);

    try {
        const items = await OrderItem.insertMany(orderItems.map((item) => ({ ...item, orderId: order._id })));
        return { order: order.toObject(), items: items.map((item) => item.toObject()) };
    } catch (error) {
        // Items failed, so remove the order to avoid an order with no items
        await Order.deleteOne({ _id: order._id });
        throw error;
    }
};

const getOrderForPayment = (orderId, customerId) =>
    Order.findOne({ _id: orderId, customerId, isDeleted: false })
        .select('_id customerId totalAmountInr paymentStatus paymentId paymentMethod customerMealStatus orderNumber kitchenId createdAt')
        .lean();

const completeOrderPayment = (orderId, customerId, paymentId, paymentMethod) =>
    Order.findOneAndUpdate(
        {
            _id: orderId,
            customerId,
            isDeleted: false,
            $or: [
                { paymentStatus: 'pending', customerMealStatus: 'confirmed' },
                { paymentStatus: 'success', paymentId },
            ],
        },
        { $set: { paymentStatus: 'success', paymentMethod, paymentId } },
        { new: true, runValidators: true }
    ).lean();

const getOrderItems = (orderId) =>
    OrderItem.find({ orderId }).select('productName quantity').lean();

const getReceiptDetails = async (orderNumber, customerId) => {
    const order = await Order.findOne({
        orderNumber: String(orderNumber).trim().toUpperCase(),
        customerId,
        isDeleted: false,
        paymentStatus: 'success',
    })
        .select('_id customerId paymentId orderNumber totalAmountInr sponsoredMealsCount createdAt')
        .lean();

    if (!order) return null;

    const [customer, items] = await Promise.all([
        User.findById(order.customerId).select('name email').lean(),
        OrderItem.find({ orderId: order._id })
            .select('productName quantity unitPriceInr totalPriceInr')
            .sort({ createdAt: 1, _id: 1 })
            .lean(),
    ]);

    return { order, customer, items };
};

// Orders of one customer with items and delivery address, newest first
const getMyOrders = async (customerId, skip, limit) => {
    const [result] = await Order.aggregate([
        { $match: { customerId: toId(customerId), isDeleted: false } },
        { $sort: { createdAt: -1 } },
        {
            $facet: {
                orders: [
                    { $skip: skip },
                    { $limit: limit },
                    itemStage,
                    ...addressStages,
                    {
                        $set: {
                            deliveryOtp: {
                                $cond: {
                                    if: { $eq: ['$customerMealStatus', 'outfordelivery'] },
                                    then: '$deliveryOtp',
                                    else: null,
                                },
                            },
                        },
                    },
                    {
                        $unset: [
                            'customerId',
                            'paymentId',
                            'assignedRiderId',
                            'kitchenId',
                            'isDeleted',
                            'deletedAt',
                            'items.orderId',
                            'deliveryOtpAttempts',
                        ],
                    },
                ],
                total: [{ $count: 'count' }],
            },
        },
    ]);

    return { orders: result.orders, total: result.total[0]?.count || 0 };
};

const getReceiptOrder = async (orderNumber, customerId) => {
    const [order] = await Order.aggregate([
        {
            $match: {
                orderNumber: String(orderNumber).trim().toUpperCase(),
                customerId: toId(customerId),
                isDeleted: false,
            },
        },
        ...customerStages,
        itemStage,
        {
            $project: {
                _id: 1,
                orderNumber: 1,
                customerName: '$customer.name',
                paymentStatus: 1,
                paymentMethod: 1,
                totalAmountInr: 1,
                sponsoredMealsCount: 1,
                createdAt: 1,
                items: {
                    $map: {
                        input: '$items',
                        as: 'item',
                        in: {
                            productName: '$$item.productName',
                            quantity: '$$item.quantity',
                            unitPriceInr: '$$item.unitPriceInr',
                            totalPriceInr: '$$item.totalPriceInr',
                        },
                    },
                },
            },
        },
    ]);

    return order || null;
};

const trackLiveOrder = async (orderNumber, customerId) => {
    const [order] = await Order.aggregate([
        {
            $match: {
                orderNumber: String(orderNumber).trim().toUpperCase(),
                customerId: toId(customerId),
                isDeleted: false,
            },
        },
        ...customerStages,
        ...addressStages,
        itemStage,
        {
            $lookup: {
                from: 'kitchens',
                localField: 'kitchenId',
                foreignField: '_id',
                pipeline: [
                    {
                        $lookup: {
                            from: 'users',
                            localField: 'user',
                            foreignField: '_id',
                            pipeline: [{ $project: { _id: 0, name: 1 } }],
                            as: 'account',
                        },
                    },
                    { $project: { _id: 0, name: { $arrayElemAt: ['$account.name', 0] }, address: 1, location: 1 } },
                ],
                as: 'kitchen',
            },
        },
        {
            $lookup: {
                from: 'deliveries',
                localField: '_id',
                foreignField: 'orderId',
                pipeline: [
                    { $sort: { createdAt: -1 } },
                    { $limit: 1 },
                    {
                        $lookup: {
                            from: 'riders',
                            localField: 'riderId',
                            foreignField: '_id',
                            pipeline: [
                                {
                                    $lookup: {
                                        from: 'users',
                                        localField: 'userId',
                                        foreignField: '_id',
                                        pipeline: [{ $project: { _id: 0, name: 1, phone: 1 } }],
                                        as: 'account',
                                    },
                                },
                                {
                                    $project: {
                                        _id: 0,
                                        name: { $arrayElemAt: ['$account.name', 0] },
                                        phone: { $arrayElemAt: ['$account.phone', 0] },
                                        vehicleType: 1,
                                        vehicleNumber: 1,
                                        currentLocation: 1,
                                    },
                                },
                            ],
                            as: 'rider',
                        },
                    },
                    {
                        $project: {
                            _id: 0,
                            status: 1,
                            acceptedAt: 1,
                            pickedUpAt: 1,
                            photoUrl: 1,
                            photoPublicId: 1,
                            rider: { $arrayElemAt: ['$rider', 0] },
                        },
                    },
                ],
                as: 'deliveries',
            },
        },
        {
            $project: {
                _id: 0,
                orderNumber: 1,
                customerName: '$customer.name',
                customerMealStatus: 1,
                paymentStatus: 1,
                paymentStartedAt: 1,
                totalAmountInr: 1,
                sponsoredMealsCount: 1,
                createdAt: 1,
                estimatedDeliveryAt: 1,
                deliveryOtp: 1,
                statusTimestamps: 1,
                deliveryLocation: '$deliveryAddress.location',
                kitchen: { $arrayElemAt: ['$kitchen', 0] },
                delivery: { $arrayElemAt: ['$deliveries', 0] },
                items: {
                    $map: {
                        input: '$items',
                        as: 'item',
                        in: {
                            productName: '$$item.productName',
                            quantity: '$$item.quantity',
                            unitPriceInr: '$$item.unitPriceInr',
                            totalPriceInr: '$$item.totalPriceInr',
                            sponsoredChildMeals: '$$item.sponsoredChildMeals',
                        },
                    },
                },
            },
        },
    ]);

    return order || null;
};

const cancelOrder = async (orderNumber, customerId) => {
    return Order.findOneAndUpdate(
        {
            orderNumber,
            customerId,
            isDeleted: false,
            customerMealStatus: 'confirmed',
            paymentStatus: { $ne: 'success' },
            paymentStartedAt: null,
        },
        { $set: { customerMealStatus: 'cancelled', 'statusTimestamps.cancelledAt': new Date() } },
        { new: true }
    )
        .select('orderNumber customerMealStatus')
        .lean();
};

// Called just before Razorpay Checkout opens. After this the customer can no longer cancel the order.
// matchedCount is 0 if the order was cancelled or paid in the meantime
const markPaymentStarted = async (orderId, customerId) => {
    return Order.updateOne(
        { _id: orderId, customerId, isDeleted: false, customerMealStatus: 'confirmed', paymentStatus: 'pending' },
        { $set: { paymentStartedAt: new Date() } }
    );
};

// Used only when the payment order could not be created, so the customer can cancel again
const clearPaymentStarted = async (orderId, customerId) => {
    return Order.updateOne(
        { _id: orderId, customerId, isDeleted: false, paymentStatus: 'pending' },
        { $set: { paymentStartedAt: null } }
    );
};

const updateDeliveryDetails = async (orderNumber, customerId, addressId) => {
    return Order.findOneAndUpdate(
        {
            orderNumber,
            customerId,
            isDeleted: false,
            customerMealStatus: { $in: ['confirmed', 'preparing'] },
        },
        { $set: { addressId } },
        { new: true }
    )
        .select('orderNumber customerMealStatus addressId')
        .lean();
};

// The kitchen of one of this customer's orders (used to check a new delivery address)
const getOrderKitchenId = async (orderNumber, customerId) => {
    return Order.findOne({ orderNumber, customerId, isDeleted: false }).select('kitchenId').lean();
};

// Admin list with customer name, phone and delivery address
const getAllOrders = async (filter, skip, limit) => {
    const [result] = await Order.aggregate([
        { $match: filter },
        { $sort: { createdAt: -1 } },
        {
            $facet: {
                orders: [{ $skip: skip }, { $limit: limit }, ...customerStages, ...addressStages, { $unset: ['deliveryOtp'] }],
                total: [{ $count: 'count' }],
            },
        },
    ]);

    return { orders: result.orders, total: result.total[0]?.count || 0 };
};

const getOrderById = async (orderId) => {
    const [order] = await Order.aggregate([
        { $match: { _id: toId(orderId), isDeleted: false } },
        itemStage,
        ...customerStages,
        ...addressStages,
        { $unset: ['deliveryOtp'] },
        {
            $lookup: {
                from: 'deliveries',
                localField: '_id',
                foreignField: 'orderId',
                pipeline: [
                    { $sort: { createdAt: 1 } },
                    {
                        $lookup: {
                            from: 'riders',
                            localField: 'riderId',
                            foreignField: '_id',
                            pipeline: [
                                {
                                    $lookup: {
                                        from: 'users',
                                        localField: 'userId',
                                        foreignField: '_id',
                                        pipeline: [{ $project: { _id: 0, name: 1, phone: 1 } }],
                                        as: 'account',
                                    },
                                },
                                {
                                    $project: {
                                        _id: 0,
                                        name: { $arrayElemAt: ['$account.name', 0] },
                                        phone: { $arrayElemAt: ['$account.phone', 0] },
                                    },
                                },
                            ],
                            as: 'rider',
                        },
                    },
                    { $set: { rider: { $arrayElemAt: ['$rider', 0] } } },
                ],
                as: 'deliveries',
            },
        },
    ]);

    return order || null;
};

const getOrderStats = async (startOfToday) => {
    const [stats] = await Order.aggregate([
        { $match: { isDeleted: false } },
        {
            $facet: {
                total: [{ $count: 'count' }],
                today: [{ $match: { createdAt: { $gte: startOfToday } } }, { $count: 'count' }],
                byMealStatus: [{ $group: { _id: '$customerMealStatus', count: { $sum: 1 } } }],
                byPaymentStatus: [{ $group: { _id: '$paymentStatus', count: { $sum: 1 } } }],
            },
        },
    ]);

    return stats;
};

export {
    getActiveMeals,
    createOrder,
    getMyOrders,
    getReceiptOrder,
    trackLiveOrder,
    cancelOrder,
    markPaymentStarted,
    clearPaymentStarted,
    updateDeliveryDetails,
    getOrderKitchenId,
    getAllOrders,
    getOrderById,
    getOrderStats,
    getOrderForPayment,
    completeOrderPayment,
    getOrderItems,
    getReceiptDetails,
};