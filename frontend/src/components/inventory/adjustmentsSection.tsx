import { useRef, useState, type FormEvent } from 'react';
import { Icon } from '../Icon';
import { inventoryBase, type InventorySection, type InventorySectionContext } from './InventorySection';
import { LoadState, StockName, StockQuantities, WarehouseCell, WarehouseDialog, WarehouseResults, WarehouseStatus, WarehouseTable } from './InventoryControls';
import { dateTime, errorText, inventoryRequest, listPath, qty, useInventory,
  type InventoryList, type StockItem } from './inventoryApi';

const labels = { pending: 'Chờ duyệt', approved: 'Đã duyệt', applied: 'Đã áp dụng' };
const tones = { pending: 'warning', approved: 'info', applied: 'success' } as const;
type Status = keyof typeof labels;

interface Adjustment {
  id: string;
  variant_id: string;
  sku: string;
  product_name: string;
  variant_name: string;
  expected_on_hand: number;
  reserved_at_request: number;
  counted_on_hand: number;
  reason: string;
  source_reference: string | null;
  status: Status;
  requester_name: string;
  requested_at: string;
  approver_name: string | null;
  approved_at: string | null;
  applier_name: string | null;
  applied_at: string | null;
}

function Adjustments({ permissions, availableSections, search }: InventorySectionContext) {
  const requestAllowed = permissions.includes('inventory:adjust:request');
  const approveAllowed = permissions.includes('inventory:adjust:approve');
  const applyAllowed = permissions.includes('inventory:adjust:apply');
  const variantId = new URLSearchParams(search).get('variant_id') ?? '';
  const [itemDraft, setItemDraft] = useState('');
  const [itemQuery, setItemQuery] = useState('');
  const [itemPage, setItemPage] = useState(1);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [activeView, setActiveView] = useState<'requests' | 'items'>();
  const [selected, setSelected] = useState<StockItem>();
  const [details, setDetails] = useState<Adjustment>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const requestKey = useRef<{ payload: string; key: string } | null>(null);
  const view = requestAllowed ? activeView ?? (variantId ? 'items' : 'requests') : 'requests';
  const items = useInventory<InventoryList<StockItem>>(requestAllowed && view === 'items'
    ? listPath('/adjustment-items', itemPage, { q: itemQuery, variant_id: variantId }) : null);
  const requests = useInventory<InventoryList<Adjustment>>(listPath('/adjustments', page, { status, variant_id: variantId }));

  async function mutate(path: string, body: unknown, success: string) {
    if (busy) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const response = await inventoryRequest<{ data: Adjustment }>(path, { method: 'POST', body });
      setNotice(success);
      setDetails(response.data);
      setSelected(undefined);
      setActiveView('requests');
      requestKey.current = null;
      requests.refresh();
      items.refresh();
    } catch (error) {
      setError(errorText(error));
    } finally { setBusy(false); }
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || selected.quantity_on_hand === null || selected.on_hand_version === null) return;
    const form = new FormData(event.currentTarget);
    const count = form.get('count');
    if (typeof count !== 'string' || !count.trim()) { setError('Nhập số lượng đã đối chiếu.'); return; }
    const payload = {
      variant_id: selected.variant_id, expected_on_hand: selected.quantity_on_hand,
      expected_on_hand_version: selected.on_hand_version, counted_on_hand: Number(count),
      reason: String(form.get('reason') ?? '').trim(), source_reference: String(form.get('reference') ?? '').trim(),
    };
    const serialized = JSON.stringify(payload);
    if (requestKey.current?.payload !== serialized) requestKey.current = { payload: serialized, key: crypto.randomUUID() };
    void mutate('/adjustments', { ...payload, request_key: requestKey.current.key }, 'Đã gửi yêu cầu điều chỉnh.');
  }

  function closeRequest() { setSelected(undefined); setError(''); requestKey.current = null; }
  function closeDetails() { setDetails(undefined); }

  const steps = details && [
    { label: 'Gửi yêu cầu', actor: details.requester_name, date: details.requested_at },
    { label: 'Phê duyệt', actor: details.approver_name, date: details.approved_at },
    { label: 'Áp dụng vào kho', actor: details.applier_name, date: details.applied_at },
  ];

  return <>
    {variantId && <p className="wh-muted"><a href={`${inventoryBase}/adjustments`}>Xem điều chỉnh của tất cả SKU</a></p>}
    {!selected && !details && notice && <p className="wh-ok" role="status">{notice}</p>}
    {!selected && !details && error && <p className="wh-error" role="alert">{error}</p>}
    {selected && <WarehouseDialog title={`Gửi yêu cầu cho ${selected.sku}`} label="Tạo yêu cầu điều chỉnh" icon="filter" busy={busy} close={closeRequest}>
      <div className="wh-form-context"><StockName item={selected} />
        <p>Tồn thực tế <strong>{qty(selected.quantity_on_hand)}</strong> · Giữ chỗ <strong>{qty(selected.quantity_reserved)}</strong></p></div>
      <form key={selected.variant_id} className="wh-form" onSubmit={send}>
        <label>Số lượng thực tế đã đối chiếu<input name="count" type="number" required min={selected.quantity_reserved ?? 0} max={2147483647} step={1} /></label>
        <label>Lý do điều chỉnh<textarea name="reason" required maxLength={1000} rows={3} /></label>
        <label>Mã chứng từ đối chiếu (nếu có)<input name="reference" maxLength={160} /></label>
        {error && <p className="wh-error" role="alert">{error}</p>}
        <div className="wh-actions"><button type="button" disabled={busy} onClick={closeRequest}>Hủy</button>
          <button type="submit" className="wh-primary" disabled={busy}>Gửi duyệt</button></div>
      </form>
    </WarehouseDialog>}
    {details && <WarehouseDialog title={`Yêu cầu #${details.id}`} label="Chi tiết điều chỉnh" icon="filter" busy={busy} close={closeDetails}>
      {notice && <p className="wh-ok" role="status">{notice}</p>}
      {error && <p className="wh-error" role="alert">{error}</p>}
      <WarehouseStatus tone={tones[details.status]}>{labels[details.status]}</WarehouseStatus>
      <dl className="wh-pairs">
        <dt>SKU</dt><dd>{details.sku} · {details.product_name}</dd>
        <dt>Tồn sổ → Đối chiếu</dt><dd>{qty(details.expected_on_hand)} → {qty(details.counted_on_hand)}</dd>
        <dt>Giữ chỗ khi gửi</dt><dd>{qty(details.reserved_at_request)}</dd>
        <dt>Lý do</dt><dd>{details.reason}</dd>
        <dt>Chứng từ tham chiếu</dt><dd>{details.source_reference || '—'}</dd>
      </dl>
      <ol className="wh-timeline" aria-label="Tiến trình điều chỉnh">
        {steps?.map((step, index) => <li key={step.label} data-complete={Boolean(step.date)}>
          <span className="wh-step" aria-hidden="true">{step.date ? <Icon name="check" size={14} /> : index + 1}</span>
          <div><strong>{step.label}</strong><small>{step.date ? `${step.actor} · ${dateTime(step.date)}` : 'Chưa thực hiện'}</small></div>
        </li>)}
      </ol>
      <div className="wh-actions">
        {approveAllowed && details.status === 'pending' && <button className="wh-primary" disabled={busy}
          onClick={() => void mutate(`/adjustments/${details.id}/approve`, undefined, 'Đã duyệt yêu cầu. Tồn kho chưa thay đổi.')}>Xác nhận duyệt</button>}
        {applyAllowed && details.status === 'approved' && <button className="wh-primary" disabled={busy}
          onClick={() => void mutate(`/adjustments/${details.id}/apply`, undefined, 'Đã áp dụng điều chỉnh và ghi lịch sử kho.')}>Áp dụng vào tồn kho</button>}
        {details.status === 'applied' && availableSections.includes('history') &&
          <a href={`${inventoryBase}/history?variant_id=${details.variant_id}`}>Xem lịch sử SKU</a>}
        <button disabled={busy} onClick={closeDetails}>Đóng chi tiết</button>
      </div>
    </WarehouseDialog>}
    {requestAllowed && <div className="wh-view-switch" role="group" aria-label="Điều chỉnh tồn kho">
      <button type="button" aria-pressed={view === 'requests'} onClick={() => setActiveView('requests')}><Icon name="list" size={17} /> Yêu cầu điều chỉnh</button>
      <button type="button" aria-pressed={view === 'items'} onClick={() => setActiveView('items')}><Icon name="plus" size={17} /> Lập yêu cầu mới</button>
    </div>}
    {view === 'items' && <section aria-label="Chọn SKU để lập yêu cầu">
      <form className="wh-toolbar" onSubmit={event => { event.preventDefault(); setItemQuery(itemDraft.trim()); setItemPage(1); }}>
        <label>Sản phẩm hoặc SKU<input type="search" maxLength={200} value={itemDraft} onChange={event => setItemDraft(event.target.value)} /></label>
        <button type="submit" className="wh-primary">Tìm SKU</button>
        <button type="button" onClick={items.refresh}>Làm mới tồn</button>
      </form>
      <LoadState {...items} />
      {items.data && <WarehouseResults title="SKU có số liệu tồn" icon="box" pagination={items.data.pagination} onPage={setItemPage}>
        {items.data.data.length ? <WarehouseTable label="Chọn SKU điều chỉnh"
          headers={['Sản phẩm / SKU', 'Tồn thực tế', 'Giữ chỗ', 'Khả dụng', 'Thao tác']}>
          {items.data.data.map(item => <tr key={item.variant_id} role="row">
            <th role="rowheader" scope="row"><StockName item={item} /></th><StockQuantities item={item} />
            <WarehouseCell kind="action"><button disabled={busy} onClick={() => {
              setSelected(item); setDetails(undefined); setError(''); setNotice(''); requestKey.current = null;
            }}>Chọn SKU</button></WarehouseCell>
          </tr>)}
        </WarehouseTable> : <p className="wh-state">Không có SKU có số liệu tồn phù hợp.</p>}
      </WarehouseResults>}
    </section>}
    {view === 'requests' && <section aria-label="Yêu cầu điều chỉnh">
      <div className="wh-toolbar">
        <label>Trạng thái<select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
          <option value="">Tất cả</option>{Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <button onClick={requests.refresh}>Làm mới yêu cầu</button>
      </div>
      <LoadState {...requests} />
      {requests.data && <WarehouseResults title="Danh sách yêu cầu" icon="list" pagination={requests.data.pagination} onPage={setPage}>
        {requests.data.data.length ? <WarehouseTable label="Danh sách yêu cầu điều chỉnh"
          headers={['Sản phẩm / SKU', 'Tồn sổ → Đối chiếu', 'Trạng thái', 'Người gửi', 'Thời điểm gửi', 'Chi tiết']}>
          {requests.data.data.map(item => <tr key={item.id} role="row">
            <th role="rowheader" scope="row"><StockName item={item} /></th>
            <WarehouseCell kind="number" label="Tồn sổ → Đối chiếu">{qty(item.expected_on_hand)} → {qty(item.counted_on_hand)}</WarehouseCell>
            <WarehouseCell label="Trạng thái"><WarehouseStatus tone={tones[item.status]}>{labels[item.status]}</WarehouseStatus></WarehouseCell>
            <WarehouseCell label="Người gửi">{item.requester_name}</WarehouseCell>
            <WarehouseCell label="Thời điểm gửi">{dateTime(item.requested_at)}</WarehouseCell>
            <WarehouseCell kind="action"><button disabled={busy} aria-label={`Xem yêu cầu ${item.id}`}
              onClick={() => { setDetails(item); setError(''); setNotice(''); }}>Xem</button></WarehouseCell>
          </tr>)}
        </WarehouseTable> : <p className="wh-state">Không có yêu cầu phù hợp.</p>}
      </WarehouseResults>}
    </section>}
  </>;
}

export const adjustmentSections: InventorySection[] = [{
  path: 'adjustments', label: 'Điều chỉnh tồn', title: 'Điều chỉnh số lượng tồn kho',
  permissions: ['inventory:adjust:request', 'inventory:adjust:approve', 'inventory:adjust:apply'], Content: Adjustments,
}];
