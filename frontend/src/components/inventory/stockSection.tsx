import { useState } from 'react';
import { inventoryBase, type InventorySection, type InventorySectionContext } from './InventorySection';
import { LoadState, StockName, StockQuantities, WarehouseCell, WarehouseResults, WarehouseTable } from './InventoryControls';
import { dateTime, listPath, qty, useInventory, type InventoryList, type StockItem } from './inventoryApi';

function StockPage({ availableSections, permissions }: InventorySectionContext) {
  const [draft, setDraft] = useState('');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const categories = useInventory<{ data: { id: string; name: string }[] }>('/categories');
  const stock = useInventory<InventoryList<StockItem>>(listPath('/stock', page, { q, category_id: category, status }));
  const history = availableSections.includes('history');
  const adjust = availableSections.includes('adjustments') && permissions.includes('inventory:adjust:request');

  return <>
    <form className="wh-toolbar" onSubmit={event => { event.preventDefault(); setQ(draft.trim()); setPage(1); }}>
      <label>Tìm sản phẩm hoặc SKU<input type="search" maxLength={200} value={draft} onChange={event => setDraft(event.target.value)} /></label>
      <label>Danh mục<select value={category} onChange={event => { setCategory(event.target.value); setPage(1); }}>
        <option value="">Tất cả</option>{categories.data?.data.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label>Trạng thái tồn<select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
        <option value="">Tất cả</option><option value="in-stock">Còn tồn khả dụng</option>
        <option value="out">Hết tồn khả dụng</option><option value="low">Dưới ngưỡng</option>
        <option value="missing">Chưa có dữ liệu tồn</option>
      </select></label>
      <button type="submit" className="wh-primary">Tìm</button>
      <button type="button" onClick={() => { stock.refresh(); if (categories.error) categories.refresh(); }}>Làm mới</button>
    </form>
    {categories.error && <p className="wh-state" role="alert">Chưa tải được bộ lọc danh mục.</p>}
    <LoadState {...stock} />
    {stock.data && <WarehouseResults title="Tồn kho theo SKU" icon="box"
      pagination={stock.data.pagination} onPage={setPage} note={`Tra cứu lúc ${dateTime(stock.data.observed_at)}`}>
      {stock.data.data.length ? <WarehouseTable label="Tồn kho theo SKU"
        headers={['Sản phẩm / SKU', 'Danh mục', 'Tồn thực tế', 'Giữ chỗ', 'Khả dụng', 'Ngưỡng', 'Cập nhật tồn', ...(history || adjust ? ['Thao tác'] : [])]}>
        {stock.data.data.map(item => <tr key={item.variant_id} role="row">
          <th role="rowheader" scope="row"><StockName item={item} />{!item.is_sellable && <small>Ngừng bán</small>}</th>
          <WarehouseCell label="Danh mục">{item.category_name}</WarehouseCell><StockQuantities item={item} />
          <WarehouseCell label="Ngưỡng">{item.minimum_available == null ? 'Chưa đặt' : qty(item.minimum_available)}</WarehouseCell>
          <WarehouseCell label="Cập nhật tồn">{dateTime(item.stock_updated_at)}</WarehouseCell>
          {(history || adjust) && <WarehouseCell kind="action"><div className="wh-actions">
            {history && <a href={`${inventoryBase}/history?variant_id=${item.variant_id}`}>Lịch sử</a>}
            {adjust && item.quantity_on_hand !== null && <a href={`${inventoryBase}/adjustments?variant_id=${item.variant_id}`}>Điều chỉnh</a>}
          </div></WarehouseCell>}
        </tr>)}
      </WarehouseTable> : <p className="wh-state">Không tìm thấy SKU phù hợp.</p>}
    </WarehouseResults>}
  </>;
}

export const stockSections: InventorySection[] = [{
  path: 'stock', label: 'Mức tồn kho', title: 'Mức tồn kho theo SKU',
  permissions: ['inventory:read'], Content: StockPage,
}];
