import crypto from 'crypto';
import AppError from '../utils/appError.js';
import * as orderRepository from '../repositories/orderRepository.js';
import * as paymentRepository from '../repositories/paymentRepository.js';
import * as addressRepository from '../repositories/addressRepository.js';
import * as kitchenRepository from '../repositories/kitchenRepository.js';
import { checkServiceArea } from '../utils/serviceArea.js';
import * as geocoder from '../utils/geocoder.js';
import { getCachedRoute } from '../utils/roadRoute.js';
import { getPhotoUrl } from '../config/cloudinary.js';
import { notifyNewOrder } from '../socket.js';

const createOrder = async (user, body) => {
    // 1. The address must belong to this customer and not be deleted
    const address = await addressRepository.getAddress(user._id, body.addressId);
    if (!address) throw new AppError('Address not found', 404);

    // 2. Prices always come from the database, never from the request
    const meals = await orderRepository.getActiveMeals(body.items.map((item) => item.mealId));

    const orderItems = body.items.map(({ mealId, quantity }) => {
        const meal = meals.find((m) => String(m._id) === mealId);
        if (!meal) throw new AppError('One or more meals are not available', 400);

        return {
            mealId: meal._id,
            productName: meal.mealName,
            quantity,
            unitPriceInr: meal.priceInRupees,
            totalPriceInr: meal.priceInRupees * quantity,
            isEligibleBuyOneGiveOne: true,
            sponsoredChildMeals: quantity,
        };
    });

    // 3. One order can only use one kitchen
    const kitchenId = meals[0].kitchenId;
    if (meals.some((meal) => String(meal.kitchenId) !== String(kitchenId))) {
        throw new AppError('All meals in one order must be from the same kitchen', 400);
    }

    // 4. Phase one: only addresses inside the kitchen's delivery radius can order
    const kitchen = await kitchenRepository.getMyKitchen(kitchenId);
    if (!kitchen || kitchen.location?.latitude == null) {
        throw new AppError('This kitchen is not ready to take orders yet', 400);
    }

    const area = checkServiceArea(kitchen, address);
    if (!area.deliverable) {
        throw new AppError(
            `Sorry, we do not deliver to this address yet. We currently deliver within ${area.radiusKm} km of our kitchen`,
            422
        );
    }

    // The delivery OTP is not created here. It is created when the rider marks the order picked up
    const orderData = {
        customerId: user._id,
        addressId: address._id,
        paymentStatus: 'pending',
        kitchenId,
        totalAmountInr: orderItems.reduce((sum, item) => sum + item.totalPriceInr, 0),
        sponsoredMealsCount: orderItems.reduce((sum, item) => sum + item.sponsoredChildMeals, 0),
    };

    // 5. Random order number, try again if it already exists
    for (let attempt = 1; attempt <= 3; attempt += 1) {
        const orderNumber = `ZH-ORD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        try {
            const { order, items } = await orderRepository.createOrder({ ...orderData, orderNumber }, orderItems);

            // The delivery code never leaves the server at this stage
            const { deliveryOtp, deliveryOtpAttempts, ...safeOrder } = order;
            const created = { ...safeOrder, items };

            return created;
        } catch (error) {
            if (error.code !== 11000) throw error;
        }
    }
    throw new AppError('Could not create the order, please try again', 409);
};

const completeOrderPayment = async (orderId, customerId, payment) => {
    const currentOrder = await orderRepository.getOrderForPayment(orderId, customerId);
    if (!currentOrder) throw new AppError('Order not found', 404);
    if (currentOrder.paymentStatus === 'success' && String(currentOrder.paymentId) !== String(payment._id)) {
        throw new AppError('This order has already been paid', 409);
    }

    const order = await orderRepository.completeOrderPayment(
        orderId,
        customerId,
        payment._id,
        payment.method
    );
    if (!order) throw new AppError('Could not confirm payment for this order', 409);

    if (currentOrder.paymentStatus !== 'success') {
        const items = await orderRepository.getOrderItems(orderId);
        notifyNewOrder({ ...order, items });
    }
    return order;
};

const getCheckoutDetails = async (user, { kitchenId } = {}) => {
    const saved = await addressRepository.getMyAddresses(user._id);

    // With a kitchen id, every address says whether that kitchen delivers to it
    const kitchen = kitchenId ? await kitchenRepository.getMyKitchen(kitchenId) : null;
    const addresses = saved.map((address) => {
        if (!kitchen) return address;
        const { deliverable, distanceKm } = checkServiceArea(kitchen, address);
        return { ...address, isDeliverable: deliverable, distanceKm };
    });

    return {
        customer: { name: user.name, email: user.email || null, phone: user.phone || '' },
        addresses,
        defaultAddress: addresses.find((address) => address.isDefault) || addresses[0] || null,
        serviceRadiusKm: kitchen ? (kitchen.serviceRadiusKm ?? 5) : null,
    };
};

const getMyOrders = async (user, { page, limit }) => {
    const { orders, total } = await orderRepository.getMyOrders(user._id, (page - 1) * limit, limit);
    return { orders, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
};

const numberToWords = (value) => {
    const ones = [
        'Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
        'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
        'Seventeen', 'Eighteen', 'Nineteen',
    ];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const number = Math.floor(value);

    if (number < 20) return ones[number];
    if (number < 100) return `${tens[Math.floor(number / 10)]}${number % 10 ? ` ${ones[number % 10]}` : ''}`;
    if (number < 1000) {
        return `${ones[Math.floor(number / 100)]} Hundred${number % 100 ? ` ${numberToWords(number % 100)}` : ''}`;
    }

    const groups = [
        [10000000, 'Crore'],
        [100000, 'Lakh'],
        [1000, 'Thousand'],
    ];
    const [divisor, label] = groups.find(([size]) => number >= size);
    const whole = Math.floor(number / divisor);
    const remainder = number % divisor;
    return `${numberToWords(whole)} ${label}${remainder ? ` ${numberToWords(remainder)}` : ''}`;
};

const getReceipt = async (user, orderNumber) => {
    const order = await orderRepository.getReceiptOrder(orderNumber, user._id);
    if (!order) throw new AppError('Order not found', 404);
    if (order.paymentStatus !== 'success') throw new AppError('A receipt is available after successful payment', 409);

    const payment = await paymentRepository.getPaymentByOrderId(order._id);
    if (!payment || payment.status !== 'success' || !payment.paidAt) {
        throw new AppError('Payment receipt details are not available', 409);
    }

    const paidAt = new Date(payment.paidAt);
    if (Number.isNaN(paidAt.getTime())) throw new AppError('Payment receipt details are invalid', 500);
    const amount = Math.round(order.totalAmountInr);
    const receiptNumber = `ZH-RCT-${String(order._id).slice(-12).toUpperCase()}`;

    return {
        organization: {
            name: 'Zero Hunger Initiative',
            address: '',
            phone: '8919849687',
            email: 'zerohunger26@gmail.com',
            website: 'https://hungerfreeworld.org/',
        },
        receiptNumber,
        barcodeValue: receiptNumber,
        orderNumber: order.orderNumber,
        status: 'paid',
        currency: 'INR',
        paidAt: paidAt.toISOString(),
        paidAtDisplay: paidAt.toLocaleString('en-IN', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true,
            timeZone: 'Asia/Kolkata',
        }),
        customerName: order.customerName || '',
        paymentMethod: payment.method,
        transactionReference: payment.transactionReference,
        items: order.items.map((item) => ({
            productName: item.productName,
            quantity: item.quantity,
            unitPriceInr: item.unitPriceInr,
            lineTotalInr: item.totalPriceInr,
        })),
        subtotalInr: order.items.reduce((sum, item) => sum + item.totalPriceInr, 0),
        totalAmountInr: amount,
        amountInWords: `Rupees ${numberToWords(amount)} Only`,
        sponsoredMealsCount: order.sponsoredMealsCount,
        thankYouMessage: 'Thank you! We hope to see you again.',
    };
};

const reverseGeocode = async (point) => geocoder.reverseGeocode(point);

const trackLiveOrder = async (user, orderNumber) => {
    const order = await orderRepository.trackLiveOrder(orderNumber, user._id);
    if (!order) throw new AppError('Order not found', 404);

    const status = order.customerMealStatus;
    const isFinished = status === 'delivered' || status === 'cancelled';
    const times = order.statusTimestamps || {};

    const timeline =
        status === 'cancelled'
            ? [
                { status: 'confirmed', at: order.createdAt },
                { status: 'cancelled', at: times.cancelledAt || null },
            ]
            : [
                { status: 'confirmed', at: order.createdAt },
                { status: 'preparing', at: times.preparingAt || null },
                { status: 'readyforpickup', at: times.readyAt || null },
                { status: 'outfordelivery', at: times.outForDeliveryAt || null },
                { status: 'delivered', at: times.deliveredAt || null },
            ];

    const destination = order.deliveryLocation?.latitude != null ? order.deliveryLocation : null;
    const kitchenPoint = order.kitchen?.location?.latitude != null ? order.kitchen.location : null;
    const kitchen = order.kitchen
        ? { name: order.kitchen.name, address: order.kitchen.address, location: kitchenPoint }
        : null;
    let rider = null;
    let toKitchen = null;
    let toCustomer = null;
    let toCustomerIsFallback = false;
    let estimatedDeliveryAt = null;

    const riderInfo = order.delivery?.rider;
    const riderLocation = riderInfo?.currentLocation || {};
    const updatedAt = riderLocation.updatedAt ? new Date(riderLocation.updatedAt) : null;
    const isLocationStale = !updatedAt || Date.now() - updatedAt.getTime() > 2 * 60 * 1000;

    // An old position is never used for a live route, ETA or marker.
    const riderPoint = riderLocation.latitude != null && !isLocationStale ? riderLocation : null;

    if (riderInfo) {
        rider = {
            name: riderInfo.name,
            phone: riderInfo.phone,
            vehicleType: riderInfo.vehicleType,
            vehicleNumber: riderInfo.vehicleNumber,
            status: order.delivery.status,
            acceptedAt: order.delivery.acceptedAt || null,
            pickedUpAt: order.delivery.pickedUpAt || null,
            currentLocation: {
                latitude: riderPoint ? riderLocation.latitude : null,
                longitude: riderPoint ? riderLocation.longitude : null,
                heading: riderPoint ? (riderLocation.heading ?? null) : null,
                updatedAt,
            },
            isLocationStale,
        };
    }

    // Keep a kitchen-to-customer route visible while the rider's GPS is unavailable.
    if (destination && status === 'outfordelivery') {
        if (riderPoint) {
            toCustomer = await getCachedRoute(order.orderNumber, 'rider-to-customer', riderPoint, destination);
        } else if (kitchenPoint) {
            toCustomer = await getCachedRoute(order.orderNumber, 'kitchen-to-customer', kitchenPoint, destination);
            toCustomerIsFallback = Boolean(toCustomer);
        }
    } else if (destination && status !== 'outfordelivery' && status !== 'cancelled' && kitchenPoint) {
        if (!isFinished && riderPoint) {
            toKitchen = await getCachedRoute(order.orderNumber, 'rider-to-kitchen', riderPoint, kitchenPoint);
        }
        toCustomer = await getCachedRoute(order.orderNumber, 'kitchen-to-customer', kitchenPoint, destination);
    }

    if (!isFinished) {
        // Estimated delivery time
        if (status === 'outfordelivery' && toCustomer && !toCustomerIsFallback) {
            estimatedDeliveryAt = new Date(Date.now() + toCustomer.durationSeconds * 1000);
        } else if (status === 'readyforpickup' && toKitchen && toCustomer) {
            estimatedDeliveryAt = new Date(Date.now() + (toKitchen.durationSeconds + toCustomer.durationSeconds) * 1000);
        } else if (status === 'outfordelivery') {
            // No live route, use the saved estimate
            estimatedDeliveryAt = order.estimatedDeliveryAt || null;
        }
    }

    return {
        orderNumber: order.orderNumber,
        customerName: order.customerName,
        customerMealStatus: status,
        paymentStatus: order.paymentStatus,
        totalAmountInr: order.totalAmountInr,
        sponsoredMealsCount: order.sponsoredMealsCount,
        placedAt: order.createdAt,
        estimatedDeliveryAt,
        timeline,
        destination,
        kitchen,
        rider,
        deliveryPhotoUrl: order.delivery?.photoUrl || getPhotoUrl(order.delivery?.photoPublicId) || null,
        routes: { toKitchen, toCustomer },
        items: order.items,
        canEditDetails: status === 'confirmed' || status === 'preparing',
        canCancel: status === 'confirmed' && order.paymentStatus !== 'success' && !order.paymentStartedAt,
        // The code exists only after pickup, and is shown only while the order is out for delivery
        deliveryOtp: status === 'outfordelivery' ? order.deliveryOtp || null : null,
    };
};

const cancelOrder = async (user, orderNumber) => {
    const order = await orderRepository.cancelOrder(orderNumber, user._id);
    if (!order) throw new AppError('Order not found, or it can no longer be cancelled (for example, payment has started)', 404);
    return order;
};

// Delivers this order to another saved address of the same customer
const updateDeliveryDetails = async (user, orderNumber, { addressId }) => {
    const address = await addressRepository.getAddress(user._id, addressId);
    if (!address) throw new AppError('Address not found', 404);

    // The new address must also be inside the kitchen's delivery radius
    const current = await orderRepository.getOrderKitchenId(orderNumber, user._id);
    if (!current) throw new AppError('Order not found or can no longer be changed', 404);

    const kitchen = await kitchenRepository.getMyKitchen(current.kitchenId);
    if (!kitchen || kitchen.location?.latitude == null) {
        throw new AppError('This kitchen is not ready to take orders yet', 400);
    }

    const area = checkServiceArea(kitchen, address);
    if (!area.deliverable) {
        throw new AppError(
            `Sorry, we do not deliver to this address yet. We currently deliver within ${area.radiusKm} km of our kitchen`,
            422
        );
    }

    const order = await orderRepository.updateDeliveryDetails(orderNumber, user._id, address._id);
    if (!order) throw new AppError('Order not found or can no longer be changed', 404);
    return order;
};

const getAllOrders = async ({ customerMealStatus, paymentStatus, search, from, to, page, limit }) => {
    const filter = { isDeleted: false };
    if (customerMealStatus) filter.customerMealStatus = customerMealStatus;
    if (paymentStatus) filter.paymentStatus = paymentStatus;
    if (from) filter.createdAt = { ...filter.createdAt, $gte: from };
    if (to) filter.createdAt = { ...filter.createdAt, $lte: to };
    if (search) filter.orderNumber = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

    const { orders, total } = await orderRepository.getAllOrders(filter, (page - 1) * limit, limit);
    return { orders, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
};

const getOrderById = async (orderId) => {
    const order = await orderRepository.getOrderById(orderId);
    if (!order) throw new AppError('Order not found', 404);
    return {
        ...order,
        deliveries: order.deliveries.map((delivery) => {
            const { photoPublicId, ...deliveryDetails } = delivery;
            return {
                ...deliveryDetails,
                photoUrl: delivery.photoUrl || getPhotoUrl(photoPublicId) || '',
            };
        }),
    };
};

const getOrderStats = async () => {
    // Start of today in Indian time (IST = UTC + 5:30)
    const offset = 5.5 * 60 * 60 * 1000;
    const istNow = new Date(Date.now() + offset);
    istNow.setUTCHours(0, 0, 0, 0);
    const startOfToday = new Date(istNow.getTime() - offset);

    const stats = await orderRepository.getOrderStats(startOfToday);
    return {
        totalOrders: stats.total[0]?.count || 0,
        ordersToday: stats.today[0]?.count || 0,
        byMealStatus: Object.fromEntries(stats.byMealStatus.map(({ _id, count }) => [_id, count])),
        byPaymentStatus: Object.fromEntries(stats.byPaymentStatus.map(({ _id, count }) => [_id, count])),
    };
};

export {
    createOrder,
    completeOrderPayment,
    getCheckoutDetails,
    getMyOrders,
    getReceipt,
    reverseGeocode,
    trackLiveOrder,
    cancelOrder,
    updateDeliveryDetails,
    getAllOrders,
    getOrderById,
    getOrderStats,
};