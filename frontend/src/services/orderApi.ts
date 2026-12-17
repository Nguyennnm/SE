import { apiClient } from './apiClient';

export interface CheckoutOrder {
  id: number;
  orderCode: string;
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled';
  paymentMethod: 'cod' | 'sandbox';
  paymentStatus: 'not_required' | 'pending' | 'paid' | 'failed';
  subtotal: number;
  discount: number;
  total: number;
  createdAt: string;
  items: Array<{ sku: string; name: string; quantity: number; unitPrice: number }>;
}

export interface CheckoutInput {
  requestKey: string;
  fullName: string;
  phone: string;
  address: string;
  paymentMethod: 'cod' | 'sandbox';
  couponCode: string | null;
  confirmedItems: Array<{ sku: string; quantity: number; unitPrice: number }>;
}

interface Envelope<T> { success: boolean; data: T }

export async function checkout(token: string, input: CheckoutInput) {
  const { data } = await apiClient.request<Envelope<{ order: CheckoutOrder; repeated: boolean }>>('/orders/checkout', {
    method: 'POST',
    headers: { 'X-Cart-Token': token },
    body: input,
  });
  return data.data;
}
