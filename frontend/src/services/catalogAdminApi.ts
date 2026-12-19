import { apiClient } from './apiClient';
import type { Pagination } from './productApi';

export interface AdminCatalogRecord {
  id: string;
  code: string;
  name: string;
  description: string | null;
  is_active: boolean;
  product_count?: number;
  active_product_count?: number;
}

export interface AdminCatalogSummary {
  total: number;
  active: number;
  inactive: number;
  linkedProducts?: number;
  withoutActiveVariant?: number;
}

export type AdminCatalogInput = Record<string, unknown>;

interface AdminEnvelope<T> { data: T; pagination?: Pagination; summary?: AdminCatalogSummary }
const api = '/admin/catalog';

export async function listAdminCatalog<T extends AdminCatalogRecord>(
  resource: string, query: URLSearchParams, signal?: AbortSignal,
) {
  const { data } = await apiClient.request<AdminEnvelope<T[]>>(`${api}/${resource}?${query}`, {
    signal, credentials: 'include',
  });
  if (!data.pagination) throw new Error('Không nhận được thông tin phân trang.');
  return { items: data.data, pagination: data.pagination, summary: data.summary };
}

export async function saveAdminCatalog(resource: string, changes: AdminCatalogInput, id?: string) {
  const { data } = await apiClient.request<AdminEnvelope<AdminCatalogRecord>>(
    `${api}/${resource}${id ? `/${encodeURIComponent(id)}` : ''}`,
    { method: id ? 'PATCH' : 'POST', body: changes, credentials: 'include' },
  );
  return data.data;
}

export async function readAdminCatalog<T>(path: string, signal?: AbortSignal): Promise<T> {
  const { data } = await apiClient.request<AdminEnvelope<T>>(`${api}/${path}`, { signal, credentials: 'include' });
  return data.data;
}
