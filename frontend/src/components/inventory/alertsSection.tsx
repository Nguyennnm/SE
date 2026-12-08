import { useState } from 'react';
import type { InventorySection, InventorySectionContext } from './InventorySection';
import { LoadState, StockName, WarehouseCell, WarehouseDialog, WarehouseResults, WarehouseStatus, WarehouseTable } from './InventoryControls';
import { dateTime, errorText, inventoryRequest, listPath, qty, useInventory,
  type InventoryList, type StockItem } from './inventoryApi';

const statusLabels = {
  low: 'Sắp hết hàng', handled: 'Đã xử lý', missing: 'Chưa đủ dữ liệu tồn',
  normal: 'Đủ ngưỡng', unconfigured: 'Chưa đặt ngưỡng',
};
const alertTones = { low: 'warning', handled: 'info', missing: 'neutral', normal: 'success', unconfigured: 'neutral' } as const;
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

  function closeThreshold() { setSelected(undefined); setError(''); }

  return <>
    <form className="wh-toolbar" onSubmit={event => { event.preventDefault(); setPage(1); setQ(draft.trim()); }}>
      <label>Tìm sản phẩm hoặc SKU<input type="search" maxLength={200} value={draft} onChange={event => setDraft(event.target.value)} /></label>
      <label>Trạng thái cảnh báo<select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
        <option value="">Tất cả</option>{Object.entries(statusLabels).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select></label>
      <button type="submit" className="wh-primary">Tìm</button><button type="button" onClick={alerts.refresh}>Làm mới</button>
    </form>
    {notice && <p className="wh-ok" role="status">{notice}</p>}
    {!selected && error && <p className="wh-error" role="alert">{error}</p>}
    {selected && <WarehouseDialog title={`Ngưỡng tối thiểu cho ${selected.sku}`} label="Cấu hình ngưỡng" icon="bell" busy={pending} close={closeThreshold}>
      <form className="wh-form" key={selected.variant_id} onSubmit={event => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get('minimum');
        if (typeof value !== 'string' || value === '') { setError('Nhập ngưỡng tối thiểu.'); return; }
        void save(selected, 'threshold', { minimum_available: Number(value) });
      }}>
        <label>Số lượng khả dụng tối thiểu<input name="minimum" type="number" min={0} max={2147483647} step={1}
          required defaultValue={selected.minimum_available ?? ''} /></label>
        {error && <p className="wh-error" role="alert">{error}</p>}
        <div className="wh-actions"><button type="button" disabled={pending} onClick={closeThreshold}>Hủy</button>
          <button type="submit" className="wh-primary" disabled={pending}>Lưu ngưỡng</button></div>
      </form>
    </WarehouseDialog>}
    <LoadState {...alerts} />
    {alerts.data && <WarehouseResults title="Cảnh báo theo SKU" icon="bell"
      pagination={alerts.data.pagination} onPage={setPage} note={`Kiểm tra lúc ${dateTime(alerts.data.observed_at)}`}>
      {alerts.data.data.length ? <WarehouseTable label="Cảnh báo tồn theo SKU"
        headers={['Sản phẩm / SKU', 'Khả dụng', 'Ngưỡng', 'Trạng thái', 'Cập nhật tồn', ...(manage ? ['Thao tác'] : [])]}>
        {alerts.data.data.map(item => <tr key={item.variant_id} role="row">
          <th role="rowheader" scope="row"><StockName item={item} /></th>
          <WarehouseCell kind="number" label="Khả dụng">{qty(item.quantity_available)}</WarehouseCell>
          <WarehouseCell kind="number" label="Ngưỡng">{qty(item.minimum_available)}</WarehouseCell>
          <WarehouseCell label="Trạng thái"><WarehouseStatus tone={alertTones[item.alert_status]}>{statusLabels[item.alert_status]}</WarehouseStatus>
            {item.acknowledged_at && <small>{dateTime(item.acknowledged_at)}</small>}</WarehouseCell>
          <WarehouseCell label="Cập nhật tồn">{dateTime(item.stock_updated_at)}</WarehouseCell>
          {manage && <WarehouseCell kind="action"><div className="wh-actions">
            <button disabled={pending} onClick={() => { setSelected(item); setError(''); }}>Cấu hình ngưỡng</button>
            {item.alert_status === 'low' && <button disabled={pending} onClick={() =>
              void save(item, 'acknowledge', { stock_token: item.stock_token, config_token: item.config_token })}>Đánh dấu đã xử lý</button>}
          </div></WarehouseCell>}
        </tr>)}
      </WarehouseTable> : <p className="wh-state">Không có SKU khớp bộ lọc.</p>}
    </WarehouseResults>}
  </>;
}

export const alertsSections: InventorySection[] = [{
  path: 'alerts', label: 'Cảnh báo tồn', title: 'Cảnh báo sắp hết hàng',
  permissions: ['inventory:alerts:read', 'inventory:alerts:manage'], Content: Alerts,
}];
