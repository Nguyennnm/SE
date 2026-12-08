import { useEffect, useState } from 'react';
import { apiClient } from '../../services/apiClient';
import type { Pagination } from '../../services/productApi';

export interface StockItem {
  variant_id: string;
  sku: string;
  product_name: string;
  variant_name: string;
  category_name: string;
  is_sellable: boolean;
  quantity_on_hand: number | null;
  quantity_reserved: number | null;
  quantity_available: number | null;
  minimum_available: number | null;
  stock_updated_at: string | null;
  on_hand_version: string | null;
}

export interface InventoryList<T> { data: T[]; pagination: Pagination; observed_at: string }

export async function inventoryRequest<T>(path: string, options: {
  signal?: AbortSignal; method?: 'POST' | 'PATCH'; body?: unknown;
} = {}) {
  const { data } = await apiClient.request<T>(`/inventory${path}`, { ...options, credentials: 'include' });
  return data;
}

export const errorText = (error: unknown) => error instanceof Error ? error.message : 'Thao tác kho thất bại.';

export function useInventory<T>(path: string | null) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: Boolean(path) });
  useEffect(() => {
    if (!path) {
      setState({ loading: false });
      return;
    }
    const controller = new AbortController();
    setState({ loading: true });
    inventoryRequest<T>(path, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setState({ data, loading: false });
    }).catch(error => {
      if (!controller.signal.aborted) setState({ error: errorText(error), loading: false });
    });
    return () => controller.abort();
  }, [path, revision]);
  return { ...state, refresh: () => setRevision(value => value + 1) };
}

export function listPath(path: string, page: number, filters: Record<string, string> = {}) {
  const query = new URLSearchParams({ page: String(page) });
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
  return `${path}?${query}`;
}

export const dateTime = (value?: string | null) => value
  ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(value))
  : 'Chưa ghi nhận';

export const qty = (value: number | null) => value == null ? '—' : new Intl.NumberFormat('vi-VN').format(value);
