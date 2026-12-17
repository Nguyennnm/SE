import { useState } from 'react';
import {
  getInventoryMovementDetail, searchInventoryMovements, type InventoryMovement, type InventoryMovementSearch,
} from '../../services/reportApi';
import { dateTime, useSessionUser } from '../account/ui';
import { hasPermission } from '../../services/session';
import { Empty, LoadState, lastDays, useLoad } from './shared';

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
  before == null || after == null ? 'Chưa có dữ liệu' : `${before} → ${after}`;

export function InventoryMovementSection() {
  const user = useSessionUser();
  const canView = hasPermission(user, 'inventory:history');
  const initialPeriod = lastDays(30);
  const [from, setFrom] = useState(initialPeriod.from);
  const [to, setTo] = useState(initialPeriod.to);
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [applied, setApplied] = useState<InventoryMovementSearch>({
    from: initialPeriod.from, to: initialPeriod.to, q: '', type: '', page: 1, pageSize: 20,
  });
  const { data, error, loading, reload } = useLoad(
    () => searchInventoryMovements(applied),
    [applied.from, applied.to, applied.q, applied.type, applied.page, applied.pageSize]
  );

  if (!canView) return <p className="adm-muted">Bạn không có quyền xem lịch sử biến động kho.</p>;

  return <>
    <form className="adm-filters" noValidate onSubmit={event => {
      event.preventDefault();
      setApplied(current => ({ ...current, from, to, q: q.trim(), type, page: 1 }));
    }}>
      <label>Từ ngày<input id="inventory-history-from" type="date" value={from} onChange={event => setFrom(event.target.value)}/></label>
      <label>Đến ngày<input id="inventory-history-to" type="date" value={to} onChange={event => setTo(event.target.value)}/></label>
      <label>SKU / sản phẩm<input id="inventory-history-query" value={q} maxLength={180} onChange={event => setQ(event.target.value)} placeholder="Nhập SKU hoặc tên sản phẩm"/></label>
      <label>Loại biến động<select id="inventory-history-type" value={type} onChange={event => setType(event.target.value)}>
        <option value="">Tất cả</option>
        <option value="opening">Tồn đầu kỳ</option>
        <option value="receipt">Nhập kho</option>
        <option value="sale">Xuất bán</option>
        <option value="reservation">Giữ chỗ</option>
        <option value="release">Giải phóng giữ chỗ</option>
        <option value="adjustment">Điều chỉnh</option>
        <option value="count">Kiểm kê</option>
      </select></label>
      <button className="adm-btn adm-btn-primary" id="inventory-history-search">Tra cứu</button>
    </form>

    <LoadState loading={loading} error={error} reload={reload}/>
    {data && !loading && <section className="adm-panel">
      <div className="adm-panel-head">
        <h2>Lịch sử giao dịch kho <small>({data.pagination.total} giao dịch)</small></h2>
        <button className="adm-btn" id="inventory-history-refresh" onClick={reload}>Làm mới</button>
      </div>
      {data.movements.length ? <>
        <div className="adm-scroll"><table className="adm-table" id="inventory-history-table"><thead><tr>
          <th>Thời điểm</th><th>SKU</th><th>Sản phẩm</th><th>Loại</th><th>Tồn trước → sau</th><th>Giữ chỗ trước → sau</th><th>Người thực hiện</th><th>Chi tiết</th>
        </tr></thead><tbody>{data.movements.map(movement => <tr key={movement.id}>
          <td>{dateTime(movement.createdAt)}</td><td>{movement.sku}</td><td>{movement.productName}</td>
          <td>{movementLabels[movement.type] ?? movement.type}</td>
          <td>{quantityRange(movement.onHandBefore, movement.onHandAfter)}</td>
          <td>{quantityRange(movement.reservedBefore, movement.reservedAfter)}</td>
          <td>{movement.changedBy ?? '—'}</td>
          <td><button className="adm-btn" onClick={() => setSelectedId(movement.id)}>Xem</button></td>
        </tr>)}</tbody></table></div>
        {data.pagination.totalPages > 1 && <div className="adm-panel-head">
          <button className="adm-btn" disabled={applied.page <= 1 || loading}
            onClick={() => setApplied(current => ({ ...current, page: current.page - 1 }))}>Trang trước</button>
          <span>Trang {data.pagination.page}/{data.pagination.totalPages}</span>
          <button className="adm-btn" disabled={applied.page >= data.pagination.totalPages || loading}
            onClick={() => setApplied(current => ({ ...current, page: current.page + 1 }))}>Trang sau</button>
        </div>}
      </> : <Empty>Không tìm thấy giao dịch kho phù hợp bộ lọc.</Empty>}
    </section>}
    {selectedId && <InventoryMovementDetail id={selectedId} onClose={() => setSelectedId('')}/>}
  </>;
}

function InventoryMovementDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error, loading, reload } = useLoad(() => getInventoryMovementDetail(id), [id]);
  return <section className="adm-panel" role="region" aria-labelledby="inventory-movement-detail-title">
    <div className="adm-panel-head"><h2 id="inventory-movement-detail-title">Chi tiết giao dịch kho</h2>
      <button className="adm-btn" onClick={onClose}>Đóng</button></div>
    <LoadState loading={loading} error={error} reload={reload}/>
    {data && !loading && <MovementDetails movement={data}/>}
  </section>;
}

function MovementDetails({ movement }: { movement: InventoryMovement }) {
  return <table className="adm-table"><tbody>
    <tr><th>Mã giao dịch</th><td>{movement.id}</td></tr>
    <tr><th>SKU / Sản phẩm</th><td>{movement.sku} · {movement.productName}</td></tr>
    <tr><th>Loại biến động</th><td>{movementLabels[movement.type] ?? movement.type}</td></tr>
    <tr><th>Tồn thực tế</th><td>{quantityRange(movement.onHandBefore, movement.onHandAfter)} (thay đổi {movement.onHandDelta > 0 ? '+' : ''}{movement.onHandDelta})</td></tr>
    <tr><th>Số lượng giữ chỗ</th><td>{quantityRange(movement.reservedBefore, movement.reservedAfter)} (thay đổi {movement.reservedDelta > 0 ? '+' : ''}{movement.reservedDelta})</td></tr>
    <tr><th>Người thực hiện</th><td>{movement.changedBy ?? '—'}</td></tr>
    <tr><th>Thời điểm</th><td>{dateTime(movement.createdAt)}</td></tr>
    <tr><th>Lý do</th><td>{movement.reason}</td></tr>
    <tr><th>Mã tham chiếu</th><td>{movement.referenceCode ?? '—'}</td></tr>
  </tbody></table>;
}
