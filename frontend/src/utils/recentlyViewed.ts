import type { Product } from '../services/productApi';

const STORAGE_KEY = 'techstore-recently-viewed';
const MAX_ITEMS = 10;

function toCompactSnapshot(product: Product): Product {
  return {
    id: product.id,
    name: product.name,
    brand: product.brand,
    category: product.category,
    price: product.price,
    originalPrice: product.originalPrice,
    stock: product.stock,
    rating: product.rating,
    reviews: product.reviews,
    processor: product.processor,
    ram: product.ram,
    storage: product.storage,
    display: product.display,
    imageUrl: product.imageUrl,
    images: product.images?.slice(0, 1) ?? [],
    variants: [],
    selectedSku: product.selectedSku,
    sold30d: product.sold30d,
    demoSold30d: product.demoSold30d,
    variantName: product.variantName,
    variantCount: product.variantCount ?? product.variants?.length ?? 1,
    variantColor: product.variantColor,
    kind: product.kind,
    color: product.color,
    categoryCode: product.categoryCode,
  };
}

export function getRecentlyViewed(): Product[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is Product =>
        Boolean(item && typeof item === 'object' && typeof item.id === 'string' && typeof item.name === 'string'),
    );
  } catch {
    return [];
  }
}

export function recordRecentlyViewed(product: Product): Product[] {
  const snapshot = toCompactSnapshot(product);
  const current = getRecentlyViewed();
  const next = [snapshot, ...current.filter(item => item.id !== snapshot.id)].slice(0, MAX_ITEMS);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or privacy mode errors.
  }
  return next;
}

export function clearRecentlyViewed(): Product[] {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
  return [];
}
