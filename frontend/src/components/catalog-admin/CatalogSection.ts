import type { ComponentType } from 'react';

export const catalogAdminPath = '/admin/catalog';

export interface CatalogSection {
  resource: string;
  title: string;
  label: string;
  Content: ComponentType;
}
