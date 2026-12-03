import express from 'express';
import Joi from 'joi';
import { createRazorpayOrder, verifyPayment, getPaymentByOrderId } from '../controllers/paymentController.js';
import authenticate from '../middleware/authenticate.js';
import validate from '../middleware/validate.js';
import { orderIdParamSchema } from '../validators/orderValidator.js';

const router = express.Router();

// Small helper: validate req.body with a Joi schema
const checkBody = (schema) => (req, res, next) => {
  const { error } = schema.validate(req.body);
  return error ? next(error) : next();
};

const createOrderSchema = Joi.object({
  orderId: Joi.string().trim().hex().length(24).required(),
});

const verifySchema = Joi.object({
  razorpayOrderId: Joi.string().required(),
  razorpayPaymentId: Joi.string().required(),
  razorpaySignature: Joi.string().required(),
  orderId: Joi.string().trim().hex().length(24).required(),
});

router.post('/createRazorpayOrder', authenticate, checkBody(createOrderSchema), createRazorpayOrder);
router.post('/verifyPayment', authenticate, checkBody(verifySchema), verifyPayment);
router.get('/payment/:orderId', authenticate, validate(orderIdParamSchema, 'params'), getPaymentByOrderId);

export default router;