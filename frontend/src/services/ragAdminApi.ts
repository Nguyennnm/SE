import { apiClient } from './apiClient';

export interface RagSource {
  id: number;
  sourceKey: string;
  type: 'catalog' | 'faq' | 'policy';
  name: string;
  active: boolean;
  lastIndexedAt: string | null;
  entryCount: number;
  indexedCount: number;
  pendingCount: number;
}

export interface RagJob {
  id: string;
  sourceId: number;
  kind: 'reindex' | 'validate';
  status: 'pending' | 'running' | 'completed' | 'failed';
  progress: { total: number; indexed: number; skipped: number } | null;
  result: Record<string, number> | null;
  error: string | null;
  createdAt: string;
}

export interface RagStats {
  activeSku: number;
  indexed: number;
  stale: number;
  failed: number;
  missing: number;
  orphaned: number;
  coverage: number;
  jobs: RagJob[];
}

interface ManualSourceInput {
  sourceKey: string;
  type: 'faq' | 'policy';
  name: string;
  documents: { key: string; title: string; content: string }[];
}

interface Envelope<T> { data: T }

export async function getRagStats(signal?: AbortSignal) {
  return (await apiClient.get<Envelope<RagStats>>('/ai/admin/stats', { signal })).data.data;
}

export async function getRagSources(signal?: AbortSignal) {
  return (await apiClient.get<Envelope<RagSource[]>>('/ai/admin/sources', { signal })).data.data;
}

export async function enqueueRagJob(kind: RagJob['kind'], sourceId: number) {
  return (await apiClient.request<Envelope<RagJob>>('/ai/admin/' + kind, { method: 'POST', body: { sourceId } })).data.data;
}

export async function getRagJob(id: string, signal?: AbortSignal) {
  return (await apiClient.get<Envelope<RagJob>>('/ai/admin/jobs/' + encodeURIComponent(id), { signal })).data.data;
}

export async function importRagSource(body: ManualSourceInput) {
  return (await apiClient.request<Envelope<{ id: number; imported: number }>>('/ai/admin/sources', { method: 'POST', body })).data.data;
}
