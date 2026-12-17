import { useState } from 'react';
import {
  getInventoryAlertSettings, getInventoryAlerts, processInventoryAlert, saveInventoryAlertSetting,
} from '../../services/inventoryAlertApi';
import { errorMessage } from '../../services/apiClient';
import { hasPermission } from '../../services/session';
import { dateTime, Notice, useSessionUser } from '../account/ui';
import { Empty, LoadState, useLoad } from './shared';

const PAGE_SIZE = 20;

export function InventoryAlertsSection() {
  const user = useSessionUser();
  const canRead = hasPermission(user, 'inventory:alerts:read', 'inventory:alerts:manage');
  const canManage = hasPermission(user, 'inventory:alerts:manage');
  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [alertPage, setAlertPage] = useState(1);
  const [settingsPage, setSettingsPage] = useState(1);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingSku, setSavingSku] = useState('');
  const [processingId, setProcessingId] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const alerts = useLoad(
    () => getInventoryAlerts({ q: appliedQuery, page: alertPage, pageSize: PAGE_SIZE }),
    [appliedQuery, alertPage]
  );
  const settings = useLoad(
    () => getInventoryAlertSettings({ q: appliedQuery, page: settingsPage, pageSize: PAGE_SIZE }),
    [appliedQuery, settingsPage]
  );

  if (!canRead) return <p className="adm-muted">Bạn không có quyền xem cảnh báo tồn kho.</p>;

  const refresh = () => { alerts.reload(); settings.reload(); };
  const saveThreshold = async (sku: string, currentValue: number) => {
    const raw = drafts[sku] ?? String(currentValue);
    if (!/^\d+$/.test(raw) || Number(raw) > 10000) {
      setFeedback({ kind: 'error', message: 'Ngưỡng cảnh báo phải là số nguyên từ 0 đến 10000.' });
      return;
    }
    setSavingSku(sku);
    setFeedback(null);
    try {
      const saved = await saveInventoryAlertSetting(sku, Number(raw));
      setDrafts(current => { const next = { ...current }; delete next[sku]; return next; });
      setFeedback({ kind: 'success', message: `Đã lưu ngưỡng ${saved.minimumAvailable} cho ${saved.sku}.` });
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

  return <>
    <form className="adm-filters" noValidate onSubmit={event => {
      event.preventDefault();
      setAppliedQuery(query.trim());
      setAlertPage(1);
      setSettingsPage(1);
    }}>
      <label>Tìm SKU / sản phẩm<input id="inventory-alert-query" value={query} maxLength={180}
        onChange={event => setQuery(event.target.value)} placeholder="Nhập SKU hoặc tên sản phẩm"/></label>
      <button className="adm-btn adm-btn-primary" id="inventory-alert-search">Tra cứu</button>
    </form>

    {feedback && <Notice kind={feedback.kind}>{feedback.message}</Notice>}

    <section className="adm-panel">
      <div className="adm-panel-head">
        <h2>Cảnh báo cần bổ sung hàng</h2>
        <button className="adm-btn" id="inventory-alert-refresh" onClick={refresh}>Làm mới</button>
      </div>
      <LoadState loading={alerts.loading} error={alerts.error} reload={alerts.reload}/>
      {alerts.data && !alerts.loading && <>
        {alerts.data.untrackedCount > 0 && <Notice kind="warning">
          Chưa đủ dữ liệu tồn kho cho {alerts.data.untrackedCount} sản phẩm/biến thể; hệ thống không kết luận các mặt hàng này đang an toàn hay sắp hết.
        </Notice>}
        {alerts.data.alerts.length ? <>
          <div className="adm-scroll"><table className="adm-table" id="inventory-alert-table"><thead><tr>
            <th>SKU</th><th>Sản phẩm</th><th>Khả dụng</th><th>Ngưỡng hiện tại</th><th>Phát hiện lúc</th><th>Dữ liệu tồn cập nhật</th><th>Trạng thái</th>{canManage && <th>Xử lý</th>}
          </tr></thead><tbody>{alerts.data.alerts.map(alert => <tr key={alert.id}>
            <td>{alert.sku}</td><td>{alert.productName}</td>
            <td className="num">{alert.tracked ? alert.available : 'Chưa đủ dữ liệu'}</td>
            <td className="num">{alert.threshold}</td><td>{dateTime(alert.detectedAt)}</td>
            <td>{dateTime(alert.inventoryUpdatedAtAtDetection)}</td>
            <td>{!alert.tracked ? 'Chưa đủ dữ liệu' : alert.status === 'processed' ? 'Đã xử lý' : 'Cần xử lý'}</td>
            {canManage && <td>{alert.tracked && alert.status === 'open' && <button className="adm-btn" disabled={processingId === alert.id}
              onClick={() => processAlert(alert.id, alert.sku)}>{processingId === alert.id ? 'Đang lưu…' : 'Đánh dấu đã xử lý'}</button>}</td>}
          </tr>)}</tbody></table></div>
          {alerts.data.pagination.totalPages > 1 && <div className="adm-panel-head">
            <button className="adm-btn" disabled={alertPage <= 1 || alerts.loading}
              onClick={() => setAlertPage(page => page - 1)}>Trang trước</button>
            <span>Trang {alerts.data.pagination.page}/{alerts.data.pagination.totalPages}</span>
            <button className="adm-btn" disabled={alertPage >= alerts.data.pagination.totalPages || alerts.loading}
              onClick={() => setAlertPage(page => page + 1)}>Trang sau</button>
          </div>}
        </> : <Empty>Hiện không có cảnh báo cần bổ sung hàng.</Empty>}
        <p className="adm-note">Đối chiếu lúc {dateTime(alerts.data.snapshotAt)}; cảnh báo phát sinh khi tồn khả dụng thấp hơn ngưỡng đã lưu.</p>
      </>}
    </section>

    <section className="adm-panel">
      <div className="adm-panel-head"><h2>Ngưỡng tồn tối thiểu theo SKU</h2>
        <button className="adm-btn" onClick={settings.reload}>Làm mới</button></div>
      <LoadState loading={settings.loading} error={settings.error} reload={settings.reload}/>
      {settings.data && !settings.loading && <>
        {settings.data.settings.length ? <>
          <div className="adm-scroll"><table className="adm-table" id="inventory-alert-settings-table"><thead><tr>
            <th>SKU</th><th>Sản phẩm</th><th>Tồn khả dụng</th><th>Ngưỡng tối thiểu</th><th>Cập nhật lúc</th>{canManage && <th>Lưu</th>}
          </tr></thead><tbody>{settings.data.settings.map(setting => <tr key={setting.sku}>
            <td>{setting.sku}</td><td>{setting.productName}{!setting.tracked && <span className="adm-tag">Chưa đủ dữ liệu tồn</span>}</td>
            <td className="num">{setting.tracked ? setting.available : '—'}</td>
            <td>{canManage ? <>
              <input aria-label={`Ngưỡng cảnh báo ${setting.sku}`} type="number" min={0} max={10000} step={1}
                disabled={savingSku === setting.sku}
                value={drafts[setting.sku] ?? String(setting.minimumAvailable)}
                onChange={event => setDrafts(current => ({ ...current, [setting.sku]: event.target.value }))}/>
              {!setting.isCustom && <span className="adm-tag">Mặc định</span>}
            </>
              : <>{setting.minimumAvailable}{!setting.isCustom && <span className="adm-tag">Mặc định</span>}</>}</td>
            <td>{dateTime(setting.updatedAt)}</td>
            {canManage && <td><button className="adm-btn" disabled={savingSku === setting.sku}
              onClick={() => saveThreshold(setting.sku, setting.minimumAvailable)}>
              {savingSku === setting.sku ? 'Đang lưu…' : 'Lưu ngưỡng'}
            </button></td>}
          </tr>)}</tbody></table></div>
          {settings.data.pagination.totalPages > 1 && <div className="adm-panel-head">
            <button className="adm-btn" disabled={settingsPage <= 1 || settings.loading}
              onClick={() => setSettingsPage(page => page - 1)}>Trang trước</button>
            <span>Trang {settings.data.pagination.page}/{settings.data.pagination.totalPages}</span>
            <button className="adm-btn" disabled={settingsPage >= settings.data.pagination.totalPages || settings.loading}
              onClick={() => setSettingsPage(page => page + 1)}>Trang sau</button>
          </div>}
        </> : <Empty>Không tìm thấy sản phẩm/biến thể phù hợp.</Empty>}
        <p className="adm-note">Ngưỡng mặc định là 5 nếu chưa cấu hình riêng cho SKU. Mặt hàng chưa có dữ liệu tồn sẽ không phát sinh cảnh báo.</p>
      </>}
    </section>
  </>;
}
