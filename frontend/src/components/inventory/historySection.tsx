import { useState } from 'react';
import { inventoryBase, type InventorySection, type InventorySectionContext } from './InventorySection';
import { LoadState, StockName, WarehouseCell, WarehouseDialog, WarehouseResults, WarehouseStatus, WarehouseTable } from './InventoryControls';
import { dateTime, listPath, qty, useInventory, type InventoryList } from './inventoryApi';

interface Movement {
  id: string;
  sku: string;
  product_name: string;
  variant_name: string;
  movement_type: keyof typeof types;
  on_hand_before: number;
  on_hand_after: number;
  reserved_before: number;
  reserved_after: number;
  actor_id: string;
  actor_name: string;
  source_type: string;
  source_id: string;
  reason?: string;
  occurred_at: string;
}

const types = { receipt: 'Nhập kho', issue: 'Xuất kho', adjustment: 'Điều chỉnh', reserve: 'Giữ chỗ', release: 'Giải phóng giữ chỗ' };
const origins: Record<string, string> = { stock_adjustment: 'Yêu cầu điều chỉnh', goods_receipt: 'Phiếu nhập', order: 'Đơn hàng' };
const formatSource = (item: Movement) => `${origins[item.source_type] ?? item.source_type} · ${item.source_id}`;

function History({ search }: InventorySectionContext) {
  const variantId = new URLSearchParams(search).get('variant_id') ?? '';
  const [filters, setFilters] = useState({ q: '', from: '', to: '', type: '' });
  const [draft, setDraft] = useState(filters);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string>();
  const history = useInventory<InventoryList<Movement>>(listPath('/movements', page, { ...filters, variant_id: variantId }));
  const details = useInventory<{ data: Movement }>(selected ? `/movements/${selected}` : null);
  const item = details.data?.data;
  function field(key: keyof typeof filters, value: string) {
    setDraft(previous => ({ ...previous, [key]: value }));
  }
  return <>
    <form className="wh-toolbar" onSubmit={event => { event.preventDefault(); setFilters(draft); setSelected(undefined); setPage(1); }}>
      <label>Sản phẩm hoặc SKU<input type="search" maxLength={200} value={draft.q} onChange={event => field('q', event.target.value)} /></label>
      <label>Từ ngày<input type="date" value={draft.from} max={draft.to || undefined} onChange={event => field('from', event.target.value)} /></label>
      <label>Đến ngày<input type="date" value={draft.to} min={draft.from || undefined} onChange={event => field('to', event.target.value)} /></label>
      <label>Loại biến động<select value={draft.type} onChange={event => field('type', event.target.value)}>
        <option value="">Tất cả</option>{Object.entries(types).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select></label>
      <button type="submit" className="wh-primary">Lọc lịch sử</button>
      {variantId && <a href={`${inventoryBase}/history`}>Bỏ lọc SKU đã chọn</a>}
    </form>
    <LoadState {...history} />
    {selected && <WarehouseDialog title={`Biến động #${selected}`} label="Chi tiết biến động" icon="history" close={() => setSelected(undefined)}>
      <LoadState {...details} />
      {item && <dl className="wh-pairs">
        <dt>SKU</dt><dd>{item.sku} · {item.product_name}</dd>
        <dt>Loại</dt><dd>{types[item.movement_type]}</dd>
        <dt>Tồn thực tế</dt><dd>{qty(item.on_hand_before)} → {qty(item.on_hand_after)}</dd>
        <dt>Giữ chỗ</dt><dd>{qty(item.reserved_before)} → {qty(item.reserved_after)}</dd>
        <dt>Người thực hiện</dt><dd>{item.actor_name} ({item.actor_id})</dd>
        <dt>Thời điểm</dt><dd>{dateTime(item.occurred_at)}</dd>
        <dt>Chứng từ nguồn</dt><dd>{formatSource(item)}</dd>
        <dt>Lý do</dt><dd>{item.reason || '—'}</dd>
      </dl>}
      <button onClick={() => setSelected(undefined)}>Đóng chi tiết</button>
    </WarehouseDialog>}
    {history.data && <WarehouseResults title="Nhật ký biến động" icon="history" pagination={history.data.pagination} onPage={setPage}>
      {history.data.data.length ? <WarehouseTable label="Lịch sử biến động kho"
        headers={['Sản phẩm / SKU', 'Loại', 'Tồn trước → sau', 'Người thực hiện', 'Thời điểm', 'Chứng từ', 'Chi tiết']}>
        {history.data.data.map(item => <tr key={item.id} role="row">
          <th role="rowheader" scope="row"><StockName item={item} /></th>
          <WarehouseCell label="Loại"><WarehouseStatus tone="info">{types[item.movement_type]}</WarehouseStatus></WarehouseCell>
          <WarehouseCell kind="number" label="Tồn trước → sau">{qty(item.on_hand_before)} → {qty(item.on_hand_after)}</WarehouseCell>
          <WarehouseCell label="Người thực hiện">{item.actor_name}</WarehouseCell>
          <WarehouseCell label="Thời điểm">{dateTime(item.occurred_at)}</WarehouseCell>
          <WarehouseCell label="Chứng từ">{formatSource(item)}</WarehouseCell>
          <WarehouseCell kind="action"><button aria-label={`Xem biến động ${item.id}`} onClick={() => setSelected(item.id)}>Xem</button></WarehouseCell>
        </tr>)}
      </WarehouseTable> : <p className="wh-state">Không có biến động phù hợp.</p>}
    </WarehouseResults>}
  </>;
}

export const historySections: InventorySection[] = [{
  path: 'history', label: 'Lịch sử biến động', title: 'Lịch sử biến động kho',
  permissions: ['inventory:history'], Content: History,
}];
