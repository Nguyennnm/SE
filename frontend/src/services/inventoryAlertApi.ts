import { apiClient } from './apiClient';
import { qs } from './adminApi';

interface Envelope<T> { success: boolean; data: T }

export interface InventoryAlert {
  id: string;
  sku: string;
  productName: string;
  status: 'open' | 'processed';
  thresholdAtDetection: number;
  availableAtDetection: number;
  threshold: number;
  tracked: boolean;
  onHand: number;
  reserved: number;
  available: number;
  inventoryUpdatedAt: string | null;
  inventoryUpdatedAtAtDetection: string | null;
  detectedAt: string;
  lastEvaluatedAt: string;
  processedAt: string | null;
  processedBy: string | null;
}

export interface InventoryAlertSetting {
  sku: string;
  productName: string;
  tracked: boolean;
  onHand: number;
  reserved: number;
  available: number;
  minimumAvailable: number;
  isCustom: boolean;
  updatedAt: string | null;
}

interface Pagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface InventoryAlertsResponse {
  alerts: InventoryAlert[];
  pagination: Pagination;
  summary?: { openCount: number; processedCount: number; outOfStockCount: number };
  untrackedCount: number;
  snapshotAt: string;
}

export interface InventoryAlertSettingsResponse {
  settings: InventoryAlertSetting[];
  pagination: Pagination;
}

export const getInventoryAlerts = async (params: { q: string; status?: string; page: number; pageSize: number }) =>
  (await apiClient.get<Envelope<InventoryAlertsResponse>>(`/inventory/alerts${qs(params)}`)).data.data;

export const getInventoryAlertSettings = async (params: { q: string; page: number; pageSize: number }) =>
  (await apiClient.get<Envelope<InventoryAlertSettingsResponse>>(`/inventory/alert-settings${qs(params)}`)).data.data;

export const saveInventoryAlertSetting = async (sku: string, minimumAvailable: number) =>
  (await apiClient.request<Envelope<InventoryAlertSetting>>(`/inventory/alert-settings/${encodeURIComponent(sku)}`, {
    method: 'PUT', body: { minimumAvailable },
  })).data.data;

export const processInventoryAlert = async (id: string) =>
  (await apiClient.request<Envelope<{ id: string; status: string; processedAt: string | null; processedBy: string | null }>>(
    `/inventory/alerts/${encodeURIComponent(id)}/process`, { method: 'POST', body: {} }
  )).data.data;
