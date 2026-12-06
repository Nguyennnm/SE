import type { CatalogSection } from './CatalogSection';
import { CatalogManager } from './CatalogManager';

function Brands() {
  return <CatalogManager resource="brands" noun="thương hiệu" codeLength={30} nameLength={80}
    columns={[{ title: 'Mô tả', cell: item => <span className="ca-description">{item.description || '—'}</span> }]} />;
}

export const brandSection: CatalogSection[] = [
  { resource: 'brands', title: 'Quản lý thương hiệu', label: 'Thương hiệu', Content: Brands },
];
