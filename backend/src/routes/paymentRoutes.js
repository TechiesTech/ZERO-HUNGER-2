import express from 'express';
import { createRazorpayOrder, verifyPayment, getPaymentByOrderId } from '../controllers/paymentController.js';
import authenticate from '../middleware/authenticate.js';
import requireRoles from '../middleware/requireRoles.js';
import validate from '../middleware/validate.js';
import { orderIdParamSchema } from '../validators/orderValidator.js';
import { createRazorpayOrderSchema, verifyPaymentSchema } from '../validators/paymentValidator.js';
import {
  paymentCreateLimiter,
  paymentVerifyLimiter,
  paymentReadLimiter,
} from '../middleware/rateLimiter.js';

const router = express.Router();

// The limiters read req.user, so they run AFTER authenticate
router.post('/createRazorpayOrder', authenticate, requireRoles('customer'), paymentCreateLimiter, validate(createRazorpayOrderSchema), createRazorpayOrder);
router.post('/verifyPayment', authenticate, requireRoles('customer'), paymentVerifyLimiter, validate(verifyPaymentSchema), verifyPayment);
router.get('/payment/:orderId', authenticate, requireRoles('customer', 'admin'), paymentReadLimiter, validate(orderIdParamSchema, 'params'), getPaymentByOrderId);

export default router;