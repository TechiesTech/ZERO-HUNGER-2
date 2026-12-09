import * as paymentService from '../services/paymentService.js';
import * as orderService from '../services/orderService.js';
import * as receiptService from '../services/receiptService.js';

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
    const order = await orderService.completeOrderPayment(orderId, req.user._id, payment);

    let receiptEmail = {
      receiptNumber: payment.receiptNumber,
      emailStatus: 'failed',
    };
    try {
      receiptEmail = await receiptService.sendReceiptEmail(order.orderNumber, req.user._id);
    } catch (emailError) {
      console.error('Payment confirmed but receipt email could not be processed:', {
        orderNumber: order.orderNumber,
        message: emailError instanceof Error ? emailError.message : 'Unknown receipt error',
      });
    }

    return res.status(200).json({ success: true, data: payment, receiptEmail });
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