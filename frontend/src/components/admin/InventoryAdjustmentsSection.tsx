import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  approveInventoryAdjustment, applyInventoryAdjustment, createInventoryAdjustmentRequest,
  getInventoryAdjustmentRequests, type InventoryAdjustmentRequest,
} from '../../services/inventoryAdjustmentApi';
import { getInventoryAlertSettings, type InventoryAlertSetting } from '../../services/inventoryAlertApi';
import { errorMessage } from '../../services/apiClient';
import { hasPermission } from '../../services/session';
import { dateTime, downloadCsv, number, Notice, useSessionUser } from '../account/ui';
import { Icon } from '../Icon';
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
        <dl className="inv-dl">
          <dt>Sản phẩm</dt><dd><strong>{request.productName}</strong></dd>
          <dt>Người gửi</dt><dd>{request.requester}</dd>
          <dt>Lý do</dt><dd>{request.reason}</dd>
          <dt>Căn cứ</dt><dd>{request.evidenceBasis}</dd>
        </dl>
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

function RequestDetailDialog({
  request,
  canApprove,
  canApply,
  canViewHistory,
  currentUserId,
  busy,
  onClose,
  onAction,
}: {
  request: InventoryAdjustmentRequest;
  canApprove: boolean;
  canApply: boolean;
  canViewHistory: boolean;
  currentUserId?: number;
  busy: boolean;
  onClose: () => void;
  onAction: (action: 'approve' | 'apply') => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialogRef.current;
    if (el && !el.open) el.showModal();
  }, []);
  const steps = [
    { label: 'Gửi yêu cầu điều chỉnh', actor: request.requester, date: request.requestedAt },
    { label: 'Quản lý phê duyệt (4-eyes)', actor: request.approvedBy, date: request.approvedAt },
    { label: 'Áp dụng vào tồn kho', actor: request.appliedBy, date: request.appliedAt },
  ];
  return (
    <dialog ref={dialogRef} className="inv-dialog" aria-labelledby="adj-detail-title"
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
      <div className="inv-dialog-head">
        <h2 id="adj-detail-title">Chi tiết yêu cầu điều chỉnh <span className="inv-sku-code">#{request.id}</span></h2>
        <button type="button" className="inv-link-btn" disabled={busy} onClick={onClose}>Đóng</button>
      </div>
      <div className="inv-dialog-body">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className={`inv-status-pill inv-status-${request.status}`}>{statusLabels[request.status]}</span>
          <span className={`inv-delta ${request.quantityDelta > 0 ? 'inv-delta-pos' : 'inv-delta-neg'}`}>
            Chênh lệch: {request.quantityDelta > 0 ? `+${number(request.quantityDelta)}` : number(request.quantityDelta)}
          </span>
        </div>

        <dl className="inv-dl">
          <dt>SKU / Sản phẩm</dt><dd><span className="inv-sku-code">{request.sku}</span> · <strong>{request.productName}</strong></dd>
          <dt>Tồn lúc YC → Dự kiến</dt><dd><strong>{number(request.stockBeforeRequest)} → {number(request.projectedOnHand)}</strong> (giữ chỗ lúc YC: {number(request.reservedAtRequest)})</dd>
          <dt>Tồn kho hiện tại</dt><dd><strong>{number(request.currentOnHand)}</strong> (đang giữ chỗ: {number(request.currentReserved)})</dd>
          {request.status === 'applied' && request.appliedOnHandBefore != null && request.appliedOnHandAfter != null && (
            <><dt>Kết quả sau áp dụng</dt><dd><strong>{number(request.appliedOnHandBefore)} → {number(request.appliedOnHandAfter)}</strong></dd></>
          )}
          <dt>Lý do điều chỉnh</dt><dd>{request.reason}</dd>
          <dt>Căn cứ đối chiếu</dt><dd>{request.evidenceBasis}</dd>
        </dl>

        <div>
          <strong style={{ display: 'block', marginBottom: 10, fontSize: 13 }}>Tiến trình phê duyệt &amp; áp dụng</strong>
          <ol className="inv-timeline" aria-label="Tiến trình điều chỉnh">
            {steps.map((step, index) => (
              <li key={step.label} data-complete={Boolean(step.date)}>
                <span className="inv-timeline-dot" aria-hidden="true">
                  {step.date ? <Icon name="check" size={14} /> : index + 1}
                </span>
                <div>
                  <strong>{step.label}</strong>
                  <small>{step.date ? `${step.actor ?? '—'} · ${dateTime(step.date)}` : 'Chưa thực hiện'}</small>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <div className="inv-dialog-foot">
        {request.status === 'applied' && canViewHistory && (
          <a className="inv-link-btn" href={`#/admin/lich-su-kho?q=${encodeURIComponent(request.sku)}`} onClick={onClose}>
            Xem lịch sử SKU
          </a>
        )}
        {canApprove && request.status === 'pending' && request.requesterId !== currentUserId && (
          <button type="button" className="inv-link-btn inv-link-btn-primary" disabled={busy}
            onClick={() => onAction('approve')}>Phê duyệt yêu cầu</button>
        )}
        {canApply && request.status === 'approved' && (
          <button type="button" className="inv-link-btn inv-link-btn-ok" disabled={busy}
            onClick={() => onAction('apply')}>Áp dụng vào tồn kho</button>
        )}
        <button type="button" className="inv-link-btn" disabled={busy} onClick={onClose}>Đóng</button>
      </div>
    </dialog>
  );
}

function CreateAdjustmentSheet({
  canLookupStock,
  initialSku,
  initialDelta,
  onClose,
  onCreated,
}: {
  canLookupStock: boolean;
  initialSku: string;
  initialDelta: string;
  onClose: () => void;
  onCreated: (created: InventoryAdjustmentRequest) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [sku, setSku] = useState(initialSku);
  const [inputMode, setInputMode] = useState<'delta' | 'counted'>('delta');
  const [quantityDelta, setQuantityDelta] = useState(initialDelta);
  const [countedOnHand, setCountedOnHand] = useState('');
  const [reason, setReason] = useState('');
  const [evidenceBasis, setEvidenceBasis] = useState('');
  const [skuSuggestions, setSkuSuggestions] = useState<InventoryAlertSetting[]>([]);
  const [skuDropdownOpen, setSkuDropdownOpen] = useState(false);
  const [selectedStock, setSelectedStock] = useState<InventoryAlertSetting | null>(null);
  const [browseOpen, setBrowseOpen] = useState(false);
  const [browseQuery, setBrowseQuery] = useState('');
  const [browsePage, setBrowsePage] = useState(1);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    const el = dialogRef.current;
    if (el && !el.open) el.showModal();
  }, []);

  const browseList = useLoad(
    () => (browseOpen && canLookupStock
      ? getInventoryAlertSettings({ q: browseQuery, page: browsePage, pageSize: 8 })
      : Promise.resolve(null)),
    [browseOpen, canLookupStock, browseQuery, browsePage]
  );

  // Live SKU lookup & stock preview while typing
  useEffect(() => {
    const trimmed = sku.trim();
    if (!canLookupStock || trimmed.length < 2) {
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
  }, [sku, canLookupStock]);

  // Sync delta automatically when in 'counted' mode
  useEffect(() => {
    if (inputMode !== 'counted' || !selectedStock) return;
    if (countedOnHand.trim() !== '' && /^\d+$/.test(countedOnHand.trim())) {
      setQuantityDelta(String(Number(countedOnHand.trim()) - selectedStock.onHand));
    } else {
      setQuantityDelta('');
    }
  }, [inputMode, countedOnHand, selectedStock]);

  const numericDelta = quantityDelta.trim() !== '' && /^-?\d+$/.test(quantityDelta.trim()) ? Number(quantityDelta.trim()) : null;
  const projectedPreview = selectedStock && numericDelta !== null ? selectedStock.onHand + numericDelta : null;
  const previewInvalid = Boolean(
    selectedStock && projectedPreview !== null && (projectedPreview < 0 || projectedPreview < selectedStock.reserved)
  );

  const pickSkuItem = (item: InventoryAlertSetting) => {
    setSku(item.sku);
    setSelectedStock(item);
    setSkuDropdownOpen(false);
    setBrowseOpen(false);
    if (inputMode === 'counted') {
      setCountedOnHand(String(item.onHand));
    }
  };

  const submitRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const created = await createInventoryAdjustmentRequest({
        sku: sku.trim(),
        quantityDelta: quantityDelta === '' ? 0 : Number(quantityDelta),
        reason,
        evidenceBasis,
      });
      onCreated(created);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const isDirty = Boolean(sku || quantityDelta || countedOnHand || reason || evidenceBasis);

  return (
    <dialog ref={dialogRef} className="inv-dialog inv-dialog-sheet" aria-labelledby="adj-create-title"
      onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}>
      <div className="inv-dialog-head">
        <h2 id="adj-create-title">Tạo yêu cầu điều chỉnh tồn kho</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {canLookupStock && (
            <button type="button" className="inv-link-btn" onClick={() => setBrowseOpen(open => !open)}>
              {browseOpen ? 'Ẩn bảng SKU' : 'Duyệt bảng SKU'}
            </button>
          )}
          <button type="button" className="inv-link-btn" disabled={saving} onClick={onClose}>Đóng</button>
        </div>
      </div>

      <form noValidate onSubmit={submitRequest}>
        <div className="inv-dialog-body">
          <p className="adm-note" style={{ margin: 0 }}>
            Yêu cầu mới chỉ ghi nhận đề xuất và chưa làm thay đổi tồn kho thực tế cho tới khi quản lý phê duyệt và áp dụng.
          </p>

          {formError && <Notice kind="error">{formError}</Notice>}

          {browseOpen && canLookupStock && (
            <div className="inv-browse-drawer">
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <input type="search" value={browseQuery} placeholder="Lọc nhanh SKU / tên sản phẩm…"
                  style={{ flex: 1, minWidth: 180, height: 34, padding: '0 10px', border: '1px solid #d1d5db', borderRadius: 8 }}
                  onChange={e => { setBrowseQuery(e.target.value); setBrowsePage(1); }}/>
                <button type="button" className="inv-link-btn" onClick={() => browseList.reload()}>Làm mới</button>
              </div>
              <LoadState loading={browseList.loading} error={browseList.error} reload={browseList.reload}/>
              {browseList.data && !browseList.loading && (
                browseList.data.settings.length ? <>
                  <div className="adm-scroll" style={{ maxHeight: 220 }}><table className="adm-table"><thead><tr>
                    <th>SKU</th><th>Sản phẩm</th><th className="num">Tồn</th><th className="num">Khả dụng</th><th>Chọn</th>
                  </tr></thead><tbody>{browseList.data.settings.map(item => (
                    <tr key={item.sku}>
                      <td><span className="inv-sku-code">{item.sku}</span></td>
                      <td>{item.productName}</td>
                      <td className="num">{item.tracked ? number(item.onHand) : '—'}</td>
                      <td className="num">{item.tracked ? number(item.available) : '—'}</td>
                      <td>
                        <button type="button" className="inv-link-btn inv-link-btn-primary" disabled={!item.tracked}
                          onClick={() => pickSkuItem(item)}>{item.tracked ? 'Chọn' : 'Chưa có tồn'}</button>
                      </td>
                    </tr>
                  ))}</tbody></table></div>
                  {browseList.data.pagination.totalPages > 1 && (
                    <div className="inv-pager" style={{ padding: '8px 0 0', background: 'transparent' }}>
                      <span>Trang {browseList.data.pagination.page}/{browseList.data.pagination.totalPages}</span>
                      <div className="inv-pager-controls">
                        <button type="button" className="inv-page-btn" disabled={browsePage <= 1} onClick={() => setBrowsePage(p => p - 1)}>Trước</button>
                        <button type="button" className="inv-page-btn" disabled={browsePage >= browseList.data.pagination.totalPages} onClick={() => setBrowsePage(p => p + 1)}>Sau</button>
                      </div>
                    </div>
                  )}
                </> : <Empty>Không tìm thấy SKU phù hợp.</Empty>
              )}
            </div>
          )}

          <div className="inv-adjust-form">
            <div className="inv-mode-switch" role="group" aria-label="Chế độ nhập số lượng điều chỉnh">
              <button type="button" aria-pressed={inputMode === 'delta'} onClick={() => setInputMode('delta')}>
                Nhập chênh lệch (+ / −)
              </button>
              <button type="button" aria-pressed={inputMode === 'counted'} onClick={() => {
                setInputMode('counted');
                if (selectedStock && countedOnHand === '') setCountedOnHand(String(selectedStock.onHand));
              }}>
                Nhập số lượng thực tế kiểm kê
              </button>
            </div>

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
                        pickSkuItem(item);
                      }}>
                      <span><strong>{item.sku}</strong><small>{item.productName}</small></span>
                      <span className={`inv-status-pill ${item.tracked ? 'inv-status-ok' : 'inv-status-untracked'}`}>
                        {item.tracked ? `Tồn ${number(item.onHand)}` : 'Chưa có tồn'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </label>

            {inputMode === 'delta' ? (
              <label>
                Số lượng thay đổi (+ nhập / − giảm)
                <input id="adjustment-delta" type="number" step={1} required value={quantityDelta}
                  placeholder="Ví dụ: 10 hoặc -2"
                  onChange={event => setQuantityDelta(event.target.value)}/>
              </label>
            ) : (
              <label>
                Số lượng thực tế kiểm kê {selectedStock ? `(hiện trên sổ: ${number(selectedStock.onHand)})` : '(chọn SKU trước)'}
                <input id="adjustment-delta" type="number" min={selectedStock?.reserved ?? 0} step={1} required
                  value={countedOnHand}
                  placeholder={selectedStock ? `Tối thiểu ${selectedStock.reserved}` : 'Chọn SKU để tự tính chênh lệch'}
                  onChange={event => setCountedOnHand(event.target.value)}/>
              </label>
            )}

            {selectedStock && (
              <div className={`inv-sku-preview${previewInvalid ? ' is-invalid' : ''}`}>
                <strong>{selectedStock.productName}</strong>
                <div className="inv-sku-preview-row">
                  <span>Tồn thực tế: <strong>{number(selectedStock.onHand)}</strong></span>
                  <span>Giữ chỗ: <strong>{number(selectedStock.reserved)}</strong></span>
                  <span>Khả dụng: <strong>{number(selectedStock.available)}</strong></span>
                </div>
                {numericDelta !== null && projectedPreview !== null && (
                  <div>
                    Chênh lệch: <strong>{numericDelta > 0 ? `+${number(numericDelta)}` : number(numericDelta)}</strong> ·
                    Tồn dự kiến: <strong>{number(projectedPreview)}</strong>
                    {previewInvalid && ' — Không hợp lệ (thấp hơn 0 hoặc hàng giữ chỗ)'}
                  </div>
                )}
              </div>
            )}

            <label>
              Lý do điều chỉnh
              <input id="adjustment-reason" value={reason} maxLength={500} required
                placeholder="Mô tả nguyên nhân điều chỉnh…"
                onChange={event => setReason(event.target.value)}/>
            </label>

            <div className="inv-reason-chips">
              <span>Lý do mẫu:</span>
              {QUICK_REASONS.map(item => (
                <button key={item} type="button" className="inv-preset-btn" onClick={() => setReason(item)}>{item}</button>
              ))}
            </div>

            <label>
              Căn cứ đối chiếu
              <input id="adjustment-basis" value={evidenceBasis} maxLength={500} required
                placeholder="Ví dụ: Biên bản kiểm kê số KK-2026-01"
                onChange={event => setEvidenceBasis(event.target.value)}/>
            </label>
          </div>
        </div>

        <div className="inv-dialog-foot">
          {isDirty && (
            <button type="button" className="adm-btn" disabled={saving} style={{ marginRight: 'auto' }} onClick={() => {
              setSku(''); setQuantityDelta(''); setCountedOnHand(''); setReason(''); setEvidenceBasis(''); setSelectedStock(null); setFormError('');
            }}>Xóa form</button>
          )}
          <button type="button" className="adm-btn" disabled={saving} onClick={onClose}>Hủy</button>
          <button className="adm-btn adm-btn-primary" id="adjustment-submit" disabled={saving || previewInvalid}>
            {saving ? 'Đang gửi…' : 'Gửi quản lý phê duyệt'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function InventoryAdjustmentsSection() {
  const user = useSessionUser();
  const canRequest = hasPermission(user, 'inventory:adjust:request');
  const canApprove = hasPermission(user, 'inventory:adjust:approve');
  const canApply = hasPermission(user, 'inventory:adjust:apply');
  const canViewHistory = hasPermission(user, 'inventory:history');
  const canLookupStock = hasPermission(user, 'inventory:alerts:read', 'inventory:alerts:manage');

  const initialSku = readHashParam('sku');
  const initialDelta = readHashParam('delta');
  const [createOpen, setCreateOpen] = useState(() => Boolean(canRequest && initialSku));
  const [draftInit, setDraftInit] = useState({ sku: initialSku, delta: initialDelta });

  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [workingId, setWorkingId] = useState('');
  const [detailRequest, setDetailRequest] = useState<InventoryAdjustmentRequest | null>(null);
  const [pendingAction, setPendingAction] = useState<{ request: InventoryAdjustmentRequest; action: 'approve' | 'apply' } | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const requests = useLoad(
    () => getInventoryAdjustmentRequests({ q: appliedQuery, status, page, pageSize: PAGE_SIZE }),
    [appliedQuery, status, page]
  );

  if (!canRequest && !canApprove && !canApply) return <p className="adm-muted">Bạn không có quyền điều chỉnh tồn kho.</p>;

  const refresh = () => requests.reload();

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
      setDetailRequest(null);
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
        <div className="inv-step-body">
          <div className="inv-step-top">
            <strong>Tạo yêu cầu</strong>
            <span className={`inv-step-perm ${canRequest ? 'granted' : 'denied'}`}>{canRequest ? 'Có quyền' : 'Chỉ xem'}</span>
          </div>
          <small>Khai báo SKU, số lượng &amp; căn cứ. Chưa đổi tồn kho.</small>
        </div>
      </div>
      <div className={`inv-step${canApprove ? ' has-role' : ''}`}>
        <span className="inv-step-num">2</span>
        <div className="inv-step-body">
          <div className="inv-step-top">
            <strong>Phê duyệt (4-eyes)</strong>
            <span className={`inv-step-perm ${canApprove ? 'granted' : 'denied'}`}>{canApprove ? 'Có quyền' : 'Chưa cấp'}</span>
          </div>
          <small>Quản lý kiểm tra độc lập, không tự duyệt phiếu của mình.</small>
        </div>
      </div>
      <div className={`inv-step${canApply ? ' has-role' : ''}`}>
        <span className="inv-step-num">3</span>
        <div className="inv-step-body">
          <div className="inv-step-top">
            <strong>Áp dụng vào kho</strong>
            <span className={`inv-step-perm ${canApply ? 'granted' : 'denied'}`}>{canApply ? 'Có quyền' : 'Chưa cấp'}</span>
          </div>
          <small>Cập nhật tồn thực tế &amp; ghi lịch sử biến động.</small>
        </div>
      </div>
    </div>

    {feedback && <Notice kind={feedback.kind}>{feedback.message}</Notice>}

    {requests.data && (
      <div className="adm-metric-strip">
        <div className="adm-metric-cell">
          <span className="adm-metric-label">
            <span className="adm-metric-dot dot-amber" />
            Chờ quản lý duyệt
          </span>
          <b>{number(pendingCount)}</b>
          <small>Yêu cầu mới cần kiểm tra</small>
        </div>
        <div className="adm-metric-cell">
          <span className="adm-metric-label">
            <span className="adm-metric-dot" />
            Đã duyệt · chờ áp dụng
          </span>
          <b>{number(approvedCount)}</b>
          <small>Sẵn sàng cập nhật tồn kho</small>
        </div>
        <div className="adm-metric-cell">
          <span className="adm-metric-label">
            <span className="adm-metric-dot dot-green" />
            Đã áp dụng hoàn tất
          </span>
          <b>{number(appliedCount)}</b>
          <small>Đã ghi sổ biến động kho</small>
        </div>
        <div className="adm-metric-cell">
          <span className="adm-metric-label">
            <span className="adm-metric-dot dot-slate" />
            Tổng số yêu cầu
          </span>
          <b>{number(totalCount)}</b>
          <small>Toàn bộ phiếu trong phạm vi xem</small>
        </div>
      </div>
    )}

    <section className="adm-panel">
      <div className="adm-index-tabs">
        <div className="adm-tab-list" role="tablist" aria-label="Lọc trạng thái yêu cầu điều chỉnh">
          {([
            ['all', 'Tất cả', totalCount],
            ['pending', 'Chờ duyệt', pendingCount],
            ['approved', 'Đã duyệt', approvedCount],
            ['applied', 'Đã áp dụng', appliedCount],
          ] as const).map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={status === key}
              className={`adm-tab${status === key ? ' is-active' : ''}`}
              onClick={() => { setStatus(key); setPage(1); }}
            >
              {label}
              <span className="adm-tab-count">{number(count)}</span>
            </button>
          ))}
        </div>

        <div className="adm-tab-actions">
          <button type="button" className="adm-btn" id="adjustment-refresh" onClick={refresh}>Làm mới</button>
          <button type="button" className="adm-btn" disabled={!requests.data?.requests.length} onClick={() => requests.data && downloadCsv(
            `dieu-chinh-ton-kho_trang-${requests.data.pagination.page}.csv`,
            ['Mã YC', 'SKU', 'Sản phẩm', 'Thay đổi', 'Tồn lúc YC', 'Tồn dự kiến', 'Lý do', 'Căn cứ', 'Người gửi', 'Trạng thái', 'Người duyệt', 'Người áp dụng', 'Thời điểm YC'],
            requests.data.requests.map(r => [r.id, r.sku, r.productName, r.quantityDelta, r.stockBeforeRequest, r.projectedOnHand, r.reason, r.evidenceBasis, r.requester, statusLabels[r.status], r.approvedBy ?? '', r.appliedBy ?? '', dateTime(r.requestedAt)])
          )}>Tải CSV</button>
          {canRequest && (
            <button type="button" className="adm-btn adm-btn-primary" id="adjustment-open-create" onClick={() => {
              setDraftInit({ sku: '', delta: '' });
              setCreateOpen(true);
            }}>
              <Icon name="plus" size={14} /> Tạo yêu cầu điều chỉnh
            </button>
          )}
        </div>
      </div>

      <div className="inv-subbar">
        <form className="inv-inline-form" noValidate onSubmit={event => {
          event.preventDefault();
          setAppliedQuery(query.trim());
          setPage(1);
        }}>
          <label className="inv-grow">
            Tìm SKU / sản phẩm / lý do
            <input id="adjustment-query" value={query} maxLength={180}
              placeholder="Nhập SKU, tên sản phẩm, lý do hoặc căn cứ…"
              onChange={event => {
                const next = event.target.value;
                setQuery(next);
                if (!next.trim() && appliedQuery) { setAppliedQuery(''); setPage(1); }
              }}/>
          </label>
          <label>
            Trạng thái
            <select id="adjustment-status" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
              <option value="all">Tất cả</option><option value="pending">Chờ duyệt</option>
              <option value="approved">Đã duyệt</option><option value="applied">Đã áp dụng</option>
            </select>
          </label>
          <button className="adm-btn adm-btn-primary" id="adjustment-search">Tra cứu</button>
          {appliedQuery && (
            <button type="button" className="adm-btn" onClick={() => { setQuery(''); setAppliedQuery(''); setPage(1); }}>Xóa lọc</button>
          )}
        </form>
      </div>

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
              <button type="button" className="inv-link-btn" onClick={() => setDetailRequest(request)}>Chi tiết</button>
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

    {createOpen && canRequest && (
      <CreateAdjustmentSheet
        canLookupStock={canLookupStock}
        initialSku={draftInit.sku}
        initialDelta={draftInit.delta}
        onClose={() => setCreateOpen(false)}
        onCreated={created => {
          setCreateOpen(false);
          setFeedback({
            kind: 'success',
            message: `Đã gửi yêu cầu #${created.id} cho SKU ${created.sku}; tồn kho chưa thay đổi và đang chờ quản lý duyệt.`,
          });
          setAppliedQuery('');
          setQuery('');
          setStatus('all');
          setPage(1);
          refresh();
        }}
      />
    )}

    {detailRequest && !pendingAction && (
      <RequestDetailDialog
        request={detailRequest}
        canApprove={canApprove}
        canApply={canApply}
        canViewHistory={canViewHistory}
        currentUserId={user?.id}
        busy={workingId === detailRequest.id}
        onClose={() => setDetailRequest(null)}
        onAction={action => setPendingAction({ request: detailRequest, action })}
      />
    )}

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
