import type { ComponentType } from 'react';

export const inventoryBase = '#/admin/inventory';
export interface InventorySectionContext {
  permissions: string[];
  availableSections: string[];
  search: string;
}
export interface InventorySection {
  path: string;
  label: string;
  title: string;
  permissions: readonly string[];
  Content: ComponentType<InventorySectionContext>;
}
