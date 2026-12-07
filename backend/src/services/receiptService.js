import AppError from '../utils/appError.js';
import { amountInWords } from '../utils/amountInWords.js';
import * as orderRepository from '../repositories/orderRepository.js';
import * as paymentRepository from '../repositories/paymentRepository.js';
import * as paymentService from './paymentService.js';
import { sendReceiptEmail as deliverReceiptEmail } from '../utils/emailService.js';

const IST_DATE_FORMAT = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
});

const THANK_YOU_MESSAGE = 'Thank you! We hope to see you again.';

const ORGANIZATION_CONTACT = Object.freeze({
    email: 'zerohunger26@gmail.com',
    phone: '8919849687',
    website: 'https://hungerfreeworld.org/',
});

const organization = () => ({
    name: process.env.ORG_NAME || 'Zero Hunger Initiative',
    address: process.env.ORG_ADDRESS || '',
    phone: ORGANIZATION_CONTACT.phone,
    email: ORGANIZATION_CONTACT.email,
    website: ORGANIZATION_CONTACT.website,
});

const loadReceipt = async (orderNumber, customerId) => {
    const details = await orderRepository.getReceiptDetails(orderNumber, customerId);
    if (!details) throw new AppError('Receipt not available', 404);

    const { order, customer, items } = details;
    const payment = await paymentRepository.getPaymentByOrderId(order._id);
    if (
        !payment ||
        payment.status !== 'success' ||
        String(order.paymentId) !== String(payment._id) ||
        payment.amountInr !== order.totalAmountInr
    ) {
        throw new AppError('Receipt not available', 404);
    }

    const subtotalInr = items.reduce((sum, item) => sum + item.totalPriceInr, 0);
    if (items.length === 0 || subtotalInr !== order.totalAmountInr) {
        throw new AppError('Receipt totals could not be verified', 409);
    }

    const receiptPayment = await paymentService.ensureReceiptNumber(payment);
    const paidAt = payment.paidAt || payment.createdAt || order.createdAt;
    const paidAtDate = new Date(paidAt);
    if (!Number.isFinite(paidAtDate.getTime())) {
        throw new AppError('Receipt payment date is unavailable', 409);
    }

    const receipt = {
        organization: organization(),
        receiptNumber: receiptPayment.receiptNumber,
        barcodeValue: receiptPayment.receiptNumber,
        orderNumber: order.orderNumber,
        status: 'paid',
        currency: 'INR',
        paidAt: paidAtDate.toISOString(),
        paidAtDisplay: IST_DATE_FORMAT.format(paidAtDate),
        customerName: customer?.name || 'Customer',
        paymentMethod: receiptPayment.method,
        transactionReference: receiptPayment.transactionReference || '',
        items: items.map((item) => ({
            productName: item.productName,
            quantity: item.quantity,
            unitPriceInr: item.unitPriceInr,
            lineTotalInr: item.totalPriceInr,
        })),
        subtotalInr,
        totalAmountInr: order.totalAmountInr,
        amountInWords: amountInWords(order.totalAmountInr),
        sponsoredMealsCount: order.sponsoredMealsCount,
        thankYouMessage: THANK_YOU_MESSAGE,
        receiptEmailStatus: receiptPayment.receiptEmailStatus || 'pending',
    };

    return { receipt, payment: receiptPayment, customerEmail: customer?.email || '' };
};

const getReceipt = async (orderNumber, customerId) => {
    const { receipt } = await loadReceipt(orderNumber, customerId);
    return receipt;
};

const sendReceiptEmail = async (orderNumber, customerId) => {
    const { receipt, payment, customerEmail } = await loadReceipt(orderNumber, customerId);

    if (!customerEmail) {
        await paymentRepository.updateReceiptEmailStatus(
            payment._id,
            'failed',
            'Customer account has no email address'
        );
        return { receiptNumber: receipt.receiptNumber, emailStatus: 'failed' };
    }

    const staleBefore = new Date(Date.now() - 10 * 60 * 1000);
    const claimed = await paymentRepository.claimReceiptEmail(payment._id, staleBefore);
    if (!claimed) {
        const latest = await paymentRepository.getPaymentByOrderId(payment.orderId);
        return {
            receiptNumber: receipt.receiptNumber,
            emailStatus: latest?.receiptEmailStatus || 'sending',
        };
    }

    try {
        await deliverReceiptEmail({ to: customerEmail, receipt });
    } catch (error) {
        console.error('Receipt email delivery failed:', {
            orderNumber: receipt.orderNumber,
            paymentId: String(payment._id),
            message: error instanceof Error ? error.message : 'Unknown email error',
        });
        try {
            await paymentRepository.updateReceiptEmailStatus(payment._id, 'failed', 'Email delivery failed');
        } catch (statusError) {
            console.error('Could not save receipt email failure status:', statusError);
        }
        return { receiptNumber: receipt.receiptNumber, emailStatus: 'failed' };
    }

    try {
        await paymentRepository.updateReceiptEmailStatus(payment._id, 'sent');
        return { receiptNumber: receipt.receiptNumber, emailStatus: 'sent' };
    } catch (error) {
        console.error('Receipt email sent but status update failed:', {
            orderNumber: receipt.orderNumber,
            paymentId: String(payment._id),
            message: error instanceof Error ? error.message : 'Unknown database error',
        });
        return { receiptNumber: receipt.receiptNumber, emailStatus: 'sending' };
    }
};

export { getReceipt, sendReceiptEmail };
