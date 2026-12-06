import type { ReactNode } from 'react';
import type { Pagination } from '../../services/productApi';
import { qty, type StockItem } from './inventoryApi';

export function LoadState({ loading, error, refresh }: { loading: boolean; error?: string; refresh: () => void }) {
  if (loading) return <p className="wh-state" role="status">Đang tải dữ liệu kho…</p>;
  if (!error) return null;
  return <div className="wh-state" role="alert"><p>{error}</p><button onClick={refresh}>Thử lại</button></div>;
}

export function WarehouseTable({ label, headers, children }: { label: string; headers: string[]; children: ReactNode }) {
  return <div className="wh-table-wrap" role="region" tabIndex={0} aria-label={label}>
    <table><thead><tr>{headers.map(header => <th key={header} scope="col">{header}</th>)}</tr></thead>
      <tbody>{children}</tbody></table>
  </div>;
}

export function WarehousePagination({ pagination, onPage }: { pagination: Pagination; onPage: (page: number) => void }) {
  return <div className="wh-pagination">
    <span>{pagination.total} bản ghi · Trang {pagination.page}/{pagination.totalPages}</span>
    <div><button disabled={pagination.page <= 1} onClick={() => onPage(pagination.page - 1)}>Trước</button>
      <button disabled={pagination.page >= pagination.totalPages} onClick={() => onPage(pagination.page + 1)}>Sau</button></div>
  </div>;
}

export function StockName({ item }: { item: Pick<StockItem, 'sku' | 'product_name' | 'variant_name'> }) {
  return <><strong>{item.product_name}</strong>
    {item.variant_name !== item.product_name && <small>{item.variant_name}</small>}<code>{item.sku}</code></>;
}

export function StockQuantities({ item }: { item: StockItem }) {
  return <><td>{qty(item.quantity_on_hand)}</td><td>{qty(item.quantity_reserved)}</td>
    <td>{item.quantity_available == null ? 'Chưa có tồn' : qty(item.quantity_available)}</td></>;
}
