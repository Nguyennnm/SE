import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getInventoryMovementHistory, getInventoryReport, getOrderStatusReport, getProductReport, getSalesReport, statusLabel,
} from '../../services/reportApi';
import { dateOnly, dateTime, downloadCsv, money, number, useSessionUser } from '../account/ui';
import { Empty, LoadState, PeriodPicker, Stat, lastDays, useLoad } from './shared';
import { hasPermission } from '../../services/session';
import './inventory-admin.css';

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

// UC33 · UC51 — Xem và quản lý mức tồn kho
export function InventoryReportSection() {
  const user = useSessionUser();
  const canViewHistory = hasPermission(user, 'inventory:history');
  const canAdjust = hasPermission(user, 'inventory:adjust:request', 'inventory:adjust:approve', 'inventory:adjust:apply');
  const canAlerts = hasPermission(user, 'inventory:alerts:read', 'inventory:alerts:manage');
  const [historySku, setHistorySku] = useState('');
  const [level, setLevel] = useState('all');
  const [threshold, setThreshold] = useState(5);
  const [q, setQ] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [quickFilter, setQuickFilter] = useState<'all' | 'ok' | 'low' | 'out' | 'untracked'>('all');
  const [sortBy, setSortBy] = useState<'default' | 'avail_asc' | 'avail_desc' | 'value_desc' | 'updated_desc' | 'sku_asc'>('default');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [applied, setApplied] = useState({ level: 'all', threshold: 5, q: '' });
  const { data, error, loading, reload } = useLoad(() => getInventoryReport(applied), [applied.level, applied.threshold, applied.q]);

  const categories = useMemo(
    () => Array.from(new Set((data?.rows ?? []).map(r => r.category).filter(Boolean))).sort(),
    [data?.rows],
  );
  const brands = useMemo(
    () => Array.from(new Set((data?.rows ?? []).map(r => r.brand).filter(Boolean))).sort(),
    [data?.rows],
  );

  const counts = useMemo(() => {
    const rows = data?.rows ?? [];
    let ok = 0; let low = 0; let out = 0; let untracked = 0; let totalReserved = 0; let totalAvailable = 0;
    for (const r of rows) {
      totalReserved += r.reserved;
      totalAvailable += r.available;
      if (!r.tracked) untracked += 1;
      if (r.level === 'out') out += 1;
      else if (r.level === 'low') low += 1;
      else ok += 1;
    }
    return { all: rows.length, ok, low, out, untracked, totalReserved, totalAvailable };
  }, [data?.rows]);

  const filteredRows = useMemo(() => {
    let rows = data?.rows ?? [];
    if (categoryFilter) rows = rows.filter(r => r.category === categoryFilter);
    if (brandFilter) rows = rows.filter(r => r.brand === brandFilter);
    if (quickFilter === 'untracked') rows = rows.filter(r => !r.tracked);
    else if (quickFilter !== 'all') rows = rows.filter(r => r.level === quickFilter);
    if (sortBy === 'default') return rows;
    const sorted = [...rows];
    if (sortBy === 'avail_asc') sorted.sort((a, b) => a.available - b.available);
    else if (sortBy === 'avail_desc') sorted.sort((a, b) => b.available - a.available);
    else if (sortBy === 'value_desc') sorted.sort((a, b) => b.stockValue - a.stockValue);
    else if (sortBy === 'updated_desc') sorted.sort((a, b) => Date.parse(b.lastUpdatedAt ?? '') - Date.parse(a.lastUpdatedAt ?? ''));
    else if (sortBy === 'sku_asc') sorted.sort((a, b) => a.sku.localeCompare(b.sku));
    return sorted;
  }, [data?.rows, categoryFilter, brandFilter, quickFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize);
  const hasLocalFilter = Boolean(categoryFilter || brandFilter || quickFilter !== 'all' || sortBy !== 'default');

  return <>
    {data && !loading && (
      <div className="adm-metric-strip">
        <div className="adm-metric-cell">
          <span className="adm-metric-label"><i className="adm-metric-dot" />Tổng số SKU</span>
          <b>{number(data.summary.skuCount)}</b>
          <small>{counts.untracked > 0 ? `${counts.untracked} SKU chưa khởi tạo kho` : '100% đã theo dõi tồn kho'}</small>
        </div>
        <div className="adm-metric-cell">
          <span className="adm-metric-label"><i className="adm-metric-dot dot-green" />Tồn thực tế</span>
          <b>{number(data.summary.totalUnits)}</b>
          <small>Khả dụng: {number(counts.totalAvailable)} · Giữ chỗ: {number(counts.totalReserved)}</small>
        </div>
        <div className="adm-metric-cell" id="inventory-value">
          <span className="adm-metric-label"><i className="adm-metric-dot dot-purple" />Giá trị tồn (giá bán)</span>
          <b>{money(data.summary.totalValue)}</b>
          <small>Ước tính theo giá niêm yết</small>
        </div>
        <div className="adm-metric-cell">
          <span className="adm-metric-label">
            <i className={`adm-metric-dot ${data.summary.outOfStock > 0 ? 'dot-red' : data.summary.lowStock > 0 ? 'dot-amber' : 'dot-green'}`} />
            Sắp hết / Hết hàng
          </span>
          <b>{number(data.summary.lowStock)} / {number(data.summary.outOfStock)}</b>
          <small>Cần chú ý bổ sung kịp thời</small>
        </div>
      </div>
    )}

    <section className="adm-panel">
      <div className="adm-index-tabs">
        <div className="adm-tab-list" role="tablist" aria-label="Lọc nhanh theo mức tồn">
          {([
            ['all', 'Tất cả', counts.all],
            ['ok', 'Đủ hàng', counts.ok],
            ['low', 'Sắp hết', counts.low],
            ['out', 'Hết hàng', counts.out],
            ...(counts.untracked > 0 ? [['untracked', 'Chưa khởi tạo', counts.untracked] as const] : []),
          ] as const).map(([key, label, count]) => (
            <button
              type="button"
              role="tab"
              aria-selected={quickFilter === key}
              key={key}
              className={`adm-tab${quickFilter === key ? ' is-active' : ''}`}
              onClick={() => { setQuickFilter(key); setPage(1); }}
            >
              {label} {data && <span className="adm-tab-count">{number(count)}</span>}
            </button>
          ))}
        </div>
        <div className="adm-tab-actions">
          <button type="button" className="adm-btn" id="inventory-refresh" onClick={reload}>Làm mới</button>
          <button type="button" className="adm-btn" id="inventory-export" disabled={!filteredRows.length} onClick={() => downloadCsv('bao-cao-ton-kho.csv',
            ['SKU', 'Sản phẩm', 'Danh mục', 'Thương hiệu', 'Tồn thực tế', 'Giữ chỗ', 'Khả dụng', 'Ngưỡng', 'Cập nhật lúc', 'Giá bán', 'Giá trị tồn', 'Mức'],
            filteredRows.map(r => [r.sku, r.variantName || r.productName, r.category, r.brand, r.onHand, r.reserved, r.available, r.threshold, dateTime(r.lastUpdatedAt), r.unitPrice, r.stockValue, r.level]))}>Xuất CSV</button>
        </div>
      </div>

      {/* noValidate: để hệ thống tự báo lỗi ngưỡng không hợp lệ bằng tiếng Việt (sửa lỗi B008) */}
      <form className="inv-subbar inv-inline-form" noValidate onSubmit={e => { e.preventDefault(); setPage(1); setApplied({ level, threshold, q }); }}>
        <label className="inv-grow">Tìm SKU / sản phẩm
          <input id="inventory-q" type="search" value={q} placeholder="Nhập mã SKU hoặc tên sản phẩm…" onChange={e => setQ(e.target.value)}/>
        </label>
        <label>Mức tồn (API)
          <select id="inventory-level" value={level} onChange={e => setLevel(e.target.value)}>
            <option value="all">Tất cả SKU</option><option value="low">Dưới ngưỡng</option><option value="out">Chỉ hết hàng</option>
          </select>
        </label>
        <label>Ngưỡng
          <input id="inventory-threshold" className="inv-narrow-input" type="number" min={0} step={1} value={threshold}
            onChange={e => setThreshold(e.target.value === '' ? 0 : Number(e.target.value))}/>
        </label>
        <label>Danh mục
          <select aria-label="Lọc danh mục" value={categoryFilter} onChange={e => { setCategoryFilter(e.target.value); setPage(1); }}>
            <option value="">Tất cả</option>
            {categories.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label>Thương hiệu
          <select aria-label="Lọc thương hiệu" value={brandFilter} onChange={e => { setBrandFilter(e.target.value); setPage(1); }}>
            <option value="">Tất cả</option>
            {brands.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
        </label>
        <label>Sắp xếp
          <select aria-label="Sắp xếp tồn kho" value={sortBy} onChange={e => { setSortBy(e.target.value as typeof sortBy); setPage(1); }}>
            <option value="default">Mặc định</option>
            <option value="avail_asc">Khả dụng thấp → cao</option>
            <option value="avail_desc">Khả dụng cao → thấp</option>
            <option value="value_desc">Giá trị tồn cao → thấp</option>
            <option value="updated_desc">Cập nhật mới nhất</option>
            <option value="sku_asc">SKU A → Z</option>
          </select>
        </label>
        <button className="adm-btn adm-btn-primary" id="inventory-apply">Áp dụng</button>
        {hasLocalFilter && (
          <button type="button" className="adm-btn" onClick={() => { setCategoryFilter(''); setBrandFilter(''); setQuickFilter('all'); setSortBy('default'); setPage(1); }}>
            Xóa lọc
          </button>
        )}
      </form>

      <LoadState loading={loading} error={error} reload={reload}/>
      {data && !loading && <>
        {pageRows.length ? <>
          <div className="adm-scroll"><table className="adm-table" id="inventory-table"><thead><tr>
            <th>SKU</th><th>Sản phẩm</th><th>Danh mục / Hãng</th>
            <th className="num">Tồn</th><th className="num">Giữ chỗ</th><th>Khả dụng / Ngưỡng</th>
            <th>Cập nhật lúc</th><th className="num">Giá trị tồn</th><th>Trạng thái</th>
            {(canViewHistory || canAdjust || canAlerts) && <th>Thao tác</th>}
          </tr></thead>
            <tbody>{pageRows.map(r => {
              const target = Math.max(1, r.threshold * 2);
              const pct = !r.tracked ? 0 : Math.min(100, Math.round((r.available / target) * 100));
              const healthClass = !r.tracked ? 'inv-health-untracked' : r.level === 'out' ? 'inv-health-out' : r.level === 'low' ? 'inv-health-low' : 'inv-health-ok';
              return <tr key={r.sku} className={`lv-${r.level}`}>
                <td><span className="inv-sku-code">{r.sku}</span></td>
                <td><strong>{r.variantName || r.productName}</strong></td>
                <td><span>{r.category}</span><br/><small className="adm-muted">{r.brand}</small></td>
                <td className="num"><b>{number(r.onHand)}</b></td>
                <td className="num">{number(r.reserved)}</td>
                <td>
                  <div className={`inv-health ${healthClass}`}>
                    <div className="inv-health-top">
                      <b>{r.tracked ? number(r.available) : '—'}</b>
                      <small className="adm-muted">ngưỡng {number(r.threshold)}</small>
                    </div>
                    <span className="inv-health-bar"><i style={{ width: `${pct}%` }}/></span>
                  </div>
                </td>
                <td>{dateTime(r.lastUpdatedAt)}</td>
                <td className="num">{money(r.stockValue)}</td>
                <td>
                  {!r.tracked
                    ? <span className="inv-status-pill inv-status-untracked">Chưa khởi tạo</span>
                    : r.level === 'out'
                      ? <span className="inv-status-pill inv-status-critical">Hết hàng</span>
                      : r.level === 'low'
                        ? <span className="inv-status-pill inv-status-open">Sắp hết</span>
                        : <span className="inv-status-pill inv-status-ok">Đủ hàng</span>}
                </td>
                {(canViewHistory || canAdjust || canAlerts) && <td>
                  <div className="inv-row-actions">
                    {canViewHistory && <button type="button" className="inv-link-btn" onClick={() => setHistorySku(r.sku)}>Biến động</button>}
                    {canAdjust && (
                      r.tracked
                        ? <a className="inv-link-btn" href={`#/admin/dieu-chinh-ton?sku=${encodeURIComponent(r.sku)}`}>Điều chỉnh</a>
                        : <button type="button" className="inv-link-btn" disabled title="SKU chưa có dữ liệu tồn để điều chỉnh">Điều chỉnh</button>
                    )}
                    {canAlerts && <a className="inv-link-btn" href={`#/admin/canh-bao-kho?q=${encodeURIComponent(r.sku)}`}>Ngưỡng</a>}
                  </div>
                </td>}
              </tr>;
            })}</tbody></table></div>

          <div className="inv-pager">
            <span>
              Hiển thị {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filteredRows.length)} / {number(filteredRows.length)} SKU
            </span>
            <div className="inv-pager-controls">
              <label className="inv-pager-size">
                Dòng/trang:
                <select className="inv-select inv-select-sm" value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}>
                  <option value={25}>25</option><option value={50}>50</option><option value={100}>100</option>
                </select>
              </label>
              <button type="button" className="inv-page-btn" disabled={safePage <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>Trước</button>
              <span>Trang <b>{safePage}</b>/{totalPages}</span>
              <button type="button" className="inv-page-btn" disabled={safePage >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>Sau</button>
            </div>
          </div>
        </> : <Empty>Không có SKU phù hợp bộ lọc.</Empty>}
      </>}
    </section>
    {data && <p className="adm-note">{data.note} Thời điểm chụp dữ liệu: {dateTime(data.snapshotAt)}.</p>}
    {historySku && <InventoryMovementDialog sku={historySku} onClose={() => setHistorySku('')}/>}
  </>;
}

function InventoryMovementDialog({ sku, onClose }: { sku: string; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { data, error, loading, reload } = useLoad(() => getInventoryMovementHistory(sku, page), [sku, page]);
  useEffect(() => {
    const el = dialogRef.current;
    if (el && !el.open) el.showModal();
  }, []);
  return <dialog ref={dialogRef} className="inv-dialog" aria-labelledby="inventory-history-title" onCancel={e => { e.preventDefault(); onClose(); }}>
    <div className="inv-dialog-head">
      <h2 id="inventory-history-title">Biến động tồn kho — <span className="inv-sku-code">{sku}</span></h2>
      <button type="button" className="inv-link-btn" onClick={onClose}>Đóng</button>
    </div>
    <div className="inv-dialog-body">
      <LoadState loading={loading} error={error} reload={reload}/>
      {data && !loading && <>
        <div className="inv-detail-cards">
          <div className="inv-detail-card"><span>Sản phẩm</span><strong>{data.productName}</strong></div>
          <div className="inv-detail-card"><span>Tồn thực tế</span><strong>{number(data.onHand)}</strong></div>
          <div className="inv-detail-card"><span>Đang giữ chỗ</span><strong>{number(data.reserved)}</strong></div>
          <div className="inv-detail-card"><span>Khả dụng</span><strong>{number(data.available)}</strong></div>
        </div>
        {data.movements.length ? <div className="adm-scroll"><table className="adm-table"><thead><tr><th>Thời gian</th><th>Loại</th><th className="num">Thay đổi tồn</th><th className="num">Giữ chỗ</th><th>Lý do</th><th>Tham chiếu</th><th>Người thực hiện</th></tr></thead>
          <tbody>{data.movements.map((movement, index) => <tr key={`${movement.createdAt}-${index}`}>
            <td>{dateTime(movement.createdAt)}</td>
            <td><span className={`inv-type-badge inv-type-${movement.type}`}>{movementTypeLabel(movement.type)}</span></td>
            <td className="num"><span className={`inv-delta ${movement.onHandDelta > 0 ? 'inv-delta-pos' : movement.onHandDelta < 0 ? 'inv-delta-neg' : 'inv-delta-zero'}`}>{movement.onHandDelta > 0 ? '+' : ''}{movement.onHandDelta}</span></td>
            <td className="num">{movement.reservedDelta > 0 ? '+' : ''}{movement.reservedDelta}</td>
            <td>{movement.reason}</td><td>{movement.referenceCode ?? '—'}</td><td>{movement.changedBy ?? '—'}</td>
          </tr>)}</tbody></table></div>
          : <Empty>Chưa có lịch sử biến động cho SKU này.</Empty>}
        {data.pagination.totalPages > 1 && <div className="inv-pager">
          <span>Trang {data.pagination.page}/{data.pagination.totalPages} · {data.pagination.total} biến động</span>
          <div className="inv-pager-controls">
            <button type="button" className="inv-page-btn" disabled={page <= 1 || loading} onClick={() => setPage(current => current - 1)}>Trang trước</button>
            <button type="button" className="inv-page-btn" disabled={page >= data.pagination.totalPages || loading} onClick={() => setPage(current => current + 1)}>Trang sau</button>
          </div>
        </div>}
      </>}
    </div>
    <div className="inv-dialog-foot">
      <a className="inv-link-btn" href={`#/admin/lich-su-kho?q=${encodeURIComponent(sku)}`} onClick={onClose}>Mở trang Lịch sử kho</a>
      <button type="button" className="inv-link-btn inv-link-btn-primary" onClick={onClose}>Đóng</button>
    </div>
  </dialog>;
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
