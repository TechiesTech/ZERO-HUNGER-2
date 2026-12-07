import crypto from 'crypto';
import Razorpay from 'razorpay';
import AppError from '../utils/appError.js';
import * as paymentRepository from '../repositories/paymentRepository.js';
import * as orderRepository from '../repositories/orderRepository.js';

const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } = process.env;

if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
  console.warn('Razorpay keys not configured. Payment features will be disabled.');
}

const razorpay =
  RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET
    ? new Razorpay({ key_id: RAZORPAY_KEY_ID, key_secret: RAZORPAY_KEY_SECRET })
    : null;

const requireGateway = () => {
  if (!razorpay) throw new AppError('Payment service not configured', 503);
};

// Step 1: create a Razorpay order (called before opening Checkout)
const createRazorpayOrder = async (orderId, customerId) => {
  requireGateway();

  const orderRecord = await orderRepository.getOrderForPayment(orderId, customerId);
  if (!orderRecord) throw new AppError('Order not found', 404);
  if (orderRecord.customerMealStatus === 'cancelled') {
    throw new AppError('This order has been cancelled', 409);
  }
  if (orderRecord.paymentStatus !== 'pending') {
    throw new AppError('This order is not awaiting payment', 409);
  }

  // From here the customer can no longer cancel. matchedCount 0 means it was cancelled or paid a moment ago
  const started = await orderRepository.markPaymentStarted(orderId, customerId);
  if (started.matchedCount === 0) throw new AppError('This order can no longer be paid', 409);

  try {
    const order = await razorpay.orders.create({
      amount: Math.round(orderRecord.totalAmountInr * 100), // rupees to paise
      currency: 'INR',
      receipt: `rcpt_${orderId}`.slice(0, 40),
      notes: { orderId: String(orderId) }, // links this payment to your internal order
    });

    return {
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: RAZORPAY_KEY_ID, // public key, safe for the frontend
    };
  } catch (error) {
    console.error('Razorpay order creation failed:', error);
    await orderRepository.clearPaymentStarted(orderId, customerId);
    throw new AppError('Failed to create payment order', 500);
  }
};

// Step 3: verify the payment after Checkout succeeds
const verifyPayment = async (razorpayOrderId, razorpayPaymentId, razorpaySignature, orderId, customerId) => {
  requireGateway();

  const orderRecord = await orderRepository.getOrderForPayment(orderId, customerId);
  if (!orderRecord) throw new AppError('Order not found', 404);

  // 1) Check the signature
  const expected = crypto
    .createHmac('sha256', RAZORPAY_KEY_SECRET)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  const a = Buffer.from(expected);
  const b = Buffer.from(String(razorpaySignature));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new AppError('Invalid payment signature', 400);
  }

  // 2) Fetch the order and payment from Razorpay
  let order;
  let payment;
  try {
    [order, payment] = await Promise.all([
      razorpay.orders.fetch(razorpayOrderId),
      razorpay.payments.fetch(razorpayPaymentId),
    ]);
  } catch (error) {
    const statusCode = Number(error?.statusCode) || null;
    const code = error?.error?.code || null;
    const description = statusCode === 401 || statusCode === 403
      ? 'Razorpay rejected the server credentials. Check that the backend key ID and secret are a matching pair for the same mode as Checkout.'
      : 'Razorpay could not retrieve the order or payment details.';

    console.error('Razorpay payment verification lookup failed:', { statusCode, code, description });
    throw new AppError(description, 502);
  }

  // 3) Make sure everything matches
  if (order.notes?.orderId !== String(orderId)) {
    throw new AppError('Payment does not belong to this order', 400);
  }
  if (payment.order_id !== razorpayOrderId) {
    throw new AppError('Payment does not match Razorpay order', 400);
  }
  if (order.amount !== Math.round(orderRecord.totalAmountInr * 100) || payment.amount !== order.amount || payment.currency !== 'INR') {
    throw new AppError('Payment amount does not match this order', 400);
  }
  if (payment.status !== 'captured') {
    throw new AppError(`Payment not successful: ${payment.status}`, 400);
  }

  return {
    gatewayName: 'razorpay',
    gatewayOrderId: razorpayOrderId,
    transactionReference: payment.id,
    amountInr: payment.amount / 100,
    method: payment.method,
    status: 'success',
    paidAt: new Date(payment.created_at * 1000), // Razorpay gives seconds
  };
};

const createReceiptNumber = () => `ZH-RCT-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

const ensureReceiptNumber = async (payment) => {
  if (payment.receiptNumber) return payment;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const updated = await paymentRepository.setReceiptNumberIfMissing(
        payment._id,
        createReceiptNumber()
      );
      if (updated?.receiptNumber) return updated;

      const latest = await paymentRepository.getPaymentByOrderId(payment.orderId);
      if (latest?.receiptNumber) return latest;
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }

  throw new AppError('Could not assign a receipt number', 500);
};

// Save the payment record in MongoDB
const savePayment = async (orderId, paymentData) => {
  const record = {
    orderId,
    amountInr: paymentData.amountInr,
    method: paymentData.method,
    status: paymentData.status,
    gatewayName: paymentData.gatewayName,
    gatewayOrderId: paymentData.gatewayOrderId,
    transactionReference: paymentData.transactionReference,
    paidAt: paymentData.paidAt,
  };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await paymentRepository.createPayment({
        ...record,
        receiptNumber: createReceiptNumber(),
      });
    } catch (error) {
      if (error.code !== 11000) {
        console.error('Failed to save payment record:', error);
        throw new AppError('Failed to save payment record', 500);
      }

      const existingPayment = await paymentRepository.getPaymentByOrderId(orderId);
      if (existingPayment) {
        if (
          existingPayment.gatewayOrderId === paymentData.gatewayOrderId &&
          existingPayment.transactionReference === paymentData.transactionReference
        ) {
          return ensureReceiptNumber(existingPayment);
        }
        throw new AppError('A different payment is already recorded for this order', 409);
      }

      if (!error.keyPattern?.receiptNumber || attempt === 2) {
        throw new AppError('This payment is already recorded', 409);
      }
    }
  }

  throw new AppError('Could not assign a receipt number', 500);
};

// A customer can read only the payment of their own order. An admin can read any
const getPaymentByOrderId = async (orderId, user) => {
  if (!user.roles.includes('admin')) {
    const ownOrder = await orderRepository.getOrderForPayment(orderId, user._id);
    if (!ownOrder) throw new AppError('Order not found', 404);
  }

  try {
    return await paymentRepository.getPaymentByOrderId(orderId);
  } catch (error) {
    console.error('Failed to fetch payment:', error);
    throw new AppError('Failed to fetch payment details', 500);
  }
};

export {
  createRazorpayOrder,
  verifyPayment,
  savePayment,
  getPaymentByOrderId,
  ensureReceiptNumber,
};