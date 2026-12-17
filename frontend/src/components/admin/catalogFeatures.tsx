import type { AdminFeature } from './AdminFeature';
import { categorySection } from '../catalog-admin/categorySection';
import { brandSection } from '../catalog-admin/brandSection';
import { productSection } from '../catalog-admin/productSection';
import '../catalog-admin/catalog-admin.css';

const useCases = { categories: 'UC09', brands: 'UC10', products: 'UC11' };
export const catalogFeatures: AdminFeature[] = [...categorySection, ...brandSection, ...productSection].map(section => ({
  path: `catalog/${section.resource}`,
  label: section.label,
  title: section.title,
  uc: useCases[section.resource as keyof typeof useCases],
  permissions: ['catalog:manage'],
  Content: () => <div className="catalog-admin"><section.Content /></div>,
}));
