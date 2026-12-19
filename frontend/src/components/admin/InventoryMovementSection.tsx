import { useEffect, useRef, useState } from 'react';
import {
  getInventoryMovementDetail, searchInventoryMovements, type InventoryMovement, type InventoryMovementSearch,
} from '../../services/reportApi';
import { dateTime, downloadCsv, number, useSessionUser } from '../account/ui';
import { hasPermission } from '../../services/session';
import { Empty, LoadState, lastDays, useLoad } from './shared';
import './inventory-admin.css';

const movementLabels: Record<string, string> = {
  opening: 'Tồn đầu kỳ',
  receipt: 'Nhập kho',
  sale: 'Xuất bán',
  reservation: 'Giữ chỗ',
  release: 'Giải phóng giữ chỗ',
  adjustment: 'Điều chỉnh',
  count: 'Kiểm kê',
};

const quantityRange = (before: number | null, after: number | null) =>
  before == null || after == null ? 'Chưa có dữ liệu' : `${number(before)} → ${number(after)}`;

const signedDelta = (delta: number) => `${delta > 0 ? '+' : ''}${number(delta)}`;

function readHashParam(key: string): string {
  if (typeof window === 'undefined') return '';
  const query = window.location.hash.split('?')[1] ?? '';
  return new URLSearchParams(query).get(key) ?? '';
}

export function InventoryMovementSection() {
  const user = useSessionUser();
  const canView = hasPermission(user, 'inventory:history');
  const initialPeriod = lastDays(30);
  const initialQuery = readHashParam('q');
  const [from, setFrom] = useState(initialQuery ? '' : initialPeriod.from);
  const [to, setTo] = useState(initialQuery ? '' : initialPeriod.to);
  const [q, setQ] = useState(initialQuery);
  const [type, setType] = useState('');
  const [preset, setPreset] = useState<string>(initialQuery ? 'all' : '30');
  const [selectedId, setSelectedId] = useState('');
  const [applied, setApplied] = useState<InventoryMovementSearch>({
    from: initialQuery ? '' : initialPeriod.from,
    to: initialQuery ? '' : initialPeriod.to,
    q: initialQuery,
    type: '',
    page: 1,
    pageSize: 20,
  });
  const { data, error, loading, reload } = useLoad(
    () => searchInventoryMovements(applied),
    [applied.from, applied.to, applied.q, applied.type, applied.page, applied.pageSize]
  );

  if (!canView) return <p className="adm-muted">Bạn không có quyền xem lịch sử biến động kho.</p>;

  const applyDatePreset = (key: '1' | '7' | '30' | '90' | 'all') => {
    setPreset(key);
    if (key === 'all') {
      setFrom('');
      setTo('');
      setApplied(current => ({ ...current, from: '', to: '', page: 1 }));
    } else {
      const range = lastDays(Number(key));
      setFrom(range.from);
      setTo(range.to);
      setApplied(current => ({ ...current, from: range.from, to: range.to, page: 1 }));
    }
  };

  const resetFilters = () => {
    const range = lastDays(30);
    setFrom(range.from);
    setTo(range.to);
    setQ('');
    setType('');
    setPreset('30');
    setApplied({ from: range.from, to: range.to, q: '', type: '', page: 1, pageSize: 20 });
  };

  const summary = data?.summary;

  return <>
    {applied.q && (
      <div className="inv-filter-banner">
        <span>Đang lọc lịch sử kho theo SKU / từ khóa: <strong>{applied.q}</strong></span>
        <button type="button" className="inv-link-btn" onClick={resetFilters}>Xem tất cả SKU</button>
      </div>
    )}

    {data && !loading && (
      <div className="adm-metric-strip">
        <div className="adm-metric-cell">
          <span className="adm-metric-label"><i className="adm-metric-dot" />Tổng số giao dịch</span>
          <b>{number(data.pagination.total)}</b>
          <small>Trong phạm vi lọc hiện tại</small>
        </div>
        <div className="adm-metric-cell">
          <span className="adm-metric-label"><i className="adm-metric-dot dot-green" />Tổng lượng nhập / tăng</span>
          <b>+{number(summary?.totalIn ?? 0)}</b>
          <small>Tổng biến động dương tồn kho</small>
        </div>
        <div className="adm-metric-cell">
          <span className="adm-metric-label"><i className="adm-metric-dot dot-red" />Tổng lượng xuất / giảm</span>
          <b>-{number(summary?.totalOut ?? 0)}</b>
          <small>Tổng biến động âm tồn kho</small>
        </div>
        <div className="adm-metric-cell">
          <span className="adm-metric-label"><i className="adm-metric-dot dot-purple" />Số SKU phát sinh</span>
          <b>{number(summary?.uniqueSkus ?? 0)}</b>
          <small>SKU có giao dịch trong kỳ</small>
        </div>
      </div>
    )}

    <section className="adm-panel">
      <div className="adm-index-tabs">
        <div className="adm-tab-list" role="tablist" aria-label="Chọn nhanh khoảng thời gian">
          {([
            ['1', 'Hôm nay'],
            ['7', '7 ngày'],
            ['30', '30 ngày'],
            ['90', '90 ngày'],
            ['all', 'Toàn bộ lịch sử'],
          ] as const).map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={preset === key}
              className={`adm-tab${preset === key ? ' is-active' : ''}`}
              onClick={() => applyDatePreset(key)}>{label}</button>
          ))}
        </div>
        <div className="adm-tab-actions">
          <button type="button" className="adm-btn" id="inventory-history-refresh" onClick={reload}>Làm mới</button>
          <button type="button" className="adm-btn" disabled={!data?.movements.length} onClick={() => data && downloadCsv(
            `lich-su-bien-dong-kho_trang-${data.pagination.page}.csv`,
            ['Mã GD', 'Thời điểm', 'SKU', 'Sản phẩm', 'Loại', 'Tồn trước', 'Tồn sau', 'Thay đổi tồn', 'Giữ chỗ trước', 'Giữ chỗ sau', 'Người thực hiện', 'Lý do', 'Mã tham chiếu'],
            data.movements.map(m => [m.id, dateTime(m.createdAt), m.sku, m.productName, movementLabels[m.type] ?? m.type, m.onHandBefore, m.onHandAfter, m.onHandDelta, m.reservedBefore, m.reservedAfter, m.changedBy ?? '', m.reason, m.referenceCode ?? ''])
          )}>Xuất CSV</button>
        </div>
      </div>

      <form className="inv-subbar inv-inline-form" noValidate onSubmit={event => {
        event.preventDefault();
        setPreset('custom');
        setApplied(current => ({ ...current, from, to, q: q.trim(), type, page: 1 }));
      }}>
        <label className="inv-grow">SKU / sản phẩm
          <input id="inventory-history-query" type="search" value={q} maxLength={180}
            onChange={event => setQ(event.target.value)} placeholder="Nhập SKU hoặc tên sản phẩm…"/>
        </label>
        <label>Từ ngày<input id="inventory-history-from" type="date" value={from} max={to || undefined} onChange={event => setFrom(event.target.value)}/></label>
        <label>Đến ngày<input id="inventory-history-to" type="date" value={to} min={from || undefined} onChange={event => setTo(event.target.value)}/></label>
        <label>Loại biến động<select id="inventory-history-type" value={type} onChange={event => setType(event.target.value)}>
          <option value="">Tất cả loại</option>
          <option value="opening">Tồn đầu kỳ</option>
          <option value="receipt">Nhập kho</option>
          <option value="sale">Xuất bán</option>
          <option value="reservation">Giữ chỗ</option>
          <option value="release">Giải phóng giữ chỗ</option>
          <option value="adjustment">Điều chỉnh</option>
          <option value="count">Kiểm kê</option>
        </select></label>
        <button className="adm-btn adm-btn-primary" id="inventory-history-search">Tra cứu</button>
        {(applied.q || applied.type || preset !== '30') && (
          <button type="button" className="adm-btn" onClick={resetFilters}>Đặt lại</button>
        )}
      </form>

      <LoadState loading={loading} error={error} reload={reload}/>
      {data && !loading && (
        data.movements.length ? <>
          <div className="adm-scroll"><table className="adm-table" id="inventory-history-table"><thead><tr>
            <th>Thời điểm</th><th>SKU</th><th>Sản phẩm</th><th>Loại</th>
            <th className="num">Thay đổi</th><th>Tồn trước → sau</th><th>Giữ chỗ trước → sau</th>
            <th>Người thực hiện</th><th>Chi tiết</th>
          </tr></thead><tbody>{data.movements.map(movement => <tr key={movement.id}>
            <td>{dateTime(movement.createdAt)}</td>
            <td><span className="inv-sku-code">{movement.sku}</span></td>
            <td><strong>{movement.productName}</strong>{movement.referenceCode && <><br/><small className="adm-muted">Ref: {movement.referenceCode}</small></>}</td>
            <td><span className={`inv-type-badge inv-type-${movement.type}`}>{movementLabels[movement.type] ?? movement.type}</span></td>
            <td className="num">
              <span className={`inv-delta ${movement.onHandDelta > 0 ? 'inv-delta-pos' : movement.onHandDelta < 0 ? 'inv-delta-neg' : 'inv-delta-zero'}`}>
                {signedDelta(movement.onHandDelta)}
              </span>
            </td>
            <td>{quantityRange(movement.onHandBefore, movement.onHandAfter)}</td>
            <td>{quantityRange(movement.reservedBefore, movement.reservedAfter)}</td>
            <td>{movement.changedBy ?? 'Hệ thống'}</td>
            <td><button type="button" className="inv-link-btn" onClick={() => setSelectedId(movement.id)}>Chi tiết</button></td>
          </tr>)}</tbody></table></div>
          {data.pagination.totalPages > 1 && <div className="inv-pager">
            <span>Trang <b>{data.pagination.page}</b>/{data.pagination.totalPages} · {number(data.pagination.total)} giao dịch</span>
            <div className="inv-pager-controls">
              <button type="button" className="inv-page-btn" disabled={applied.page <= 1 || loading}
                onClick={() => setApplied(current => ({ ...current, page: current.page - 1 }))}>Trang trước</button>
              <button type="button" className="inv-page-btn" disabled={applied.page >= data.pagination.totalPages || loading}
                onClick={() => setApplied(current => ({ ...current, page: current.page + 1 }))}>Trang sau</button>
            </div>
          </div>}
        </> : <Empty>Không tìm thấy giao dịch kho phù hợp bộ lọc.</Empty>
      )}
    </section>
    {selectedId && <InventoryMovementDetail id={selectedId} onClose={() => setSelectedId('')}/>}
  </>;
}

function InventoryMovementDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { data, error, loading, reload } = useLoad(() => getInventoryMovementDetail(id), [id]);
  useEffect(() => {
    const el = dialogRef.current;
    if (el && !el.open) el.showModal();
  }, []);
  return <dialog ref={dialogRef} className="inv-dialog" aria-labelledby="inventory-movement-detail-title" onCancel={e => { e.preventDefault(); onClose(); }}>
    <div className="inv-dialog-head">
      <h2 id="inventory-movement-detail-title">Chi tiết giao dịch kho #{id}</h2>
      <button type="button" className="inv-link-btn" onClick={onClose}>Đóng</button>
    </div>
    <div className="inv-dialog-body">
      <LoadState loading={loading} error={error} reload={reload}/>
      {data && !loading && <MovementDetails movement={data}/>}
    </div>
    <div className="inv-dialog-foot">
      {data && <a className="inv-link-btn" href={`#/admin/dieu-chinh-ton?sku=${encodeURIComponent(data.sku)}`} onClick={onClose}>Tạo điều chỉnh cho SKU này</a>}
      <button type="button" className="inv-link-btn inv-link-btn-primary" onClick={onClose}>Đóng</button>
    </div>
  </dialog>;
}

function MovementDetails({ movement }: { movement: InventoryMovement }) {
  return <>
    <div className="inv-detail-cards">
      <div className="inv-detail-card">
        <span>Loại biến động</span>
        <strong><span className={`inv-type-badge inv-type-${movement.type}`}>{movementLabels[movement.type] ?? movement.type}</span></strong>
      </div>
      <div className="inv-detail-card">
        <span>Tồn thực tế (trước → sau)</span>
        <strong>{quantityRange(movement.onHandBefore, movement.onHandAfter)} ({signedDelta(movement.onHandDelta)})</strong>
      </div>
      <div className="inv-detail-card">
        <span>Giữ chỗ (trước → sau)</span>
        <strong>{quantityRange(movement.reservedBefore, movement.reservedAfter)} ({signedDelta(movement.reservedDelta)})</strong>
      </div>
    </div>
    <dl className="inv-dl">
      <dt>Mã giao dịch</dt><dd><span className="inv-sku-code">#{movement.id}</span></dd>
      <dt>SKU / Sản phẩm</dt><dd><span className="inv-sku-code">{movement.sku}</span> · <strong>{movement.productName}</strong></dd>
      <dt>Người thực hiện</dt><dd>{movement.changedBy ?? 'Hệ thống'}</dd>
      <dt>Thời điểm</dt><dd>{dateTime(movement.createdAt)}</dd>
      <dt>Lý do</dt><dd>{movement.reason || '—'}</dd>
      <dt>Chứng từ / Tham chiếu</dt><dd>{movement.referenceCode ?? '—'}</dd>
    </dl>
  </>;
}
