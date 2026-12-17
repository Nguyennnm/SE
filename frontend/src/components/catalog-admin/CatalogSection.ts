import type { ComponentType } from 'react';

export interface CatalogSection {
  resource: string;
  title: string;
  label: string;
  Content: ComponentType;
}
