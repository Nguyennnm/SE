import type { CatalogSection } from './CatalogSection';
import { CatalogManager } from './CatalogManager';

function Categories() {
  return <CatalogManager resource="categories" noun="danh mục" codeLength={20} nameLength={100}
    columns={[{ title: 'Mô tả', cell: item => <span className="ca-description">{item.description || '—'}</span> }]} />;
}

export const categorySection: CatalogSection[] = [
  { resource: 'categories', title: 'Quản lý danh mục sản phẩm', label: 'Danh mục', Content: Categories },
];
