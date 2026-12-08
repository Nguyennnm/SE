import { useEffect, useRef, type ReactNode } from 'react';
import type { Pagination } from '../../services/productApi';
import { Icon } from '../Icon';
import { qty, type StockItem } from './inventoryApi';

export function LoadState({ loading, error, refresh }: { loading: boolean; error?: string; refresh: () => void }) {
  if (loading) return <p className="wh-state" role="status">Đang tải dữ liệu kho…</p>;
  if (!error) return null;
  return <div className="wh-state" role="alert"><p>{error}</p><button onClick={refresh}>Thử lại</button></div>;
}

export function WarehouseTable({ label, headers, children }: { label: string; headers: string[]; children: ReactNode }) {
  return <div className="wh-table-wrap" role="region" tabIndex={0} aria-label={label}>
    <table role="table"><thead role="rowgroup"><tr role="row">{headers.map(header =>
      <th key={header} role="columnheader" scope="col">{header}</th>)}</tr></thead>
      <tbody role="rowgroup">{children}</tbody></table>
  </div>;
}

export function WarehouseCell({ label, kind, children }: { label?: string; kind?: 'number' | 'action'; children: ReactNode }) {
  return <td role="cell" className={kind ? `wh-${kind}` : undefined}>
    {label && <span className="wh-mobile-label" aria-hidden="true">{label}</span>}{children}
  </td>;
}

export function WarehouseResults({ title, icon, pagination, onPage, note, children }: {
  title: string; icon: string; pagination: Pagination; onPage: (page: number) => void; note?: string; children: ReactNode;
}) {
  return <section className="wh-results" aria-label={title}>
    <header className="wh-results-heading">
      <span className="wh-icon"><Icon name={icon} size={19} /></span>
      <div><h2>{title}</h2>{note && <p>{note}</p>}</div>
      <span className="wh-total">{pagination.total.toLocaleString('vi-VN')} bản ghi</span>
    </header>
    {children}
    <div className="wh-pagination">
      <span>Trang {pagination.page}/{pagination.totalPages}</span>
      <div><button disabled={pagination.page <= 1} onClick={() => onPage(pagination.page - 1)}>Trước</button>
        <button disabled={pagination.page >= pagination.totalPages} onClick={() => onPage(pagination.page + 1)}>Sau</button></div>
    </div>
  </section>;
}

export function WarehouseDialog({ title, label, icon, close, busy = false, children }: {
  title: string; label: string; icon: string; close: () => void; busy?: boolean; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (dialog.current && !dialog.current.open) dialog.current.showModal(); }, []);
  return <dialog ref={dialog} className="wh-dialog" aria-label={label}
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <header className="wh-dialog-heading"><span className="wh-icon"><Icon name={icon} /></span><h2>{title}</h2>
      <button type="button" aria-label="Đóng" disabled={busy} onClick={close}><Icon name="close" size={17} /></button>
    </header>
    <div className="wh-dialog-body">{children}</div>
  </dialog>;
}

export function WarehouseStatus({ tone = 'neutral', children }: {
  tone?: 'neutral' | 'success' | 'warning' | 'info'; children: ReactNode;
}) {
  return <span className={`wh-status wh-status-${tone}`}>{children}</span>;
}

export function StockName({ item }: { item: Pick<StockItem, 'sku' | 'product_name' | 'variant_name'> }) {
  return <span className="wh-identity"><span className="wh-row-icon"><Icon name="box" size={16} /></span>
    <span><strong>{item.product_name}</strong>
      {item.variant_name !== item.product_name && <small>{item.variant_name}</small>}<code>{item.sku}</code></span>
  </span>;
}

export function StockQuantities({ item }: { item: StockItem }) {
  const available = item.quantity_available;
  const low = available !== null && (available === 0 || available < (item.minimum_available ?? 0));
  return <><WarehouseCell kind="number" label="Tồn thực tế">{qty(item.quantity_on_hand)}</WarehouseCell>
    <WarehouseCell kind="number" label="Giữ chỗ">{qty(item.quantity_reserved)}</WarehouseCell>
    <WarehouseCell kind="number" label="Khả dụng">{available == null ? 'Chưa có tồn' :
      <WarehouseStatus tone={low ? 'warning' : 'success'}>{qty(available)}</WarehouseStatus>}</WarehouseCell></>;
}
