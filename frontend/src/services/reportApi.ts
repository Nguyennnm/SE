import { apiClient } from './apiClient';
import { qs } from './adminApi';

interface Envelope<T> { success: boolean; data: T }
export interface Period { from: string; to: string }
export interface StatusCount { status: string; count: number }

export interface Dashboard {
  period: Period; generatedAt: string; revenue: number; completedOrders: number; itemsSold: number; averageOrderValue: number;
  totalOrders: number; ordersByStatus: StatusCount[]; revenueByDay: { date: string; revenue: number; orders: number }[];
  topProducts: { sku: string; name: string; quantity: number; revenue: number }[];
  inventory: { skuCount: number; totalUnits: number; stockValue: number; lowStock: number; outOfStock: number };
  customers: { total: number; newInPeriod: number }; note: string;
}
export interface SalesReport {
  period: Period; groupBy: string; generatedAt: string;
  rows: { periodStart: string; orders: number; items: number; grossRevenue: number; discount: number; revenue: number }[];
  totals: { orders: number; items: number; grossRevenue: number; discount: number; revenue: number };
  byChannel: { channel: string; orders: number; revenue: number }[]; excludedOrders: StatusCount[]; note: string;
}
export interface ProductReport {
  period: Period; generatedAt: string;
  rows: { rank: number; sku: string; productName: string; variantName: string | null; category: string; brand: string; isActive: boolean; quantity: number; revenue: number; orders: number }[];
  totals: { quantity: number; revenue: number };
}
export interface InventoryReport {
  snapshotAt: string; note: string;
  rows: { sku: string; productName: string; variantName: string | null; category: string; brand: string; tracked: boolean; onHand: number; reserved: number; available: number; lastUpdatedAt: string | null; unitPrice: number | null; stockValue: number; threshold: number; level: 'ok' | 'low' | 'out' }[];
  summary: { skuCount: number; totalUnits: number; totalValue: number; lowStock: number; outOfStock: number; untracked: number };
}
export interface InventoryMovementHistory {
  sku: string;
  productName: string;
  onHand: number;
  reserved: number;
  available: number;
  snapshotAt: string;
  lastUpdatedAt: string | null;
  movements: { type: string; onHandDelta: number; reservedDelta: number; reason: string; referenceCode: string | null; changedBy: string | null; createdAt: string }[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}
export interface InventoryMovement {
  id: string;
  sku: string;
  productName: string;
  type: string;
  onHandBefore: number | null;
  onHandAfter: number | null;
  reservedBefore: number | null;
  reservedAfter: number | null;
  onHandDelta: number;
  reservedDelta: number;
  reason: string;
  referenceCode: string | null;
  changedBy: string | null;
  createdAt: string;
}
export interface InventoryMovementSearch {
  from: string;
  to: string;
  q: string;
  type: string;
  page: number;
  pageSize: number;
}
export interface InventoryMovementSearchResult {
  movements: InventoryMovement[];
  summary?: { totalIn: number; totalOut: number; uniqueSkus: number };
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}
export interface OrderStatusReport {
  period: Period; generatedAt: string; total: number; byStatus: StatusCount[]; cancellationRate: number; averageConfirmHours: number | null;
  selectedStatus: string | null;
  orders: { orderCode: string; status: string; channel: string; createdAt: string; confirmedAt: string | null; items: number; total: number; customer: string; cancelReason: string | null }[];
}

const get = async <T,>(path: string, params: Record<string, string | number | undefined>) =>
  (await apiClient.get<Envelope<T>>(`/reports/${path}${qs(params)}`)).data.data;

export const getDashboard = (params: Period) => get<Dashboard>('dashboard', { ...params });
export const getSalesReport = (params: Period & { groupBy: string }) => get<SalesReport>('sales', { ...params });
export const getProductReport = (params: Period & { category?: string; brand?: string; q?: string }) => get<ProductReport>('products', { ...params });
export const getInventoryReport = (params: { category?: string; level?: string; threshold?: number; q?: string }) => get<InventoryReport>('inventory', { ...params });
export const getInventoryMovementHistory = async (sku: string, page = 1, pageSize = 20) =>
  (await apiClient.get<Envelope<InventoryMovementHistory>>(
    `/inventory/${encodeURIComponent(sku)}/history${qs({ page, pageSize })}`
  )).data.data;
export const searchInventoryMovements = async (params: InventoryMovementSearch) =>
  (await apiClient.get<Envelope<InventoryMovementSearchResult>>(`/inventory/movements${qs({ ...params })}`)).data.data;
export const getInventoryMovementDetail = async (id: string) =>
  (await apiClient.get<Envelope<InventoryMovement>>(`/inventory/movements/${encodeURIComponent(id)}`)).data.data;
export const getOrderStatusReport = (params: Period & { status?: string }) => get<OrderStatusReport>('order-status', { ...params });

export const ORDER_STATUS_LABEL: Record<string, string> = {
  pending: 'Chờ xác nhận', confirmed: 'Đã xác nhận', shipping: 'Đang giao', completed: 'Hoàn tất', cancelled: 'Đã hủy',
};
export const statusLabel = (status: string) => ORDER_STATUS_LABEL[status] ?? status;
