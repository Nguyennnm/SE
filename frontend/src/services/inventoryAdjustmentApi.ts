import { apiClient } from './apiClient';
import { qs } from './adminApi';

interface Envelope<T> { success: boolean; data: T }

export interface InventoryAdjustmentRequest {
  id: string;
  sku: string;
  productName: string;
  requesterId: number;
  requester: string;
  quantityDelta: number;
  reason: string;
  evidenceBasis: string;
  stockBeforeRequest: number;
  reservedAtRequest: number;
  projectedOnHand: number;
  currentOnHand: number;
  currentReserved: number;
  status: 'pending' | 'approved' | 'applied';
  requestedAt: string;
  approvedBy: string | null;
  approvedAt: string | null;
  appliedBy: string | null;
  appliedAt: string | null;
  appliedOnHandBefore: number | null;
  appliedOnHandAfter: number | null;
}

interface InventoryAdjustmentResponse {
  requests: InventoryAdjustmentRequest[];
  summary?: { pendingCount: number; approvedCount: number; appliedCount: number };
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export const getInventoryAdjustmentRequests = async (params: {
  q: string; status: string; page: number; pageSize: number;
}) => (await apiClient.get<Envelope<InventoryAdjustmentResponse>>(`/inventory/adjustments${qs(params)}`)).data.data;

export const createInventoryAdjustmentRequest = async (body: {
  sku: string; quantityDelta: number; reason: string; evidenceBasis: string;
}) => (await apiClient.request<Envelope<InventoryAdjustmentRequest>>('/inventory/adjustments', {
  method: 'POST', body,
})).data.data;

export const approveInventoryAdjustment = async (id: string) =>
  (await apiClient.request<Envelope<{ id: string; status: string; sku: string; projectedOnHand: number }>>(
    `/inventory/adjustments/${encodeURIComponent(id)}/approve`, { method: 'POST', body: {} }
  )).data.data;

export const applyInventoryAdjustment = async (id: string) =>
  (await apiClient.request<Envelope<{
    id: string; sku: string; quantityDelta: number; onHandBefore: number; onHandAfter: number; reserved: number; status: string;
  }>>(`/inventory/adjustments/${encodeURIComponent(id)}/apply`, { method: 'POST', body: {} })).data.data;
