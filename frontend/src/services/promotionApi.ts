import { apiClient } from './apiClient';

export interface Promotion {
  code: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  minimumSubtotal: number;
  discountType: 'fixed' | 'percent';
  discountValue: number;
  maxDiscount: number | null;
  remainingUses: number | null;
  perUserLimit: number | null;
}

interface Envelope<T> { success: boolean; data: T }

export async function getActivePromotions(signal?: AbortSignal) {
  const { data } = await apiClient.get<Envelope<Promotion[]>>('/promotions', { signal });
  return data.data;
}
