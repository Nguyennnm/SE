import { apiClient } from './apiClient';

export interface CheckoutOrder {
  id: number;
  orderCode: string;
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled';
  paymentMethod: 'cod' | 'sandbox' | 'vnpay';
  paymentStatus: 'not_required' | 'pending' | 'paid' | 'failed' | 'cancelled' | 'unverified';
  subtotal: number;
  discount: number;
  total: number;
  createdAt: string;
  items: Array<{ sku: string; name: string; quantity: number; unitPrice: number }>;
}

export interface SandboxPaymentStart {
  orderCode: string;
  transactionCode: string;
  amount: number;
  status: 'pending';
}

export interface VnpayPaymentStart {
  orderCode: string;
  transactionCode: string;
  amount: number;
  paymentUrl: string;
}

export type PaymentResult = 'paid' | 'failed' | 'cancelled' | 'unverified';

export interface SandboxPaymentResult {
  orderCode: string;
  transactionCode: string;
  amount: number;
  status: PaymentResult;
  repeated: boolean;
  orderStatus: string;
}

export interface PaymentStatus {
  orderCode: string;
  orderStatus: string;
  paymentStatus: string;
  transaction: { transactionCode: string; amount: number; status: string; updatedAt: string } | null;
}

export interface CheckoutInput {
  requestKey: string;
  fullName: string;
  phone: string;
  address: string;
  paymentMethod: 'cod' | 'sandbox' | 'vnpay';
  couponCode: string | null;
  confirmedItems: Array<{ sku: string; quantity: number; unitPrice: number }>;
}

interface Envelope<T> { success: boolean; data: T }

export interface TrackedOrderSummary {
  id: number;
  orderCode: string;
  status: string;
  paymentMethod: 'cod' | 'sandbox' | 'vnpay';
  paymentStatus: string;
  total: number;
  createdAt: string;
  itemCount: number;
}

export interface TrackedOrder extends TrackedOrderSummary {
  subtotal: number;
  discount: number;
  fullName: string;
  phone: string;
  shippingAddress: string;
  items: Array<{ sku: string; name: string; quantity: number; unitPrice: number }>;
  history: Array<{ status: string; note: string | null; createdAt: string }>;
  paymentTransactions: Array<{
    transactionCode: string;
    amount: number;
    status: string;
    createdAt: string;
    updatedAt: string;
  }>;
}

export async function checkout(token: string, input: CheckoutInput) {
  const { data } = await apiClient.request<Envelope<{ order: CheckoutOrder; repeated: boolean }>>('/orders/checkout', {
    method: 'POST',
    headers: { 'X-Cart-Token': token },
    body: input,
  });
  return data.data;
}

export async function startSandboxPayment(orderCode: string) {
  const { data } = await apiClient.request<Envelope<SandboxPaymentStart>>(`/orders/${encodeURIComponent(orderCode)}/payment/start`, {
    method: 'POST',
  });
  return data.data;
}

export async function startVnpayPayment(orderCode: string) {
  const { data } = await apiClient.request<Envelope<VnpayPaymentStart>>(
    `/orders/${encodeURIComponent(orderCode)}/payment/vnpay/start`,
    { method: 'POST' }
  );
  return data.data;
}

export async function submitSandboxPayment(input: {
  transactionCode: string;
  orderCode: string;
  amount: number;
  result: PaymentResult;
}) {
  const { data } = await apiClient.request<Envelope<SandboxPaymentResult>>('/orders/payment/result', {
    method: 'POST',
    body: input,
  });
  return data.data;
}

export async function getSandboxPaymentStatus(orderCode: string) {
  const { data } = await apiClient.request<Envelope<PaymentStatus>>(
    `/orders/${encodeURIComponent(orderCode)}/payment/status`
  );
  return data.data;
}

export async function getMyOrders() {
  const { data } = await apiClient.get<Envelope<TrackedOrderSummary[]>>('/orders/my');
  return data.data;
}

export async function getOrderDetail(orderCode: string) {
  const { data } = await apiClient.get<Envelope<TrackedOrder>>(
    `/orders/${encodeURIComponent(orderCode)}`
  );
  return data.data;
}

export async function cancelOrder(orderCode: string, reason: string) {
  const { data } = await apiClient.request<Envelope<{
    orderCode: string;
    status: 'cancelled';
    refundReviewRequired: boolean;
    repeated: boolean;
  }>>(`/orders/${encodeURIComponent(orderCode)}/cancel`, {
    method: 'POST',
    body: { reason },
  });
  return data.data;
}
