import { useState } from 'react';
import type { InventorySection, InventorySectionContext } from './InventorySection';
import { LoadState, StockName, WarehousePagination, WarehouseTable } from './InventoryControls';
import { dateTime, errorText, inventoryRequest, listPath, qty, useInventory,
  type InventoryList, type StockItem } from './inventoryApi';

const statusLabels = {
  low: 'Sắp hết hàng', handled: 'Đã xử lý', missing: 'Chưa đủ dữ liệu tồn',
  normal: 'Đủ ngưỡng', unconfigured: 'Chưa đặt ngưỡng',
};
interface AlertItem extends StockItem {
  alert_status: keyof typeof statusLabels;
  stock_token: string | null;
  config_token: string | null;
  acknowledged_at: string | null;
}

function Alerts({ permissions }: InventorySectionContext) {
  const manage = permissions.includes('inventory:alerts:manage');
  const [draft, setDraft] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AlertItem>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const alerts = useInventory<InventoryList<AlertItem>>(listPath('/alerts', page, { q, status }));

  async function save(item: AlertItem, action: 'threshold' | 'acknowledge', body: unknown) {
    if (pending) return;
    setPending(true);
    setNotice('');
    setError('');
    try {
      await inventoryRequest(`/alerts/${item.variant_id}/${action}`, {
        method: action === 'threshold' ? 'PATCH' : 'POST', body,
      });
      setNotice(action === 'threshold' ? 'Đã lưu ngưỡng tối thiểu.' : 'Đã đánh dấu cảnh báo được xử lý.');
      if (action === 'threshold') setSelected(undefined);
      alerts.refresh();
    } catch (error) {
      setError(errorText(error));
    } finally { setPending(false); }
  }

  return <>
    <form className="wh-toolbar" onSubmit={event => { event.preventDefault(); setPage(1); setQ(draft.trim()); }}>
      <label>Tìm sản phẩm hoặc SKU<input type="search" maxLength={200} value={draft} onChange={event => setDraft(event.target.value)} /></label>
      <label>Trạng thái cảnh báo<select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
        <option value="">Tất cả</option>{Object.entries(statusLabels).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select></label>
      <button type="submit" className="wh-primary">Tìm</button><button type="button" onClick={alerts.refresh}>Làm mới</button>
    </form>
    {notice && <p className="wh-ok" role="status">{notice}</p>}
    {error && <p className="wh-error" role="alert">{error}</p>}
    {selected && <section className="wh-panel" aria-label="Cấu hình ngưỡng">
      <h2>Ngưỡng tối thiểu cho {selected.sku}</h2>
      <form className="wh-toolbar" key={selected.variant_id} onSubmit={event => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get('minimum');
        if (typeof value !== 'string' || value === '') { setError('Nhập ngưỡng tối thiểu.'); return; }
        void save(selected, 'threshold', { minimum_available: Number(value) });
      }}>
        <label>Số lượng khả dụng tối thiểu<input name="minimum" type="number" min={0} max={2147483647} step={1}
          required defaultValue={selected.minimum_available ?? ''} /></label>
        <button type="submit" className="wh-primary" disabled={pending}>Lưu ngưỡng</button>
        <button type="button" disabled={pending} onClick={() => { setSelected(undefined); setError(''); }}>Hủy</button>
      </form>
    </section>}
    <LoadState {...alerts} />
    {alerts.data && <>
      <p className="wh-muted">Kiểm tra cảnh báo lúc {dateTime(alerts.data.observed_at)}. Cảnh báo xuất hiện khi tồn khả dụng thấp hơn ngưỡng.</p>
      {alerts.data.data.length ? <WarehouseTable label="Cảnh báo tồn theo SKU"
        headers={['Sản phẩm / SKU', 'Khả dụng', 'Ngưỡng', 'Trạng thái', 'Cập nhật tồn', ...(manage ? ['Thao tác'] : [])]}>
        {alerts.data.data.map(item => <tr key={item.variant_id}>
          <th scope="row"><StockName item={item} /></th><td>{qty(item.quantity_available)}</td><td>{qty(item.minimum_available)}</td>
          <td>{statusLabels[item.alert_status]}{item.acknowledged_at && <small>{dateTime(item.acknowledged_at)}</small>}</td>
          <td>{dateTime(item.stock_updated_at)}</td>
          {manage && <td><div className="wh-actions">
            <button disabled={pending} onClick={() => { setSelected(item); setError(''); }}>Cấu hình ngưỡng</button>
            {item.alert_status === 'low' && <button disabled={pending} onClick={() =>
              void save(item, 'acknowledge', { stock_token: item.stock_token, config_token: item.config_token })}>Đánh dấu đã xử lý</button>}
          </div></td>}
        </tr>)}
      </WarehouseTable> : <p className="wh-state">Không có SKU khớp bộ lọc.</p>}
      <WarehousePagination pagination={alerts.data.pagination} onPage={setPage} />
    </>}
  </>;
}

export const alertsSections: InventorySection[] = [{
  path: 'alerts', label: 'Cảnh báo tồn', title: 'Cảnh báo sắp hết hàng',
  permissions: ['inventory:alerts:read', 'inventory:alerts:manage'], Content: Alerts,
}];
