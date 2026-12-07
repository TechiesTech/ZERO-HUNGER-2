import { Payment } from '../models/schemas/paymentSchema.js';

const createPayment = (paymentData) => Payment.create(paymentData);

const getPaymentByOrderId = (orderId) => Payment.findOne({ orderId }).lean();

const updatePaymentStatus = (paymentId, status) =>
  Payment.findByIdAndUpdate(paymentId, { status }, { new: true }).lean();

const setReceiptNumberIfMissing = (paymentId, receiptNumber) =>
  Payment.findOneAndUpdate(
    {
      _id: paymentId,
      $or: [
        { receiptNumber: { $exists: false } },
        { receiptNumber: null },
        { receiptNumber: '' },
      ],
    },
    { $set: { receiptNumber } },
    { new: true }
  ).lean();

const claimReceiptEmail = (paymentId, staleBefore) =>
  Payment.findOneAndUpdate(
    {
      _id: paymentId,
      $or: [
        { receiptEmailStatus: { $in: ['pending', 'failed'] } },
        { receiptEmailStatus: { $exists: false } },
        { receiptEmailStatus: 'sending', receiptEmailAttemptedAt: { $lt: staleBefore } },
      ],
    },
    {
      $set: {
        receiptEmailStatus: 'sending',
        receiptEmailAttemptedAt: new Date(),
        receiptEmailError: '',
      },
    },
    { new: true }
  ).lean();

const updateReceiptEmailStatus = (paymentId, status, error = '') =>
  Payment.findByIdAndUpdate(
    paymentId,
    {
      $set: {
        receiptEmailStatus: status,
        receiptEmailSentAt: status === 'sent' ? new Date() : null,
        receiptEmailError: error.slice(0, 300),
      },
    },
    { new: true }
  ).lean();

export {
  createPayment,
  getPaymentByOrderId,
  updatePaymentStatus,
  setReceiptNumberIfMissing,
  claimReceiptEmail,
  updateReceiptEmailStatus,
};