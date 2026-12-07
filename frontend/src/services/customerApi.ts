import { apiClient } from './apiClient';
import { qs } from './adminApi';
import type { Pagination } from './productApi';

interface Envelope<T> { success: boolean; data: T; message?: string; pagination?: Pagination }

export interface Customer {
  id: number; code: string; fullName: string; email: string | null; phone: string | null; address: string | null;
  notes: string | null; hasAccount: boolean; accountActive: boolean | null; orderCount: number; createdAt: string; updatedAt: string;
}
export interface CustomerOrder { orderCode: string; status: string; createdAt: string; itemCount: number; total: number }
export interface CustomerInput { fullName: string; email: string; phone: string; address: string; notes: string }

export const searchCustomers = async (q: string, page = 1) =>
  (await apiClient.get<Envelope<Customer[]>>(`/customers${qs({ q, page })}`)).data;
export const getCustomer = async (id: number) =>
  (await apiClient.get<Envelope<{ customer: Customer; orders: CustomerOrder[] }>>(`/customers/${id}`)).data.data;
export const createCustomer = async (body: CustomerInput) =>
  (await apiClient.request<Envelope<Customer>>('/customers', { method: 'POST', body })).data;
export const updateCustomer = async (id: number, body: CustomerInput) =>
  (await apiClient.request<Envelope<Customer>>(`/customers/${id}`, { method: 'PUT', body })).data;
