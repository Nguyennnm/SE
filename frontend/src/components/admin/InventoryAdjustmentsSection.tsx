import { useState, type FormEvent } from 'react';
import {
  approveInventoryAdjustment, applyInventoryAdjustment, createInventoryAdjustmentRequest,
  getInventoryAdjustmentRequests, type InventoryAdjustmentRequest,
} from '../../services/inventoryAdjustmentApi';
import { errorMessage } from '../../services/apiClient';
import { hasPermission } from '../../services/session';
import { dateTime, number, Notice, useSessionUser } from '../account/ui';
import { Empty, LoadState, useLoad } from './shared';

const PAGE_SIZE = 20;
const statusLabels: Record<InventoryAdjustmentRequest['status'], string> = {
  pending: 'Chờ quản lý duyệt',
  approved: 'Đã duyệt · chờ áp dụng',
  applied: 'Đã áp dụng',
};

export function InventoryAdjustmentsSection() {
  const user = useSessionUser();
  const canRequest = hasPermission(user, 'inventory:adjust:request');
  const canApprove = hasPermission(user, 'inventory:adjust:approve');
  const canApply = hasPermission(user, 'inventory:adjust:apply');
  const [sku, setSku] = useState('');
  const [quantityDelta, setQuantityDelta] = useState('');
  const [reason, setReason] = useState('');
  const [evidenceBasis, setEvidenceBasis] = useState('');
  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState(false);
  const [workingId, setWorkingId] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const requests = useLoad(
    () => getInventoryAdjustmentRequests({ q: appliedQuery, status, page, pageSize: PAGE_SIZE }),
    [appliedQuery, status, page]
  );

  if (!canRequest && !canApprove && !canApply) return <p className="adm-muted">Bạn không có quyền điều chỉnh tồn kho.</p>;

  const refresh = () => requests.reload();
  const submitRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const created = await createInventoryAdjustmentRequest({
        sku: sku.trim(),
        quantityDelta: quantityDelta === '' ? 0 : Number(quantityDelta),
        reason,
        evidenceBasis,
      });
      setFeedback({ kind: 'success', message: `Đã gửi yêu cầu ${created.id} cho ${created.sku}; tồn kho chưa thay đổi và đang chờ quản lý duyệt.` });
      setSku('');
      setQuantityDelta('');
      setReason('');
      setEvidenceBasis('');
      setAppliedQuery('');
      setQuery('');
      setStatus('all');
      setPage(1);
      refresh();
    } catch (error) {
      setFeedback({ kind: 'error', message: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  };
  const runAction = async (id: string, action: 'approve' | 'apply') => {
    setWorkingId(id);
    setFeedback(null);
    try {
      if (action === 'approve') {
        const result = await approveInventoryAdjustment(id);
        setFeedback({ kind: 'success', message: `Đã duyệt yêu cầu ${result.id}; cần áp dụng để cập nhật tồn kho.` });
      } else {
        const result = await applyInventoryAdjustment(id);
        setFeedback({
          kind: 'success',
          message: `Đã điều chỉnh ${result.sku}: tồn ${number(result.onHandBefore)} → ${number(result.onHandAfter)}.`,
        });
      }
      refresh();
    } catch (error) {
      setFeedback({ kind: 'error', message: errorMessage(error) });
    } finally {
      setWorkingId('');
    }
  };

  return <>
    {feedback && <Notice kind={feedback.kind}>{feedback.message}</Notice>}
    {canRequest && <section className="adm-panel">
      <h2>Gửi yêu cầu điều chỉnh</h2>
      <p className="adm-note">Mọi điều chỉnh cần quản lý phê duyệt trước khi áp dụng. Gửi yêu cầu không làm thay đổi tồn kho.</p>
      <form className="adm-filters" noValidate onSubmit={submitRequest}>
        <label>SKU<input id="adjustment-sku" value={sku} maxLength={180} required onChange={event => setSku(event.target.value)}/></label>
        <label>Số lượng thay đổi (+ nhập / − giảm)<input id="adjustment-delta" type="number" step={1} required value={quantityDelta}
          onChange={event => setQuantityDelta(event.target.value)}/></label>
        <label>Lý do điều chỉnh<input id="adjustment-reason" value={reason} maxLength={500} required onChange={event => setReason(event.target.value)}/></label>
        <label>Căn cứ đối chiếu<input id="adjustment-basis" value={evidenceBasis} maxLength={500} required
          placeholder="Ví dụ: biên bản kiểm kê số…" onChange={event => setEvidenceBasis(event.target.value)}/></label>
        <button className="adm-btn adm-btn-primary" id="adjustment-submit" disabled={saving}>
          {saving ? 'Đang gửi…' : 'Gửi quản lý phê duyệt'}
        </button>
      </form>
    </section>}

    <section className="adm-panel">
      <div className="adm-panel-head"><h2>Yêu cầu điều chỉnh tồn kho</h2>
        <button className="adm-btn" id="adjustment-refresh" onClick={refresh}>Làm mới</button></div>
      <form className="adm-filters" noValidate onSubmit={event => {
        event.preventDefault();
        setAppliedQuery(query.trim());
        setPage(1);
      }}>
        <label>Tìm SKU / lý do<input id="adjustment-query" value={query} maxLength={180} onChange={event => setQuery(event.target.value)}/></label>
        <label>Trạng thái<select id="adjustment-status" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
          <option value="all">Tất cả</option><option value="pending">Chờ duyệt</option>
          <option value="approved">Đã duyệt</option><option value="applied">Đã áp dụng</option>
        </select></label>
        <button className="adm-btn adm-btn-primary" id="adjustment-search">Tra cứu</button>
      </form>
      <LoadState loading={requests.loading} error={requests.error} reload={requests.reload}/>
      {requests.data && !requests.loading && <>
        {requests.data.requests.length ? <div className="adm-scroll"><table className="adm-table" id="adjustment-requests-table"><thead><tr>
          <th>Mã</th><th>SKU / Sản phẩm</th><th>Thay đổi</th><th>Tồn lúc yêu cầu</th><th>Lý do / căn cứ</th>
          <th>Người gửi</th><th>Trạng thái</th><th>Thời điểm</th><th>Thao tác</th>
        </tr></thead><tbody>{requests.data.requests.map(request => <tr key={request.id}>
          <td>{request.id}</td><td>{request.sku}<br/>{request.productName}</td>
          <td className="num">{request.quantityDelta > 0 ? '+' : ''}{request.quantityDelta}</td>
          <td>{number(request.stockBeforeRequest)} → {number(request.projectedOnHand)} lúc yêu cầu<br/>
            <small>Hiện tại: {number(request.currentOnHand)} · Giữ chỗ: {number(request.currentReserved)}</small></td>
          <td>{request.reason}<br/><small>Căn cứ: {request.evidenceBasis}</small></td>
          <td>{request.requester}</td><td>{statusLabels[request.status]}</td><td>{dateTime(request.requestedAt)}</td>
          <td>
            {canApprove && request.status === 'pending' && request.requesterId !== user?.id && <button className="adm-btn"
              disabled={workingId === request.id} onClick={() => runAction(request.id, 'approve')}>Phê duyệt</button>}
            {canApprove && request.status === 'pending' && request.requesterId === user?.id && <span className="adm-muted">Không tự duyệt</span>}
            {canApply && request.status === 'approved' && <button className="adm-btn" disabled={workingId === request.id}
              onClick={() => runAction(request.id, 'apply')}>Áp dụng</button>}
            {request.status === 'applied' && <span>{request.appliedOnHandBefore == null || request.appliedOnHandAfter == null
              ? '—' : `${number(request.appliedOnHandBefore)} → ${number(request.appliedOnHandAfter)}`}</span>}
          </td>
        </tr>)}</tbody></table></div> : <Empty>Không có yêu cầu điều chỉnh phù hợp.</Empty>}
        {requests.data.pagination.totalPages > 1 && <div className="adm-panel-head">
          <button className="adm-btn" disabled={page <= 1 || requests.loading} onClick={() => setPage(current => current - 1)}>Trang trước</button>
          <span>Trang {requests.data.pagination.page}/{requests.data.pagination.totalPages}</span>
          <button className="adm-btn" disabled={page >= requests.data.pagination.totalPages || requests.loading} onClick={() => setPage(current => current + 1)}>Trang sau</button>
        </div>}
      </>}
    </section>
  </>;
}
