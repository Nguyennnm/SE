import { useEffect, useRef, useState } from 'react';
import {
  getInventoryAlertSettings, getInventoryAlerts, processInventoryAlert, saveInventoryAlertSetting,
  type InventoryAlert,
} from '../../services/inventoryAlertApi';
import { errorMessage } from '../../services/apiClient';
import { hasPermission } from '../../services/session';
import { dateTime, downloadCsv, number, Notice, useSessionUser } from '../account/ui';
import { Empty, LoadState, useLoad } from './shared';
import './inventory-admin.css';

const PAGE_SIZE = 20;
const PRESET_THRESHOLDS = [5, 10, 20];

function readHashParam(key: string): string {
  if (typeof window === 'undefined') return '';
  const query = window.location.hash.split('?')[1] ?? '';
  return new URLSearchParams(query).get(key) ?? '';
}

function ThresholdDialog({
  alert,
  busy,
  onClose,
  onSave,
}: {
  alert: InventoryAlert;
  busy: boolean;
  onClose: () => void;
  onSave: (value: number) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState(String(alert.threshold));
  const [localError, setLocalError] = useState('');
  useEffect(() => {
    const el = dialogRef.current;
    if (el && !el.open) el.showModal();
  }, []);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const raw = value.trim();
    if (!/^\d+$/.test(raw) || Number(raw) > 10000) {
      setLocalError('Ngưỡng cảnh báo phải là số nguyên từ 0 đến 10000.');
      return;
    }
    setLocalError('');
    onSave(Number(raw));
  };

  return (
    <dialog ref={dialogRef} className="inv-dialog inv-dialog-sm" aria-labelledby="alert-threshold-dialog-title"
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
      <div className="inv-dialog-head">
        <h2 id="alert-threshold-dialog-title">Cấu hình ngưỡng cho <span className="inv-sku-code">{alert.sku}</span></h2>
        <button type="button" className="inv-link-btn" disabled={busy} onClick={onClose}>Đóng</button>
      </div>
      <form onSubmit={submit}>
        <div className="inv-dialog-body">
          <dl className="inv-dl">
            <dt>Sản phẩm</dt><dd><strong>{alert.productName}</strong></dd>
            <dt>Tồn khả dụng</dt><dd><strong>{alert.tracked ? number(alert.available) : 'Chưa đủ dữ liệu'}</strong></dd>
            <dt>Ngưỡng hiện tại</dt><dd><strong>{number(alert.threshold)}</strong></dd>
          </dl>
          <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 680 }}>
            Số lượng khả dụng tối thiểu mới
            <div className="inv-threshold-cell">
              <input type="number" min={0} max={10000} step={1} required className="inv-threshold-input is-dirty"
                value={value} onChange={e => setValue(e.target.value)} disabled={busy}/>
              {PRESET_THRESHOLDS.map(preset => (
                <button key={preset} type="button" className="inv-preset-btn" disabled={busy}
                  onClick={() => setValue(String(preset))}>{preset}</button>
              ))}
            </div>
          </label>
          {localError && <Notice kind="error">{localError}</Notice>}
        </div>
        <div className="inv-dialog-foot">
          <button type="button" className="inv-link-btn" disabled={busy} onClick={onClose}>Hủy</button>
          <button type="submit" className="inv-link-btn inv-link-btn-primary" disabled={busy}>
            {busy ? 'Đang lưu…' : 'Lưu ngưỡng'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function InventoryAlertsSection() {
  const user = useSessionUser();
  const canRead = hasPermission(user, 'inventory:alerts:read', 'inventory:alerts:manage');
  const canManage = hasPermission(user, 'inventory:alerts:manage');
  const canAdjust = hasPermission(user, 'inventory:adjust:request');
  const initialQuery = readHashParam('q');
  const initialTab = readHashParam('tab') === 'settings' ? 'settings' : 'alerts';
  const [activeTab, setActiveTab] = useState<'alerts' | 'settings'>(initialTab);
  const [query, setQuery] = useState(initialQuery);
  const [appliedQuery, setAppliedQuery] = useState(initialQuery);
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'processed'>('all');
  const [settingsFilter, setSettingsFilter] = useState<'all' | 'low' | 'safe' | 'custom' | 'untracked'>('all');
  const [editingAlert, setEditingAlert] = useState<InventoryAlert | null>(null);
  const [alertPage, setAlertPage] = useState(1);
  const [settingsPage, setSettingsPage] = useState(1);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingSku, setSavingSku] = useState('');
  const [processingId, setProcessingId] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const alerts = useLoad(
    () => getInventoryAlerts({ q: appliedQuery, status: statusFilter === 'all' ? undefined : statusFilter, page: alertPage, pageSize: PAGE_SIZE }),
    [appliedQuery, statusFilter, alertPage]
  );
  const settings = useLoad(
    () => getInventoryAlertSettings({ q: appliedQuery, page: settingsPage, pageSize: PAGE_SIZE }),
    [appliedQuery, settingsPage]
  );

  if (!canRead) return <p className="adm-muted">Bạn không có quyền xem cảnh báo tồn kho.</p>;

  const refresh = () => { alerts.reload(); settings.reload(); };
  const saveThreshold = async (sku: string, currentValue: number) => {
    const raw = (drafts[sku] ?? String(currentValue)).trim();
    if (!/^\d+$/.test(raw) || Number(raw) > 10000) {
      setFeedback({ kind: 'error', message: 'Ngưỡng cảnh báo phải là số nguyên từ 0 đến 10000.' });
      return;
    }
    setSavingSku(sku);
    setFeedback(null);
    try {
      const saved = await saveInventoryAlertSetting(sku, Number(raw));
      setDrafts(current => { const next = { ...current }; delete next[sku]; return next; });
      setFeedback({ kind: 'success', message: `Đã lưu ngưỡng tối thiểu ${saved.minimumAvailable} cho SKU ${saved.sku}.` });
      refresh();
    } catch (error) {
      setFeedback({ kind: 'error', message: errorMessage(error) });
    } finally {
      setSavingSku('');
    }
  };
  const processAlert = async (id: string, sku: string) => {
    setProcessingId(id);
    setFeedback(null);
    try {
      await processInventoryAlert(id);
      setFeedback({ kind: 'success', message: `Cảnh báo ${sku} đã được đánh dấu đã xử lý.` });
      alerts.reload();
    } catch (error) {
      setFeedback({ kind: 'error', message: errorMessage(error) });
    } finally {
      setProcessingId('');
    }
  };

  const summary = alerts.data?.summary;
  const openCount = summary?.openCount ?? (alerts.data?.alerts.filter(a => a.status === 'open').length ?? 0);
  const processedCount = summary?.processedCount ?? (alerts.data?.alerts.filter(a => a.status === 'processed').length ?? 0);
  const outOfStockCount = summary?.outOfStockCount ?? (alerts.data?.alerts.filter(a => a.status === 'open' && a.tracked && a.available === 0).length ?? 0);
  const totalAlertsCount = openCount + processedCount;

  const visibleSettings = (settings.data?.settings ?? []).filter(setting => {
    if (settingsFilter === 'low') return setting.tracked && setting.available < setting.minimumAvailable;
    if (settingsFilter === 'safe') return setting.tracked && setting.available >= setting.minimumAvailable;
    if (settingsFilter === 'custom') return setting.isCustom;
    if (settingsFilter === 'untracked') return !setting.tracked;
    return true;
  });

  return <>
    {feedback && <Notice kind={feedback.kind}>{feedback.message}</Notice>}

    {alerts.data && (
      <div className="adm-metric-strip">
        <div className="adm-metric-cell">
          <span className="adm-metric-label">
            <span className={`adm-metric-dot ${openCount > 0 ? 'dot-amber' : 'dot-green'}`} />
            Cảnh báo cần xử lý
          </span>
          <b>{number(openCount)}</b>
          <small>{openCount > 0 ? 'Tồn khả dụng dưới ngưỡng tối thiểu' : 'Không có cảnh báo đang mở'}</small>
        </div>
        <div className="adm-metric-cell">
          <span className="adm-metric-label">
            <span className={`adm-metric-dot ${outOfStockCount > 0 ? 'dot-red' : 'dot-green'}`} />
            Hết hàng hoàn toàn (0 sp)
          </span>
          <b>{number(outOfStockCount)}</b>
          <small>Cần ưu tiên nhập bổ sung ngay</small>
        </div>
        <div className="adm-metric-cell">
          <span className="adm-metric-label">
            <span className="adm-metric-dot dot-green" />
            Đã đánh dấu xử lý
          </span>
          <b>{number(processedCount)}</b>
          <small>Đang chờ hàng về bổ sung</small>
        </div>
        <div className="adm-metric-cell">
          <span className="adm-metric-label">
            <span className="adm-metric-dot dot-slate" />
            Chưa có dữ liệu tồn
          </span>
          <b>{number(alerts.data.untrackedCount)}</b>
          <small>Chưa phát sinh cảnh báo tự động</small>
        </div>
      </div>
    )}

    <section className="adm-panel">
      <div className="adm-index-tabs">
        <div className="adm-tab-list" role="tablist" aria-label="Chế độ xem cảnh báo tồn kho">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'alerts'}
            className={`adm-tab${activeTab === 'alerts' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('alerts')}
          >
            Cảnh báo cần bổ sung
            <span className="adm-tab-count">{number(totalAlertsCount)}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'settings'}
            className={`adm-tab${activeTab === 'settings' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            Ngưỡng tồn tối thiểu theo SKU
            <span className="adm-tab-count">{number(settings.data?.pagination.total ?? 0)}</span>
          </button>
        </div>

        <div className="adm-tab-actions">
          <button type="button" className="adm-btn" id="inventory-alert-refresh" onClick={refresh}>Làm mới</button>
          {activeTab === 'alerts' && (
            <button type="button" className="adm-btn" disabled={!alerts.data?.alerts.length} onClick={() => alerts.data && downloadCsv(
              `canh-bao-ton-kho_trang-${alerts.data.pagination.page}.csv`,
              ['SKU', 'Sản phẩm', 'Khả dụng', 'Ngưỡng', 'Thiếu tối thiểu', 'Phát hiện lúc', 'Trạng thái', 'Người xử lý'],
              alerts.data.alerts.map(a => [a.sku, a.productName, a.tracked ? a.available : 'Chưa đủ dữ liệu', a.threshold, a.tracked ? Math.max(0, a.threshold - a.available) : '', dateTime(a.detectedAt), a.status === 'processed' ? 'Đã xử lý' : 'Cần xử lý', a.processedBy ?? ''])
            )}>Tải CSV</button>
          )}
        </div>
      </div>

      <div className="inv-subbar">
        <form className="inv-inline-form" noValidate onSubmit={event => {
          event.preventDefault();
          setAppliedQuery(query.trim());
          setAlertPage(1);
          setSettingsPage(1);
        }}>
          <label className="inv-grow">
            Tìm SKU / sản phẩm
            <input id="inventory-alert-query" value={query} maxLength={180}
              onChange={event => {
                const next = event.target.value;
                setQuery(next);
                if (!next.trim() && appliedQuery) { setAppliedQuery(''); setAlertPage(1); setSettingsPage(1); }
              }} placeholder="Nhập SKU hoặc tên sản phẩm…"/>
          </label>
          <button className="adm-btn adm-btn-primary" id="inventory-alert-search">Tra cứu</button>
          {appliedQuery && (
            <button type="button" className="adm-btn" onClick={() => { setQuery(''); setAppliedQuery(''); setAlertPage(1); setSettingsPage(1); }}>Xóa lọc</button>
          )}
        </form>

        {activeTab === 'alerts' ? (
          <div className="inv-pill-bar" role="group" aria-label="Lọc trạng thái cảnh báo">
            {([
              ['all', 'Tất cả', totalAlertsCount],
              ['open', 'Cần xử lý', openCount],
              ['processed', 'Đã xử lý', processedCount],
            ] as const).map(([key, label, count]) => (
              <button key={key} type="button" className={`inv-pill${statusFilter === key ? ' is-active' : ''}`}
                onClick={() => { setStatusFilter(key); setAlertPage(1); }}>
                {label} <span className="inv-pill-badge">{number(count)}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="inv-pill-bar" role="group" aria-label="Lọc nhanh danh sách cấu hình ngưỡng">
            {([
              ['all', 'Tất cả trang này'],
              ['low', 'Dưới ngưỡng'],
              ['safe', 'An toàn'],
              ['custom', 'Đã đặt ngưỡng riêng'],
              ['untracked', 'Chưa theo dõi'],
            ] as const).map(([key, label]) => (
              <button key={key} type="button" className={`inv-pill${settingsFilter === key ? ' is-active' : ''}`}
                onClick={() => setSettingsFilter(key)}>{label}</button>
            ))}
          </div>
        )}
      </div>

      {activeTab === 'alerts' ? (
        <>
          <LoadState loading={alerts.loading} error={alerts.error} reload={alerts.reload}/>
          {alerts.data && !alerts.loading && <>
            {alerts.data.untrackedCount > 0 && (
              <div style={{ padding: '12px 18px 0' }}>
                <Notice kind="warning">
                  Chưa đủ dữ liệu tồn kho cho {alerts.data.untrackedCount} sản phẩm/biến thể; hệ thống không kết luận các mặt hàng này đang an toàn hay sắp hết.
                </Notice>
              </div>
            )}
            {alerts.data.alerts.length ? <>
              <div className="adm-scroll"><table className="adm-table" id="inventory-alert-table"><thead><tr>
                <th>SKU</th><th>Sản phẩm</th><th>Khả dụng / Ngưỡng</th><th>Mức thiếu</th>
                <th>Phát hiện lúc</th><th>Cập nhật tồn</th><th>Trạng thái</th>
                {(canManage || canAdjust) && <th>Thao tác</th>}
              </tr></thead><tbody>{alerts.data.alerts.map(alert => {
                const isOut = alert.tracked && alert.available <= 0;
                const shortfall = alert.tracked ? Math.max(0, alert.threshold - alert.available) : 0;
                const suggestedRestock = Math.max(1, alert.threshold * 2 - alert.available);
                const pct = !alert.tracked || alert.threshold <= 0 ? 0 : Math.min(100, Math.round((alert.available / alert.threshold) * 100));
                return <tr key={alert.id} className={isOut ? 'lv-out' : alert.status === 'open' ? 'lv-low' : undefined}>
                  <td><span className="inv-sku-code">{alert.sku}</span></td>
                  <td><strong>{alert.productName}</strong>{alert.processedBy && <><br/><small className="adm-muted">Xử lý bởi: {alert.processedBy}</small></>}</td>
                  <td>
                    <div className={`inv-health ${!alert.tracked ? 'inv-health-untracked' : isOut ? 'inv-health-out' : 'inv-health-low'}`}>
                      <div className="inv-health-top">
                        <b>{alert.tracked ? number(alert.available) : 'Chưa đủ dữ liệu'}</b>
                        <small className="adm-muted">/ ngưỡng {number(alert.threshold)}</small>
                      </div>
                      <span className="inv-health-bar"><i style={{ width: `${pct}%` }}/></span>
                    </div>
                  </td>
                  <td>
                    {alert.tracked && shortfall > 0
                      ? <span className="inv-delta inv-delta-neg">Thiếu {number(shortfall)}</span>
                      : <span className="adm-muted">—</span>}
                  </td>
                  <td>{dateTime(alert.detectedAt)}</td>
                  <td>{dateTime(alert.inventoryUpdatedAtAtDetection)}</td>
                  <td>
                    {!alert.tracked
                      ? <span className="inv-status-pill inv-status-untracked">Chưa đủ dữ liệu</span>
                      : alert.status === 'processed'
                        ? <>
                          <span className="inv-status-pill inv-status-processed">Đã xử lý</span>
                          {alert.processedAt && <><br/><small className="adm-muted">{dateTime(alert.processedAt)}</small></>}
                        </>
                        : isOut
                          ? <span className="inv-status-pill inv-status-critical">Hết hàng · Cần xử lý</span>
                          : <span className="inv-status-pill inv-status-open">Sắp hết · Cần xử lý</span>}
                  </td>
                  {(canManage || canAdjust) && <td>
                    <div className="inv-row-actions">
                      {canManage && (
                        <button type="button" className="inv-link-btn" disabled={savingSku === alert.sku}
                          onClick={() => setEditingAlert(alert)}>Đặt ngưỡng</button>
                      )}
                      {canAdjust && alert.tracked && alert.status === 'open' && (
                        <a className="inv-link-btn inv-link-btn-primary"
                          href={`#/admin/dieu-chinh-ton?sku=${encodeURIComponent(alert.sku)}&delta=${suggestedRestock}`}>
                          Nhập +{suggestedRestock}
                        </a>
                      )}
                      {canManage && alert.tracked && alert.status === 'open' && (
                        <button type="button" className="inv-link-btn inv-link-btn-ok" disabled={processingId === alert.id}
                          onClick={() => processAlert(alert.id, alert.sku)}>
                          {processingId === alert.id ? 'Đang lưu…' : 'Đã xử lý'}
                        </button>
                      )}
                    </div>
                  </td>}
                </tr>;
              })}</tbody></table></div>
              {alerts.data.pagination.totalPages > 1 && <div className="inv-pager">
                <span>Trang <b>{alerts.data.pagination.page}</b>/{alerts.data.pagination.totalPages} · {number(alerts.data.pagination.total)} cảnh báo</span>
                <div className="inv-pager-controls">
                  <button type="button" className="inv-page-btn" disabled={alertPage <= 1 || alerts.loading}
                    onClick={() => setAlertPage(page => page - 1)}>Trang trước</button>
                  <button type="button" className="inv-page-btn" disabled={alertPage >= alerts.data.pagination.totalPages || alerts.loading}
                    onClick={() => setAlertPage(page => page + 1)}>Trang sau</button>
                </div>
              </div>}
            </> : <Empty>Hiện không có cảnh báo cần bổ sung hàng.</Empty>}
            <p className="adm-note">Đối chiếu lúc {dateTime(alerts.data.snapshotAt)}; cảnh báo phát sinh tự động khi tồn khả dụng thấp hơn ngưỡng đã lưu.</p>
          </>}
        </>
      ) : (
        <>
          <LoadState loading={settings.loading} error={settings.error} reload={settings.reload}/>
          {settings.data && !settings.loading && <>
            {visibleSettings.length ? <>
              <div className="adm-scroll"><table className="adm-table" id="inventory-alert-settings-table"><thead><tr>
                <th>SKU</th><th>Sản phẩm</th><th className="num">Tồn khả dụng</th><th>Trạng thái tồn</th><th>Ngưỡng tối thiểu</th><th>Cập nhật lúc</th>{canManage && <th>Thao tác</th>}
              </tr></thead><tbody>{visibleSettings.map(setting => {
                const draftVal = drafts[setting.sku];
                const currentInput = draftVal ?? String(setting.minimumAvailable);
                const isDirty = draftVal !== undefined && draftVal !== String(setting.minimumAvailable);
                const numericThreshold = /^\d+$/.test(currentInput) ? Number(currentInput) : setting.minimumAvailable;
                const willTrigger = setting.tracked && setting.available < numericThreshold;
                return <tr key={setting.sku} className={willTrigger ? 'lv-low' : undefined}>
                  <td><span className="inv-sku-code">{setting.sku}</span></td>
                  <td><strong>{setting.productName}</strong>{!setting.tracked && <> <span className="adm-tag">Chưa đủ dữ liệu tồn</span></>}</td>
                  <td className="num"><b>{setting.tracked ? number(setting.available) : '—'}</b></td>
                  <td>
                    {!setting.tracked
                      ? <span className="inv-status-pill inv-status-untracked">Chưa theo dõi</span>
                      : setting.available === 0
                        ? <span className="inv-status-pill inv-status-critical">Hết hàng</span>
                        : willTrigger
                          ? <span className="inv-status-pill inv-status-open">Dưới ngưỡng</span>
                          : <span className="inv-status-pill inv-status-ok">An toàn</span>}
                  </td>
                  <td>{canManage ? (
                    <div className="inv-threshold-cell">
                      <input aria-label={`Ngưỡng cảnh báo ${setting.sku}`} type="number" min={0} max={10000} step={1}
                        className={`inv-threshold-input${isDirty ? ' is-dirty' : ''}`}
                        disabled={savingSku === setting.sku}
                        value={currentInput}
                        onChange={event => setDrafts(current => ({ ...current, [setting.sku]: event.target.value }))}
                        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void saveThreshold(setting.sku, setting.minimumAvailable); } }}
                      />
                      {PRESET_THRESHOLDS.map(preset => (
                        <button key={preset} type="button" className="inv-preset-btn" title={`Đặt ngưỡng ${preset}`}
                          disabled={savingSku === setting.sku}
                          onClick={() => setDrafts(current => ({ ...current, [setting.sku]: String(preset) }))}>
                          {preset}
                        </button>
                      ))}
                      {!setting.isCustom && <span className="adm-tag">Mặc định</span>}
                    </div>
                  ) : <>{setting.minimumAvailable}{!setting.isCustom && <span className="adm-tag">Mặc định</span>}</>}</td>
                  <td>{dateTime(setting.updatedAt)}</td>
                  {canManage && <td>
                    <div className="inv-row-actions">
                      <button type="button" className={`inv-link-btn${isDirty ? ' inv-link-btn-primary' : ''}`}
                        disabled={savingSku === setting.sku || (!isDirty && setting.isCustom)}
                        onClick={() => saveThreshold(setting.sku, setting.minimumAvailable)}>
                        {savingSku === setting.sku ? 'Đang lưu…' : 'Lưu ngưỡng'}
                      </button>
                      {isDirty && (
                        <button type="button" className="inv-link-btn" onClick={() => setDrafts(current => {
                          const next = { ...current }; delete next[setting.sku]; return next;
                        })}>Hủy</button>
                      )}
                    </div>
                  </td>}
                </tr>;
              })}</tbody></table></div>
              {settings.data.pagination.totalPages > 1 && <div className="inv-pager">
                <span>Trang <b>{settings.data.pagination.page}</b>/{settings.data.pagination.totalPages} · {number(settings.data.pagination.total)} SKU</span>
                <div className="inv-pager-controls">
                  <button type="button" className="inv-page-btn" disabled={settingsPage <= 1 || settings.loading}
                    onClick={() => setSettingsPage(page => page - 1)}>Trang trước</button>
                  <button type="button" className="inv-page-btn" disabled={settingsPage >= settings.data.pagination.totalPages || settings.loading}
                    onClick={() => setSettingsPage(page => page + 1)}>Trang sau</button>
                </div>
              </div>}
            </> : <Empty>Không tìm thấy sản phẩm/biến thể phù hợp.</Empty>}
            <p className="adm-note">Ngưỡng mặc định là 5 nếu chưa cấu hình riêng cho SKU. Nhấn Enter trong ô nhập hoặc chọn nút mức gợi ý (5 / 10 / 20) để lưu nhanh.</p>
          </>}
        </>
      )}
    </section>

    {editingAlert && (
      <ThresholdDialog
        alert={editingAlert}
        busy={savingSku === editingAlert.sku}
        onClose={() => setEditingAlert(null)}
        onSave={async nextVal => {
          setSavingSku(editingAlert.sku);
          setFeedback(null);
          try {
            const saved = await saveInventoryAlertSetting(editingAlert.sku, nextVal);
            setFeedback({ kind: 'success', message: `Đã lưu ngưỡng tối thiểu ${saved.minimumAvailable} cho SKU ${saved.sku}.` });
            setEditingAlert(null);
            refresh();
          } catch (error) {
            setFeedback({ kind: 'error', message: errorMessage(error) });
          } finally {
            setSavingSku('');
          }
        }}
      />
    )}
  </>;
}
