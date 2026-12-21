interface VariantPriceAndStockFilters {
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
}

const stockDifference = 'COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0)';
export const availableStockSql = `GREATEST(${stockDifference}, 0)`;

export function appendVariantPriceAndStockFilters(
  filters: VariantPriceAndStockFilters,
  conditions: string[],
  values: unknown[],
): void {
  for (const [key, operator] of [['minPrice', '>='], ['maxPrice', '<=']] as const) {
    const price = filters[key];
    if (price === undefined) continue;
    values.push(price);
    conditions.push(`v.selling_price_vnd ${operator} $${values.length}`);
  }
  if (filters.inStock) conditions.push(`${stockDifference} > 0`);
}
