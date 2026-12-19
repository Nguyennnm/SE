import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  approveInventoryAdjustment, applyInventoryAdjustment, createInventoryAdjustmentRequest,
  getInventoryAdjustmentRequests, type InventoryAdjustmentRequest,
} from '../../services/inventoryAdjustmentApi';
import { getInventoryAlertSettings, type InventoryAlertSetting } from '../../services/inventoryAlertApi';
import { errorMessage } from '../../services/apiClient';
import { hasPermission } from '../../services/session';
import { dateTime, downloadCsv, number, Notice, useSessionUser } from '../account/ui';
import { Empty, LoadState, useLoad } from './shared';
import './inventory-admin.css';

const PAGE_SIZE = 20;
const statusLabels: Record<InventoryAdjustmentRequest['status'], string> = {
  pending: 'Chờ quản lý duyệt',
  approved: 'Đã duyệt · chờ áp dụng',
  applied: 'Đã áp dụng',
};

const QUICK_REASONS = [
  'Kiểm kê thực tế định kỳ',
  'Nhập bổ sung hàng từ nhà cung cấp',
  'Hàng lỗi kỹ thuật / hư hỏng kho',
  'Xuất trưng bày / bảo hành đổi mới',
];

function readHashParam(key: string): string {
  if (typeof window === 'undefined') return '';
  const query = window.location.hash.split('?')[1] ?? '';
  return new URLSearchParams(query).get(key) ?? '';
}

function ConfirmActionDialog({
  request,
  action,
  busy,
  onClose,
  onConfirm,
}: {
  request: InventoryAdjustmentRequest;
  action: 'approve' | 'apply';
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialogRef.current;
    if (el && !el.open) el.showModal();
  }, []);
  const projectedNow = request.currentOnHand + request.quantityDelta;
  const isApply = action === 'apply';
  return (
    <dialog ref={dialogRef} className="inv-dialog inv-dialog-sm" aria-labelledby="adj-confirm-title"
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
      <div className="inv-dialog-head">
        <h2 id="adj-confirm-title">{isApply ? 'Xác nhận áp dụng điều chỉnh kho' : 'Xác nhận phê duyệt yêu cầu'}</h2>
        <button type="button" className="inv-link-btn" disabled={busy} onClick={onClose}>Đóng</button>
      </div>
      <div className="inv-dialog-body">
        <p style={{ margin: 0, fontSize: 13.5 }}>
          {isApply
            ? <>Thao tác này sẽ cập nhật <strong>trực tiếp số lượng tồn thực tế</strong> của SKU <span className="inv-sku-code">{request.sku}</span> và ghi nhận giao dịch vào lịch sử biến động kho.</>
            : <>Phê duyệt yêu cầu <strong>#{request.id}</strong> cho SKU <span className="inv-sku-code">{request.sku}</span> để chuyển sang bước áp dụng tồn kho.</>}
        </p>
        <div className="inv-detail-cards">
          <div className="inv-detail-card">
            <span>Thay đổi số lượng</span>
            <strong>{request.quantityDelta > 0 ? `+${number(request.quantityDelta)}` : number(request.quantityDelta)}</strong>
          </div>
          <div className="inv-detail-card">
            <span>Tồn hiện tại → Dự kiến</span>
            <strong>{number(request.currentOnHand)} → {number(projectedNow)}</strong>
          </div>
        </div>
        <div className="inv-audit-trail">
          <span><strong>Sản phẩm:</strong> {request.productName}</span>
          <span><strong>Người gửi:</strong> {request.requester}</span>
          <span><strong>Lý do:</strong> {request.reason}</span>
          <span><strong>Căn cứ:</strong> {request.evidenceBasis}</span>
        </div>
      </div>
      <div className="inv-dialog-foot">
        <button type="button" className="inv-link-btn" disabled={busy} onClick={onClose}>Hủy</button>
        <button type="button" className={`inv-link-btn ${isApply ? 'inv-link-btn-ok' : 'inv-link-btn-primary'}`}
          disabled={busy} onClick={onConfirm}>
          {busy ? 'Đang xử lý…' : isApply ? 'Xác nhận áp dụng vào kho' : 'Xác nhận phê duyệt'}
        </button>
      </div>
    </dialog>
  );
}

export function InventoryAdjustmentsSection() {
  const user = useSessionUser();
  const canRequest = hasPermission(user, 'inventory:adjust:request');
  const canApprove = hasPermission(user, 'inventory:adjust:approve');
  const canApply = hasPermission(user, 'inventory:adjust:apply');
  const canLookupStock = hasPermission(user, 'inventory:alerts:read', 'inventory:alerts:manage');

  const [sku, setSku] = useState(() => readHashParam('sku'));
  const [quantityDelta, setQuantityDelta] = useState(() => readHashParam('delta'));
  const [reason, setReason] = useState('');
  const [evidenceBasis, setEvidenceBasis] = useState('');
  const [skuSuggestions, setSkuSuggestions] = useState<InventoryAlertSetting[]>([]);
  const [skuDropdownOpen, setSkuDropdownOpen] = useState(false);
  const [selectedStock, setSelectedStock] = useState<InventoryAlertSetting | null>(null);

  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState(false);
  const [workingId, setWorkingId] = useState('');
  const [pendingAction, setPendingAction] = useState<{ request: InventoryAdjustmentRequest; action: 'approve' | 'apply' } | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const requests = useLoad(
    () => getInventoryAdjustmentRequests({ q: appliedQuery, status, page, pageSize: PAGE_SIZE }),
    [appliedQuery, status, page]
  );

  // Live SKU lookup & stock preview while typing
  useEffect(() => {
    const trimmed = sku.trim();
    if (!canRequest || !canLookupStock || trimmed.length < 2) {
      setSkuSuggestions([]);
      if (!trimmed) setSelectedStock(null);
      return;
    }
    let alive = true;
    const timer = window.setTimeout(() => {
      getInventoryAlertSettings({ q: trimmed, page: 1, pageSize: 8 })
        .then(res => {
          if (!alive) return;
          setSkuSuggestions(res.settings);
          const exact = res.settings.find(item => item.sku.toLowerCase() === trimmed.toLowerCase());
          setSelectedStock(exact ?? null);
        })
        .catch(() => {
          if (alive) setSkuSuggestions([]);
        });
    }, 240);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [sku, canRequest, canLookupStock]);

  if (!canRequest && !canApprove && !canApply) return <p className="adm-muted">Bạn không có quyền điều chỉnh tồn kho.</p>;

  const refresh = () => requests.reload();
  const numericDelta = quantityDelta.trim() !== '' && /^-?\d+$/.test(quantityDelta.trim()) ? Number(quantityDelta.trim()) : null;
  const projectedPreview = selectedStock && numericDelta !== null ? selectedStock.onHand + numericDelta : null;
  const previewInvalid = selectedStock && projectedPreview !== null && (projectedPreview < 0 || projectedPreview < selectedStock.reserved);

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
      setFeedback({ kind: 'success', message: `Đã gửi yêu cầu #${created.id} cho SKU ${created.sku}; tồn kho chưa thay đổi và đang chờ quản lý duyệt.` });
      setSku('');
      setQuantityDelta('');
      setReason('');
      setEvidenceBasis('');
      setSelectedStock(null);
      setSkuSuggestions([]);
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

  const executeAction = async (id: string, action: 'approve' | 'apply') => {
    setWorkingId(id);
    setFeedback(null);
    try {
      if (action === 'approve') {
        const result = await approveInventoryAdjustment(id);
        setFeedback({ kind: 'success', message: `Đã duyệt yêu cầu #${result.id}; cần áp dụng để cập nhật tồn kho.` });
      } else {
        const result = await applyInventoryAdjustment(id);
        setFeedback({
          kind: 'success',
          message: `Đã điều chỉnh SKU ${result.sku}: tồn thực tế ${number(result.onHandBefore)} → ${number(result.onHandAfter)}.`,
        });
      }
      setPendingAction(null);
      refresh();
    } catch (error) {
      setFeedback({ kind: 'error', message: errorMessage(error) });
    } finally {
      setWorkingId('');
    }
  };

  const summary = requests.data?.summary;
  const pendingCount = summary?.pendingCount ?? 0;
  const approvedCount = summary?.approvedCount ?? 0;
  const appliedCount = summary?.appliedCount ?? 0;
  const totalCount = pendingCount + approvedCount + appliedCount;

  return <>
    <div className="inv-workflow-bar" aria-label="Quy trình và phân quyền điều chỉnh tồn kho">
      <div className={`inv-step${canRequest ? ' has-role' : ''}`}>
        <span className="inv-step-num">1</span>
        <div>
          <strong>Tạo yêu cầu điều chỉnh</strong>
          <small>Khai báo SKU, số lượng tăng/giảm, lý do và căn cứ kiểm kê. Chưa làm đổi tồn kho.</small>
          <span className={`inv-step-perm ${canRequest ? 'granted' : 'denied'}`}>
            {canRequest ? 'Tài khoản có quyền tạo' : 'Chỉ xem'}
          </span>
        </div>
      </div>
      <div className={`inv-step${canApprove ? ' has-role' : ''}`}>
        <span className="inv-step-num">2</span>
        <div>
          <strong>Quản lý phê duyệt (4-eyes)</strong>
          <small>Kiểm soát chéo độc lập: người tạo yêu cầu không được tự phê duyệt yêu cầu của mình.</small>
          <span className={`inv-step-perm ${canApprove ? 'granted' : 'denied'}`}>
            {canApprove ? 'Tài khoản có quyền duyệt' : 'Không có quyền duyệt'}
          </span>
        </div>
      </div>
      <div className={`inv-step${canApply ? ' has-role' : ''}`}>
        <span className="inv-step-num">3</span>
        <div>
          <strong>Áp dụng vào tồn kho</strong>
          <small>Cập nhật tồn thực tế trong transaction, đảm bảo không thấp hơn hàng đang giữ chỗ.</small>
          <span className={`inv-step-perm ${canApply ? 'granted' : 'denied'}`}>
            {canApply ? 'Tài khoản có quyền áp dụng' : 'Không có quyền áp dụng'}
          </span>
        </div>
      </div>
    </div>

    {feedback && <Notice kind={feedback.kind}>{feedback.message}</Notice>}

    {requests.data && (
      <div className="inv-kpi-grid">
        <div className="inv-kpi inv-kpi-amber">
          <span>Chờ quản lý duyệt</span>
          <b>{number(pendingCount)}</b>
          <small>Yêu cầu mới cần kiểm tra</small>
        </div>
        <div className="inv-kpi">
          <span>Đã duyệt · chờ áp dụng</span>
          <b>{number(approvedCount)}</b>
          <small>Sẵn sàng cập nhật tồn kho</small>
        </div>
        <div className="inv-kpi inv-kpi-green">
          <span>Đã áp dụng hoàn tất</span>
          <b>{number(appliedCount)}</b>
          <small>Đã ghi sổ biến động kho</small>
        </div>
        <div className="inv-kpi inv-kpi-slate">
          <span>Tổng số yêu cầu</span>
          <b>{number(totalCount)}</b>
          <small>Toàn bộ phiếu trong phạm vi xem</small>
        </div>
      </div>
    )}

    {canRequest && <section className="adm-panel">
      <div className="adm-panel-head">
        <h2>Gửi yêu cầu điều chỉnh tồn kho</h2>
      </div>
      <p className="adm-note">Tìm nhanh theo SKU hoặc tên sản phẩm để xem trước tồn kho hiện tại trước khi gửi phê duyệt.</p>
      <form className="inv-adjust-form" noValidate onSubmit={submitRequest}>
        <label className="inv-sku-picker">
          SKU / tìm sản phẩm
          <input id="adjustment-sku" value={sku} maxLength={180} required autoComplete="off"
            placeholder="Nhập SKU hoặc tên sản phẩm để chọn nhanh…"
            onFocus={() => setSkuDropdownOpen(true)}
            onBlur={() => window.setTimeout(() => setSkuDropdownOpen(false), 160)}
            onChange={event => { setSku(event.target.value); setSkuDropdownOpen(true); }}/>
          {skuDropdownOpen && skuSuggestions.length > 0 && (
            <div className="inv-sku-dropdown" role="listbox" aria-label="Gợi ý SKU">
              {skuSuggestions.map(item => (
                <button key={item.sku} type="button" className="inv-sku-option"
                  onMouseDown={event => {
                    event.preventDefault();
                    setSku(item.sku);
                    setSelectedStock(item);
                    setSkuDropdownOpen(false);
                  }}>
                  <span><strong>{item.sku}</strong><small>{item.productName}</small></span>
                  <span className="inv-status-pill inv-status-ok">Tồn {number(item.onHand)}</span>
                </button>
              ))}
            </div>
          )}
        </label>

        <label>
          Số lượng thay đổi (+ nhập / − giảm)
          <input id="adjustment-delta" type="number" step={1} required value={quantityDelta}
            placeholder="Ví dụ: 10 hoặc -2"
            onChange={event => setQuantityDelta(event.target.value)}/>
        </label>

        {selectedStock && (
          <div className={`inv-sku-preview${previewInvalid ? ' is-invalid' : ''}`}>
            <span><strong>{selectedStock.productName}</strong></span>
            <span>Tồn thực tế: <strong>{number(selectedStock.onHand)}</strong></span>
            <span>Đang giữ chỗ: <strong>{number(selectedStock.reserved)}</strong></span>
            <span>Khả dụng: <strong>{number(selectedStock.available)}</strong></span>
            {projectedPreview !== null && (
              <span>
                Dự kiến sau điều chỉnh: <strong>{number(projectedPreview)}</strong>
                {previewInvalid && ' — Không hợp lệ (thấp hơn 0 hoặc hàng giữ chỗ)'}
              </span>
            )}
          </div>
        )}

        <label>
          Lý do điều chỉnh
          <input id="adjustment-reason" value={reason} maxLength={500} required
            placeholder="Mô tả nguyên nhân điều chỉnh…"
            onChange={event => setReason(event.target.value)}/>
        </label>

        <label>
          Căn cứ đối chiếu
          <input id="adjustment-basis" value={evidenceBasis} maxLength={500} required
            placeholder="Ví dụ: Biên bản kiểm kê số KK-2026-01"
            onChange={event => setEvidenceBasis(event.target.value)}/>
        </label>

        <div className="inv-reason-chips">
          <span>Lý do mẫu:</span>
          {QUICK_REASONS.map(item => (
            <button key={item} type="button" className="inv-preset-btn" onClick={() => setReason(item)}>{item}</button>
          ))}
        </div>

        <div className="inv-adjust-submit-row">
          {(sku || quantityDelta || reason || evidenceBasis) && (
            <button type="button" className="adm-btn" disabled={saving} onClick={() => {
              setSku(''); setQuantityDelta(''); setReason(''); setEvidenceBasis(''); setSelectedStock(null);
            }}>Xóa form</button>
          )}
          <button className="adm-btn adm-btn-primary" id="adjustment-submit" disabled={saving || Boolean(previewInvalid)}>
            {saving ? 'Đang gửi…' : 'Gửi quản lý phê duyệt'}
          </button>
        </div>
      </form>
    </section>}

    <section className="adm-panel">
      <div className="adm-panel-head">
        <h2>Danh sách yêu cầu điều chỉnh tồn kho</h2>
        <div className="inv-panel-actions">
          <button className="adm-btn" id="adjustment-refresh" onClick={refresh}>Làm mới</button>
          <button className="adm-btn" disabled={!requests.data?.requests.length} onClick={() => requests.data && downloadCsv(
            `dieu-chinh-ton-kho_trang-${requests.data.pagination.page}.csv`,
            ['Mã YC', 'SKU', 'Sản phẩm', 'Thay đổi', 'Tồn lúc YC', 'Tồn dự kiến', 'Lý do', 'Căn cứ', 'Người gửi', 'Trạng thái', 'Người duyệt', 'Người áp dụng', 'Thời điểm YC'],
            requests.data.requests.map(r => [r.id, r.sku, r.productName, r.quantityDelta, r.stockBeforeRequest, r.projectedOnHand, r.reason, r.evidenceBasis, r.requester, statusLabels[r.status], r.approvedBy ?? '', r.appliedBy ?? '', dateTime(r.requestedAt)])
          )}>Tải CSV</button>
        </div>
      </div>

      <div className="inv-pill-bar" role="group" aria-label="Lọc trạng thái yêu cầu">
        {([
          ['all', 'Tất cả', totalCount],
          ['pending', 'Chờ duyệt', pendingCount],
          ['approved', 'Đã duyệt', approvedCount],
          ['applied', 'Đã áp dụng', appliedCount],
        ] as const).map(([key, label, count]) => (
          <button key={key} type="button" className={`inv-pill${status === key ? ' is-active' : ''}`}
            onClick={() => { setStatus(key); setPage(1); }}>
            {label} <span className="inv-pill-badge">{number(count)}</span>
          </button>
        ))}
      </div>

      <form className="adm-filters" noValidate onSubmit={event => {
        event.preventDefault();
        setAppliedQuery(query.trim());
        setPage(1);
      }}>
        <label className="adm-grow">Tìm SKU / sản phẩm / lý do<input id="adjustment-query" value={query} maxLength={180}
          placeholder="Nhập SKU, tên sản phẩm, lý do hoặc căn cứ…"
          onChange={event => setQuery(event.target.value)}/></label>
        <label>Trạng thái<select id="adjustment-status" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
          <option value="all">Tất cả</option><option value="pending">Chờ duyệt</option>
          <option value="approved">Đã duyệt</option><option value="applied">Đã áp dụng</option>
        </select></label>
        <button className="adm-btn adm-btn-primary" id="adjustment-search">Tra cứu</button>
      </form>

      <LoadState loading={requests.loading} error={requests.error} reload={requests.reload}/>
      {requests.data && !requests.loading && <>
        {requests.data.requests.length ? <div className="adm-scroll"><table className="adm-table" id="adjustment-requests-table"><thead><tr>
          <th>Mã</th><th>SKU / Sản phẩm</th><th className="num">Thay đổi</th><th>Tồn kho &amp; Dự kiến</th>
          <th>Lý do &amp; Căn cứ</th><th>Lịch sử duyệt</th><th>Trạng thái</th><th>Thao tác</th>
        </tr></thead><tbody>{requests.data.requests.map(request => <tr key={request.id}>
          <td><span className="inv-sku-code">#{request.id}</span></td>
          <td><span className="inv-sku-code">{request.sku}</span><br/><strong>{request.productName}</strong></td>
          <td className="num">
            <span className={`inv-delta ${request.quantityDelta > 0 ? 'inv-delta-pos' : 'inv-delta-neg'}`}>
              {request.quantityDelta > 0 ? '+' : ''}{number(request.quantityDelta)}
            </span>
          </td>
          <td>
            <strong>{number(request.stockBeforeRequest)} → {number(request.projectedOnHand)}</strong> <small className="adm-muted">lúc YC</small><br/>
            <small className="adm-muted">Hiện tại: {number(request.currentOnHand)} · Giữ chỗ: {number(request.currentReserved)}</small>
          </td>
          <td>{request.reason}<br/><small className="adm-muted">Căn cứ: {request.evidenceBasis}</small></td>
          <td>
            <div className="inv-audit-trail">
              <span>Gửi: <strong>{request.requester}</strong> ({dateTime(request.requestedAt)})</span>
              {request.approvedBy && <span>Duyệt: <strong>{request.approvedBy}</strong> ({dateTime(request.approvedAt)})</span>}
              {request.appliedBy && <span>Áp dụng: <strong>{request.appliedBy}</strong> ({dateTime(request.appliedAt)})</span>}
            </div>
          </td>
          <td>
            <span className={`inv-status-pill inv-status-${request.status}`}>{statusLabels[request.status]}</span>
          </td>
          <td>
            <div className="inv-row-actions">
              {canApprove && request.status === 'pending' && request.requesterId !== user?.id && (
                <button type="button" className="inv-link-btn inv-link-btn-primary" disabled={workingId === request.id}
                  onClick={() => setPendingAction({ request, action: 'approve' })}>Phê duyệt</button>
              )}
              {canApprove && request.status === 'pending' && request.requesterId === user?.id && (
                <span className="inv-status-pill inv-status-untracked" title="Nguyên tắc kiểm soát 4-eyes">Không tự duyệt</span>
              )}
              {canApply && request.status === 'approved' && (
                <button type="button" className="inv-link-btn inv-link-btn-ok" disabled={workingId === request.id}
                  onClick={() => setPendingAction({ request, action: 'apply' })}>Áp dụng</button>
              )}
              {request.status === 'applied' && (
                <span className="inv-delta inv-delta-pos">
                  {request.appliedOnHandBefore == null || request.appliedOnHandAfter == null
                    ? 'Hoàn tất' : `${number(request.appliedOnHandBefore)} → ${number(request.appliedOnHandAfter)}`}
                </span>
              )}
            </div>
          </td>
        </tr>)}</tbody></table></div> : <Empty>Không có yêu cầu điều chỉnh phù hợp.</Empty>}
        {requests.data.pagination.totalPages > 1 && <div className="inv-pager">
          <span>Trang <b>{requests.data.pagination.page}</b>/{requests.data.pagination.totalPages} · {number(requests.data.pagination.total)} yêu cầu</span>
          <div className="inv-pager-controls">
            <button type="button" className="inv-page-btn" disabled={page <= 1 || requests.loading} onClick={() => setPage(current => current - 1)}>Trang trước</button>
            <button type="button" className="inv-page-btn" disabled={page >= requests.data.pagination.totalPages || requests.loading} onClick={() => setPage(current => current + 1)}>Trang sau</button>
          </div>
        </div>}
      </>}
    </section>

    {pendingAction && (
      <ConfirmActionDialog
        request={pendingAction.request}
        action={pendingAction.action}
        busy={workingId === pendingAction.request.id}
        onClose={() => setPendingAction(null)}
        onConfirm={() => void executeAction(pendingAction.request.id, pendingAction.action)}
      />
    )}
  </>;
}
