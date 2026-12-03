import { Payment } from '../models/schemas/paymentSchema.js';

export const createPayment = (paymentData) => Payment.create(paymentData);

export const getPaymentByOrderId = (orderId) => Payment.findOne({ orderId }).lean();

export const updatePaymentStatus = (paymentId, status) =>
  Payment.findByIdAndUpdate(paymentId, { status }, { new: true }).lean();