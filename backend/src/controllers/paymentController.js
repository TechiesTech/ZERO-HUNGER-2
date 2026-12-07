import * as paymentService from '../services/paymentService.js';
import * as orderService from '../services/orderService.js';

const createRazorpayOrder = async (req, res, next) => {
  try {
    const { orderId } = req.body;
    const order = await paymentService.createRazorpayOrder(orderId, req.user._id);
    return res.status(200).json({ success: true, data: order });
  } catch (error) {
    return next(error);
  }
};

const verifyPayment = async (req, res, next) => {
  try {
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature, orderId } = req.body;
    const paymentData = await paymentService.verifyPayment(
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      orderId,
      req.user._id
    );
    const payment = await paymentService.savePayment(orderId, paymentData);
    await orderService.completeOrderPayment(orderId, req.user._id, payment);
    return res.status(200).json({ success: true, data: payment });
  } catch (error) {
    return next(error);
  }
};

const getPaymentByOrderId = async (req, res, next) => {
  try {
    const payment = await paymentService.getPaymentByOrderId(req.params.orderId, req.user);
    return res.status(200).json({ success: true, data: payment });
  } catch (error) {
    return next(error);
  }
};

export { createRazorpayOrder, verifyPayment, getPaymentByOrderId };