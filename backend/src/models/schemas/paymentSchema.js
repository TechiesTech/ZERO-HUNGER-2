import mongoose from 'mongoose';

const { Schema } = mongoose;

const paymentSchema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, ref: 'Orders', required: true },
    amountInr: { type: Number, required: true, min: 1 },
    method: {
      type: String,
      required: true,
      enum: ['upi', 'card', 'netbanking', 'wallet', 'emi', 'paylater'],
    },
    status: { type: String, enum: ['pending', 'success', 'failed'], default: 'pending' },
    gatewayName: { type: String, trim: true, default: '' },
    gatewayOrderId: { type: String, trim: true, default: '' },
    transactionReference: { type: String, trim: true, default: '' },
    paidAt: { type: Date, default: null },
    receiptNumber: { type: String, trim: true, uppercase: true },
    receiptEmailStatus: {
      type: String,
      enum: ['pending', 'sending', 'sent', 'failed'],
      default: 'pending',
    },
    receiptEmailAttemptedAt: { type: Date, default: null },
    receiptEmailSentAt: { type: Date, default: null },
    receiptEmailError: { type: String, trim: true, default: '', maxlength: 300 },
  },
  { timestamps: true, versionKey: false }
);

paymentSchema.index({ orderId: 1 }, { unique: true });
paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index(
  { transactionReference: 1 },
  { unique: true, partialFilterExpression: { transactionReference: { $gt: '' } } }
);
paymentSchema.index(
  { gatewayOrderId: 1 },
  { partialFilterExpression: { gatewayOrderId: { $gt: '' } } }
);
paymentSchema.index({ receiptNumber: 1 }, { unique: true, sparse: true });

export const Payment = mongoose.model('Payments', paymentSchema, 'payments');