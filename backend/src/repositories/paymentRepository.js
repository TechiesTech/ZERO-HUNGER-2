import { Payment } from '../models/schemas/paymentSchema.js';

const createPayment = (paymentData) => Payment.create(paymentData);

const getPaymentByOrderId = (orderId) => Payment.findOne({ orderId }).lean();

const updatePaymentStatus = (paymentId, status) =>
  Payment.findByIdAndUpdate(paymentId, { status }, { new: true }).lean();

export { createPayment, getPaymentByOrderId, updatePaymentStatus };