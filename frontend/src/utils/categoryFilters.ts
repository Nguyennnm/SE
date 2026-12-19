import { getBrands, getTechnicalFilters, type FacetGroup, type SpecKey } from '../services/productApi';

export interface CategoryFilterData {
  brands: string[];
  facets: FacetGroup[];
}

interface CacheEntry {
  data: CategoryFilterData;
  expiresAt: number;
}

const CACHE_TTL_MS = 60_000;
const filterCache = new Map<string, CacheEntry>();

export const categoryIcons: Record<string, string> = {
  laptop: 'laptop',
  phone: 'phone',
  tablet: 'tablet',
  pc: 'monitor',
  desktop: 'monitor',
  monitor: 'monitor',
  component: 'cpu',
  components: 'cpu',
  audio: 'headphones',
  'test-phu-kien': 'headphones',
};

export const megaFacetColumns: (SpecKey | 'brand' | 'price')[][] = [
  ['brand'],
  ['usage', 'price', 'os'],
  ['cpu', 'ram', 'storage'],
  ['screenSize', 'screenTech', 'refreshRate'],
];

export const priceBands = [
  { label: 'Dưới 15 triệu', minimum: 0, maximum: 15_000_000 },
  { label: '15 – 20 triệu', minimum: 15_000_000, maximum: 20_000_000 },
  { label: '20 – 25 triệu', minimum: 20_000_000, maximum: 25_000_000 },
  { label: '25 – 30 triệu', minimum: 25_000_000, maximum: 30_000_000 },
  { label: 'Từ 30 triệu', minimum: 30_000_000, maximum: null },
];

export function getCachedCategoryFilters(code: string): CategoryFilterData | null {
  const entry = filterCache.get(code);
  if (entry && entry.expiresAt > Date.now()) return entry.data;
  return null;
}

export async function fetchCategoryFilters(code: string, signal?: AbortSignal): Promise<CategoryFilterData> {
  const cached = getCachedCategoryFilters(code);
  if (cached) return cached;
  const [brands, facets] = await Promise.all([
    getBrands(signal, code),
    getTechnicalFilters(code, signal),
  ]);
  const cleanBrands = brands.filter(b => b && b !== 'Chưa xác định');
  const data: CategoryFilterData = { brands: cleanBrands, facets };
  filterCache.set(code, { data, expiresAt: Date.now() + CACHE_TTL_MS });
  return data;
}
