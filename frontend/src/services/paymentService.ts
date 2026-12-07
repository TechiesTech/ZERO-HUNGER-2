import { api } from './apiClient';

export interface RazorpayOrderResponse {
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
}

export interface RazorpayCheckoutResponse {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}

export class RazorpayCheckoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RazorpayCheckoutError';
  }
}

interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill: { name: string; email: string; contact: string };
  theme: { color: string };
  handler: (response: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) => void;
  modal: { ondismiss: () => void };
}

interface RazorpayInstance {
  open: () => void;
  on: (event: 'payment.failed', handler: (response: { error?: { description?: string } }) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => RazorpayInstance;
  }
}

export interface VerifyPaymentRequest {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  orderId: string;
}

export interface PaymentResponse {
  success: boolean;
  data: any;
}

export async function createRazorpayOrder(orderId: string): Promise<RazorpayOrderResponse> {
  const response = await api.post<{ success: boolean; data: RazorpayOrderResponse }>('/api/payments/createRazorpayOrder', {
    orderId,
  });
  return response.data;
}

export function openRazorpayCheckout(
  order: RazorpayOrderResponse,
  prefill: { name: string; email: string; contact: string }
): Promise<RazorpayCheckoutResponse> {
  const RazorpayConstructor = window.Razorpay;
  if (!RazorpayConstructor) {
    return Promise.reject(new Error('Razorpay checkout did not load. Refresh the page and try again.'));
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const resolveOnce = (response: RazorpayCheckoutResponse) => {
      if (settled) return;
      settled = true;
      resolve(response);
    };
    const rejectOnce = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    const checkout = new RazorpayConstructor({
      key: order.keyId,
      amount: order.amount,
      currency: order.currency,
      name: 'Zero Hunger',
      description: 'Meal Box Order',
      order_id: order.orderId,
      prefill,
      theme: { color: '#188D44' },
      handler: (response) => resolveOnce({
        razorpayOrderId: response.razorpay_order_id,
        razorpayPaymentId: response.razorpay_payment_id,
        razorpaySignature: response.razorpay_signature,
      }),
      modal: { ondismiss: () => rejectOnce(new RazorpayCheckoutError('Payment cancelled. You can try again.')) },
    });

    checkout.on('payment.failed', (response) => {
      rejectOnce(new RazorpayCheckoutError(response.error?.description || 'Payment failed. Please try again.'));
    });
    checkout.open();
  });
}

export async function verifyPayment(data: VerifyPaymentRequest): Promise<PaymentResponse> {
  const response = await api.post<PaymentResponse>('/api/payments/verifyPayment', data);
  return response;
}

export async function getPaymentByOrderId(orderId: string): Promise<PaymentResponse> {
  const response = await api.get<PaymentResponse>(`/api/payments/payment/${orderId}`);
  return response;
}
