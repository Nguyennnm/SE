import { useState } from 'react';
import {
  getInventoryMovementHistory, getInventoryReport, getOrderStatusReport, getProductReport, getSalesReport, statusLabel,
} from '../../services/reportApi';
import { dateOnly, dateTime, downloadCsv, money, number, useSessionUser } from '../account/ui';
import { Empty, LoadState, PeriodPicker, Stat, lastDays, useLoad } from './shared';
import { hasPermission } from '../../services/session';

// UC49 — Báo cáo bán hàng và doanh thu
export function SalesReportSection() {
  const [period, setPeriod] = useState(lastDays(30));
  const [groupBy, setGroupBy] = useState('day');
  const { data, error, loading, reload } = useLoad(() => getSalesReport({ ...period, groupBy }), [period.from, period.to, groupBy]);
  const label = groupBy === 'day' ? 'Ngày' : groupBy === 'week' ? 'Tuần bắt đầu' : 'Tháng';
  return <>
    <PeriodPicker value={period} onChange={setPeriod}>
      <label>Tổng hợp theo<select id="sales-group" value={groupBy} onChange={e => setGroupBy(e.target.value)}>
        <option value="day">Ngày</option><option value="week">Tuần</option><option value="month">Tháng</option></select></label>
    </PeriodPicker>
    <LoadState loading={loading} error={error} reload={reload}/>
    {data && !loading && <>
      <div className="adm-stats">
        <Stat id="sales-revenue" label="Doanh thu thuần" value={money(data.totals.revenue)}/>
        <Stat label="Số đơn hoàn tất" value={number(data.totals.orders)}/>
        <Stat label="Sản phẩm bán ra" value={number(data.totals.items)}/>
        <Stat label="Giảm giá" value={money(data.totals.discount)}/>
      </div>
      <section className="adm-panel">
        <div className="adm-panel-head"><h2>Chi tiết theo {label.toLowerCase()}</h2>
          <button className="adm-btn" id="sales-export" disabled={!data.rows.length} onClick={() => downloadCsv(`bao-cao-doanh-thu_${data.period.from}_${data.period.to}.csv`,
            [label, 'Số đơn', 'Số sản phẩm', 'Tiền hàng', 'Giảm giá', 'Doanh thu'],
            data.rows.map(r => [r.periodStart, r.orders, r.items, r.grossRevenue, r.discount, r.revenue]))}>Tải CSV</button></div>
        {data.rows.length ? <table className="adm-table" id="sales-table"><thead><tr><th>{label}</th><th className="num">Số đơn</th><th className="num">Số SP</th><th className="num">Tiền hàng</th><th className="num">Giảm giá</th><th className="num">Doanh thu</th></tr></thead>
          <tbody>{data.rows.map(r => <tr key={r.periodStart}><td>{groupBy === 'month' ? r.periodStart.slice(0, 7) : dateOnly(r.periodStart)}</td><td className="num">{r.orders}</td><td className="num">{r.items}</td><td className="num">{money(r.grossRevenue)}</td><td className="num">{money(r.discount)}</td><td className="num"><b>{money(r.revenue)}</b></td></tr>)}</tbody>
          <tfoot><tr><td>Tổng</td><td className="num">{data.totals.orders}</td><td className="num">{data.totals.items}</td><td className="num">{money(data.totals.grossRevenue)}</td><td className="num">{money(data.totals.discount)}</td><td className="num"><b>{money(data.totals.revenue)}</b></td></tr></tfoot></table>
          : <Empty>Không có giao dịch hoàn tất trong kỳ đã chọn.</Empty>}
      </section>
      <div className="adm-grid-2">
        <section className="adm-panel"><h2>Theo kênh bán</h2>
          {data.byChannel.length ? <ul className="adm-list">{data.byChannel.map(c => <li key={c.channel}><span>{c.channel === 'online' ? 'Trực tuyến' : c.channel === 'pos' ? 'Tại quầy' : c.channel}</span><b>{money(c.revenue)}</b><small>{c.orders} đơn</small></li>)}</ul> : <Empty>Chưa có dữ liệu.</Empty>}
        </section>
        <section className="adm-panel"><h2>Đơn không tính doanh thu</h2>
          {data.excludedOrders.length ? <ul className="adm-list">{data.excludedOrders.map(s => <li key={s.status}><span>{statusLabel(s.status)}</span><b>{s.count} đơn</b></li>)}</ul> : <Empty>Không có.</Empty>}
        </section>
      </div>
      <p className="adm-note">{data.note} Cập nhật lúc {dateTime(data.generatedAt)}.</p>
    </>}
  </>;
}

// UC50 — Báo cáo doanh số sản phẩm
export function ProductReportSection() {
  const [period, setPeriod] = useState(lastDays(30));
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [applied, setApplied] = useState({ q: '', category: '' });
  const { data, error, loading, reload } = useLoad(() => getProductReport({ ...period, ...applied }), [period.from, period.to, applied.q, applied.category]);
  return <>
    <PeriodPicker value={period} onChange={p => { setPeriod(p); setApplied({ q, category }); }}>
      <label>Danh mục<select id="product-category" value={category} onChange={e => setCategory(e.target.value)}>
        <option value="">Tất cả</option><option value="Laptop">Laptop</option><option value="Điện thoại">Điện thoại</option><option value="Máy tính bảng">Máy tính bảng</option></select></label>
      <label>Từ khóa / SKU<input id="product-q" value={q} onChange={e => setQ(e.target.value)} placeholder="iPhone, PV-..."/></label>
    </PeriodPicker>
    <LoadState loading={loading} error={error} reload={reload}/>
    {data && !loading && <section className="adm-panel">
      <div className="adm-panel-head"><h2>Xếp hạng theo số lượng bán</h2>
        <button className="adm-btn" id="product-export" disabled={!data.rows.length} onClick={() => downloadCsv(`doanh-so-san-pham_${data.period.from}_${data.period.to}.csv`,
          ['Hạng', 'SKU', 'Sản phẩm', 'Phiên bản', 'Danh mục', 'Thương hiệu', 'Số lượng', 'Số đơn', 'Doanh thu', 'Trạng thái'],
          data.rows.map(r => [r.rank, r.sku, r.productName, r.variantName, r.category, r.brand, r.quantity, r.orders, r.revenue, r.isActive ? 'Đang bán' : 'Ngừng bán']))}>Tải CSV</button></div>
      {data.rows.length ? <table className="adm-table" id="product-table"><thead><tr><th>#</th><th>SKU</th><th>Sản phẩm</th><th>Danh mục</th><th>Thương hiệu</th><th className="num">SL bán</th><th className="num">Doanh thu</th></tr></thead>
        <tbody>{data.rows.map(r => <tr key={r.sku}><td>{r.rank}</td><td>{r.sku}</td><td>{r.variantName || r.productName}{!r.isActive && <span className="adm-tag adm-tag-warn">Ngừng bán</span>}</td><td>{r.category}</td><td>{r.brand}</td><td className="num">{r.quantity}</td><td className="num">{money(r.revenue)}</td></tr>)}</tbody>
        <tfoot><tr><td colSpan={5}>Tổng</td><td className="num">{data.totals.quantity}</td><td className="num">{money(data.totals.revenue)}</td></tr></tfoot></table>
        : <Empty>Bộ lọc không có kết quả. Hãy đổi kỳ báo cáo hoặc bỏ bớt điều kiện lọc.</Empty>}
    </section>}
  </>;
}

// UC51 — Báo cáo tồn kho
export function InventoryReportSection() {
  const user = useSessionUser();
  const canViewHistory = hasPermission(user, 'inventory:history');
  const [historySku, setHistorySku] = useState('');
  const [level, setLevel] = useState('all');
  const [threshold, setThreshold] = useState(5);
  const [q, setQ] = useState('');
  const [applied, setApplied] = useState({ level: 'all', threshold: 5, q: '' });
  const { data, error, loading, reload } = useLoad(() => getInventoryReport(applied), [applied.level, applied.threshold, applied.q]);
  return <>
    {/* noValidate: để hệ thống tự báo lỗi ngưỡng không hợp lệ bằng tiếng Việt (sửa lỗi B008) */}
    <form className="adm-filters" noValidate onSubmit={e => { e.preventDefault(); setApplied({ level, threshold, q }); }}>
      <label>Hiển thị<select id="inventory-level" value={level} onChange={e => setLevel(e.target.value)}>
        <option value="all">Tất cả SKU</option><option value="low">Dưới ngưỡng (sắp hết + hết)</option><option value="out">Chỉ hết hàng</option></select></label>
      <label>Ngưỡng mặc định<input id="inventory-threshold" type="number" min={0} step={1} value={threshold} onChange={e => setThreshold(e.target.value === '' ? 0 : Number(e.target.value))}/></label>
      <label>Tìm SKU / tên<input id="inventory-q" value={q} onChange={e => setQ(e.target.value)}/></label>
      <button className="adm-btn adm-btn-primary" id="inventory-apply">Xem báo cáo</button>
    </form>
    <LoadState loading={loading} error={error} reload={reload}/>
    {data && !loading && <>
      <div className="adm-stats">
        <Stat label="Số SKU" value={number(data.summary.skuCount)}/>
        <Stat label="Tổng tồn" value={number(data.summary.totalUnits)}/>
        <Stat id="inventory-value" label="Giá trị tồn (giá bán)" value={money(data.summary.totalValue)}/>
        <Stat label="Sắp hết / Hết hàng" value={`${data.summary.lowStock} / ${data.summary.outOfStock}`}/>
      </div>
      <section className="adm-panel">
        <div className="adm-panel-head"><h2>Chi tiết tồn kho</h2>
          <button className="adm-btn" id="inventory-refresh" onClick={reload}>Làm mới</button>
          <button className="adm-btn" id="inventory-export" disabled={!data.rows.length} onClick={() => downloadCsv('bao-cao-ton-kho.csv',
            ['SKU', 'Sản phẩm', 'Danh mục', 'Thương hiệu', 'Tồn thực tế', 'Giữ chỗ', 'Khả dụng', 'Ngưỡng', 'Cập nhật lúc', 'Giá bán', 'Giá trị tồn', 'Mức'],
            data.rows.map(r => [r.sku, r.variantName || r.productName, r.category, r.brand, r.onHand, r.reserved, r.available, r.threshold, dateTime(r.lastUpdatedAt), r.unitPrice, r.stockValue, r.level]))}>Tải CSV</button></div>
        {data.rows.length ? <div className="adm-scroll"><table className="adm-table" id="inventory-table"><thead><tr><th>SKU</th><th>Sản phẩm</th><th>Danh mục</th><th className="num">Tồn</th><th className="num">Giữ chỗ</th><th className="num">Khả dụng</th><th className="num">Ngưỡng</th><th>Cập nhật lúc</th><th className="num">Giá trị tồn</th><th>Mức</th>{canViewHistory && <th>Lịch sử</th>}</tr></thead>
          <tbody>{data.rows.slice(0, 300).map(r => <tr key={r.sku} className={`lv-${r.level}`}><td>{r.sku}</td><td>{r.variantName || r.productName}</td><td>{r.category}</td><td className="num">{r.onHand}</td><td className="num">{r.reserved}</td><td className="num">{r.available}</td><td className="num">{r.threshold}</td>
            <td>{dateTime(r.lastUpdatedAt)}</td><td className="num">{money(r.stockValue)}</td>
            <td>{r.level === 'out' ? <span className="adm-tag adm-tag-bad">Hết hàng</span> : r.level === 'low' ? <span className="adm-tag adm-tag-warn">Sắp hết</span> : <span className="adm-tag">Đủ</span>}{!r.tracked && <span className="adm-tag">Chưa khởi tạo</span>}</td>
            {canViewHistory && <td><button className="adm-btn" onClick={() => setHistorySku(r.sku)}>Biến động</button></td>}</tr>)}</tbody></table></div>
          : <Empty>Không có SKU phù hợp bộ lọc.</Empty>}
        {data.rows.length > 300 && <p className="adm-note">Đang hiển thị 300/{data.rows.length} dòng — tải CSV để xem đầy đủ.</p>}
      </section>
      <p className="adm-note">{data.note} Thời điểm chụp dữ liệu: {dateTime(data.snapshotAt)}.</p>
      {historySku && <InventoryMovementDialog sku={historySku} onClose={() => setHistorySku('')}/>}
    </>}
  </>;
}

function InventoryMovementDialog({ sku, onClose }: { sku: string; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useLoad(() => getInventoryMovementHistory(sku, page), [sku, page]);
  return <section className="adm-panel" role="region" aria-labelledby="inventory-history-title">
    <div className="adm-panel-head"><h2 id="inventory-history-title">Biến động tồn kho — {sku}</h2>
      <button className="adm-btn" onClick={onClose}>Đóng</button></div>
    <LoadState loading={loading} error={error} reload={reload}/>
    {data && !loading && <>
      <p className="adm-note">{data.productName}: tồn {data.onHand}, giữ chỗ {data.reserved}, khả dụng {data.available}. Cập nhật lúc {dateTime(data.lastUpdatedAt)}.</p>
      {data.movements.length ? <div className="adm-scroll"><table className="adm-table"><thead><tr><th>Thời gian</th><th>Loại</th><th className="num">Thay đổi tồn</th><th className="num">Thay đổi giữ chỗ</th><th>Lý do</th><th>Mã tham chiếu</th><th>Người thực hiện</th></tr></thead>
        <tbody>{data.movements.map((movement, index) => <tr key={`${movement.createdAt}-${index}`}><td>{dateTime(movement.createdAt)}</td><td>{movementTypeLabel(movement.type)}</td><td className="num">{movement.onHandDelta > 0 ? '+' : ''}{movement.onHandDelta}</td><td className="num">{movement.reservedDelta > 0 ? '+' : ''}{movement.reservedDelta}</td><td>{movement.reason}</td><td>{movement.referenceCode ?? '—'}</td><td>{movement.changedBy ?? '—'}</td></tr>)}</tbody></table></div>
        : <Empty>Chưa có lịch sử biến động cho SKU này.</Empty>}
      {data.pagination.totalPages > 1 && <div className="adm-panel-head">
        <button className="adm-btn" disabled={page <= 1 || loading} onClick={() => setPage(current => current - 1)}>Trang trước</button>
        <span>Trang {data.pagination.page}/{data.pagination.totalPages} · {data.pagination.total} biến động</span>
        <button className="adm-btn" disabled={page >= data.pagination.totalPages || loading} onClick={() => setPage(current => current + 1)}>Trang sau</button>
      </div>}
    </>}
  </section>;
}

function movementTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    opening: 'Tồn đầu kỳ',
    receipt: 'Nhập kho',
    sale: 'Xuất bán',
    reservation: 'Giữ chỗ',
    release: 'Giải phóng giữ chỗ',
    adjustment: 'Điều chỉnh',
    count: 'Kiểm kê',
  };
  return labels[type] ?? type;
}

// UC52 — Báo cáo trạng thái đơn hàng
export function OrderStatusSection() {
  const [period, setPeriod] = useState(lastDays(30));
  const [status, setStatus] = useState('');
  const { data, error, loading, reload } = useLoad(() => getOrderStatusReport({ ...period, status }), [period.from, period.to, status]);
  const max = Math.max(1, ...(data?.byStatus.map(s => s.count) ?? [1]));
  return <>
    <PeriodPicker value={period} onChange={p => { setPeriod(p); setStatus(''); }}/>
    <LoadState loading={loading} error={error} reload={reload}/>
    {data && !loading && <>
      <div className="adm-stats">
        <Stat id="orders-total" label="Tổng số đơn" value={number(data.total)}/>
        <Stat label="Tỷ lệ hủy" value={`${data.cancellationRate}%`}/>
        <Stat label="Thời gian xác nhận TB" value={data.averageConfirmHours == null ? '—' : `${data.averageConfirmHours} giờ`}/>
      </div>
      <section className="adm-panel"><h2>Phân bố theo trạng thái <small>(bấm để xem danh sách đơn)</small></h2>
        {data.byStatus.length ? <ul className="adm-hbars adm-hbars-click">{data.byStatus.map(s => <li key={s.status}>
          <button id={`status-${s.status}`} aria-pressed={status === s.status} onClick={() => setStatus(status === s.status ? '' : s.status)}>
            <span>{statusLabel(s.status)}</span><i style={{ width: `${(s.count / max) * 100}%` }} className={`st-${s.status}`}/><b>{s.count}</b></button>
        </li>)}</ul> : <Empty>Không có đơn hàng trong kỳ đã chọn.</Empty>}
      </section>
      {data.selectedStatus && <section className="adm-panel"><h2>Đơn “{statusLabel(data.selectedStatus)}”</h2>
        {data.orders.length ? <div className="adm-scroll"><table className="adm-table" id="orders-table"><thead><tr><th>Mã đơn</th><th>Khách hàng</th><th>Ngày tạo</th><th>Xác nhận</th><th className="num">SL</th><th className="num">Tổng tiền</th>{data.selectedStatus === 'cancelled' && <th>Lý do hủy</th>}</tr></thead>
          <tbody>{data.orders.map(o => <tr key={o.orderCode}><td>{o.orderCode}</td><td>{o.customer}</td><td>{dateTime(o.createdAt)}</td><td>{dateTime(o.confirmedAt)}</td><td className="num">{o.items}</td><td className="num">{money(o.total)}</td>{data.selectedStatus === 'cancelled' && <td>{o.cancelReason ?? '—'}</td>}</tr>)}</tbody></table></div>
          : <Empty>Không có đơn.</Empty>}
      </section>}
    </>}
  </>;
}
