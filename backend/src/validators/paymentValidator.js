import Joi from 'joi';

const createRazorpayOrderSchema = Joi.object({
    orderId: Joi.string().trim().lowercase().hex().length(24).required(),
});

// Razorpay ids are letters, digits and underscores. The server checks the signature itself
const razorpayId = Joi.string().trim().pattern(/^[A-Za-z0-9_]+$/).max(60).required();

const verifyPaymentSchema = Joi.object({
    razorpayOrderId: razorpayId,
    razorpayPaymentId: razorpayId,
    razorpaySignature: Joi.string().trim().hex().length(64).required(),
    orderId: Joi.string().trim().lowercase().hex().length(24).required(),
});

export { createRazorpayOrderSchema, verifyPaymentSchema };