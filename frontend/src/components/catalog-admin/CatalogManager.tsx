import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  listAdminCatalog, saveAdminCatalog,
  type AdminCatalogInput, type AdminCatalogRecord, type AdminCatalogSummary,
} from '../../services/catalogAdminApi';
import type { Pagination } from '../../services/productApi';
import { downloadCsv } from '../account/ui';
import { Icon } from '../Icon';

export interface CatalogManagerProps<T extends AdminCatalogRecord> {
  resource: string;
  noun: string;
  codeLength: number;
  nameLength: number;
  statusLabels?: { active: string; inactive: string; enable: string; disable: string };
  extraFilters?: Record<string, string>;
  filterControls?: ReactNode;
  onClearExtraFilters?: () => void;
  columns?: { title: string; cell: (item: T) => ReactNode }[];
  extraFields?: (item: T | undefined) => ReactNode;
  readExtraFields?: (data: FormData) => AdminCatalogInput;
  createDisabled?: boolean;
  renderIcon?: (item: T) => ReactNode;
  extraRowActions?: (item: T) => ReactNode;
  confirmStatusNote?: (item: T) => ReactNode;
  extraStat?: (summary: AdminCatalogSummary) => { label: string; value: ReactNode; hint?: string; tone?: 'blue' | 'green' | 'amber' | 'slate' } | null;
  csvColumns?: { header: string; value: (item: T) => string | number | null | undefined }[];
}

const statusDefaults = { active: 'Đang sử dụng', inactive: 'Ngừng sử dụng', enable: 'Dùng lại', disable: 'Ngừng sử dụng' };
const message = (error: unknown) => error instanceof Error ? error.message : 'Có lỗi xảy ra. Vui lòng thử lại.';

function toSlug(raw: string, maxLength: number): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
}

function pageNumbers(current: number, totalPages: number): number[] {
  const set = new Set<number>([1, totalPages]);
  for (let i = current - 1; i <= current + 1; i += 1) {
    if (i > 1 && i < totalPages) set.add(i);
  }
  return [...set].sort((a, b) => a - b);
}

function CatalogDialog({ title, busy, close, children, editor = false }: {
  title: string; busy: boolean; close: () => void; children: ReactNode; editor?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);
  return (
    <dialog ref={dialog} className={`ca-dialog${editor ? ' ca-editor' : ''}`} aria-labelledby="ca-dialog-title"
      onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
      <div className="ca-dialog-heading">
        <span className="ca-icon"><Icon name={editor ? 'edit' : 'info'} /></span>
        <h2 id="ca-dialog-title">{title}</h2>
        <button type="button" className="ca-close" aria-label="Đóng" disabled={busy} onClick={close}><Icon name="close" size={18} /></button>
      </div>
      {children}
    </dialog>
  );
}

export function CatalogManager<T extends AdminCatalogRecord>({ resource, noun, codeLength, nameLength,
  statusLabels = statusDefaults, extraFilters = {}, filterControls, onClearExtraFilters, columns = [], extraFields, readExtraFields,
  createDisabled = false, renderIcon, extraRowActions, confirmStatusNote, extraStat, csvColumns }: CatalogManagerProps<T>) {
  const [keyword, setKeyword] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [pagination, setPagination] = useState<Pagination>();
  const [summary, setSummary] = useState<AdminCatalogSummary>();
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<T[]>([]);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [action, setAction] = useState<{ kind: 'edit'; item?: T } | { kind: 'status'; item: T }>();
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [draftName, setDraftName] = useState('');
  const [draftCode, setDraftCode] = useState('');
  const [codeTouched, setCodeTouched] = useState(false);
  const extraFilterKey = new URLSearchParams(Object.entries(extraFilters).filter(([, value]) => value)).toString();
  const hasFilters = Boolean(query || status || extraFilterKey);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams(extraFilterKey);
    if (query) params.set('q', query);
    if (status) params.set('status', status);
    params.set('page', String(page));
    setLoading(true);
    setError('');
    listAdminCatalog<T>(resource, params, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      if (page > result.pagination.totalPages) { setPage(result.pagination.totalPages); return; }
      setItems(result.items);
      setPagination(result.pagination);
      if (result.summary) setSummary(result.summary);
    }).catch(error => {
      if (!controller.signal.aborted) setError(message(error));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [resource, query, status, page, revision, extraFilterKey]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function open(next: NonNullable<typeof action>) {
    setNotice('');
    setSaveError('');
    if (next.kind === 'edit') {
      setDraftName(next.item?.name ?? '');
      setDraftCode(next.item?.code ?? '');
      setCodeTouched(Boolean(next.item));
    }
    setAction(next);
  }

  function clearAllFilters() {
    setKeyword('');
    setQuery('');
    setStatus('');
    onClearExtraFilters?.();
    setPage(1);
  }

  async function save(changes: AdminCatalogInput, id?: string) {
    setBusy(true);
    setSaveError('');
    try {
      await saveAdminCatalog(resource, changes, id);
      setNotice(id ? `Đã cập nhật ${noun} thành công.` : `Đã thêm ${noun} mới thành công.`);
      setAction(undefined);
      if (!id) {
        setKeyword('');
        setQuery('');
        setStatus('');
        setPage(1);
      }
      setRevision(previous => previous + 1);
    } catch (error) {
      setSaveError(message(error));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || action?.kind !== 'edit') return;
    const data = new FormData(event.currentTarget);
    try {
      const changes: AdminCatalogInput = {
        name: data.get('name'),
        description: data.get('description'),
        ...readExtraFields?.(data),
      };
      if (!action.item) {
        changes.code = data.get('code');
        changes.is_active = data.get('status') === 'active';
      }
      void save(changes, action.item?.id);
    } catch (error) {
      setSaveError(message(error));
    }
  }

  function exportCsv() {
    if (!items.length) return;
    const cols = csvColumns ?? [
      { header: 'Mã', value: (item: T) => item.code },
      { header: 'Tên', value: (item: T) => item.name },
      { header: 'Mô tả', value: (item: T) => item.description ?? '' },
      { header: 'Trạng thái', value: (item: T) => item.is_active ? statusLabels.active : statusLabels.inactive },
    ];
    downloadCsv(
      `quan-ly-${resource}_trang-${page}.csv`,
      cols.map(c => c.header),
      items.map(item => cols.map(c => c.value(item))),
    );
  }

  const existing = action?.kind === 'edit' ? action.item : undefined;
  const statusAction = action?.kind === 'status' && action.item.is_active ? statusLabels.disable : statusLabels.enable;
  const resourceIcon = resource === 'brands' ? 'tag' : resource === 'categories' ? 'grid' : 'box';
  const activeRatio = summary && summary.total > 0 ? Math.round((summary.active / summary.total) * 100) : 0;
  const fourthStat = summary && extraStat ? extraStat(summary) : null;
  const pages = pagination ? pageNumbers(pagination.page, pagination.totalPages) : [];

  return (
    <>
      {summary && (
        <div className="adm-metric-strip" aria-label={`Thống kê ${noun}`}>
          <div className="adm-metric-cell">
            <span className="adm-metric-label"><i className="adm-metric-dot" />Tổng {noun}</span>
            <strong>{summary.total.toLocaleString('vi-VN')}</strong>
            <small>Toàn bộ trong hệ thống</small>
          </div>
          <div className="adm-metric-cell">
            <span className="adm-metric-label"><i className="adm-metric-dot dot-green" />{statusLabels.active}</span>
            <strong>{summary.active.toLocaleString('vi-VN')}</strong>
            <small>{activeRatio}% đang hoạt động</small>
          </div>
          <div className="adm-metric-cell">
            <span className="adm-metric-label"><i className="adm-metric-dot dot-slate" />{statusLabels.inactive}</span>
            <strong>{summary.inactive.toLocaleString('vi-VN')}</strong>
            <small>{summary.inactive === 0 ? 'Tất cả đều hoạt động' : 'Ẩn khỏi tạo mới'}</small>
          </div>
          {fourthStat && (
            <div className="adm-metric-cell">
              <span className="adm-metric-label">
                <i className={`adm-metric-dot dot-${fourthStat.tone ?? 'amber'}`} />
                {fourthStat.label}
              </span>
              <strong>{fourthStat.value}</strong>
              {fourthStat.hint && <small>{fourthStat.hint}</small>}
            </div>
          )}
        </div>
      )}

      {notice && (
        <p className="ca-notice" role="status">
          <Icon name="check" size={16} />
          <span>{notice}</span>
          <button type="button" className="ca-notice-close" aria-label="Ẩn thông báo" onClick={() => setNotice('')}>
            <Icon name="close" size={14} />
          </button>
        </p>
      )}

      <section className="ca-results" aria-labelledby="ca-results-title" aria-busy={loading}>
        <div className="adm-index-tabs">
          <div className="adm-tab-list" role="tablist" aria-label={`Trạng thái ${noun}`}>
            <button type="button" role="tab" aria-selected={status === ''} className={`adm-tab${status === '' ? ' is-active' : ''}`}
              onClick={() => { setStatus(''); setPage(1); }}>
              Tất cả {summary && <span className="adm-tab-count">{summary.total.toLocaleString('vi-VN')}</span>}
            </button>
            <button type="button" role="tab" aria-selected={status === 'active'} className={`adm-tab${status === 'active' ? ' is-active' : ''}`}
              onClick={() => { setStatus('active'); setPage(1); }}>
              {statusLabels.active} {summary && <span className="adm-tab-count">{summary.active.toLocaleString('vi-VN')}</span>}
            </button>
            <button type="button" role="tab" aria-selected={status === 'inactive'} className={`adm-tab${status === 'inactive' ? ' is-active' : ''}`}
              onClick={() => { setStatus('inactive'); setPage(1); }}>
              {statusLabels.inactive} {summary && <span className="adm-tab-count">{summary.inactive.toLocaleString('vi-VN')}</span>}
            </button>
          </div>
          <div className="adm-tab-actions">
            <h2 id="ca-results-title" className="ca-visually-hidden">Danh sách {noun}</h2>
            <button type="button" className="ca-button" disabled={loading} onClick={() => setRevision(v => v + 1)} title="Làm mới dữ liệu">
              <Icon name="return" size={14} /> Làm mới
            </button>
            <button type="button" className="ca-button" disabled={loading || !items.length} onClick={exportCsv}>
              <Icon name="external" size={14} /> Xuất CSV
            </button>
            <button type="button" className="ca-button ca-primary ca-add" disabled={loading || Boolean(error) || createDisabled}
              onClick={() => open({ kind: 'edit' })}><Icon name="plus" size={15} /> Thêm {noun}</button>
          </div>
        </div>

        <div className="ca-toolbar">
          <form role="search" onSubmit={event => { event.preventDefault(); setQuery(keyword.trim()); setPage(1); }}>
            <label className="ca-search-field"><Icon name="search" size={15} />
              <span className="ca-visually-hidden">Tìm theo tên hoặc mã</span>
              <input id="ca-search" type="search" placeholder={`Tìm ${noun} theo tên hoặc mã…`} value={keyword}
                maxLength={200} onChange={event => {
                  const next = event.target.value;
                  setKeyword(next);
                  if (!next.trim() && query) { setQuery(''); setPage(1); }
                }} />
            </label>
            <button type="submit" className="ca-button">Tìm</button>
          </form>
          <div className="ca-extra-filters" onChange={() => setPage(1)}>{filterControls}</div>
          {hasFilters && (
            <button type="button" className="ca-text-button ca-clear-filters" onClick={clearAllFilters}>
              <Icon name="close" size={13} /> Xóa bộ lọc
            </button>
          )}
        </div>

        {error ? (
          <div className="ca-state" role="alert">
            <span className="ca-icon"><Icon name="info" /></span>
            <p>{error}</p>
            <button type="button" className="ca-button" onClick={() => setRevision(value => value + 1)}>Thử lại</button>
          </div>
        ) : loading ? (
          <p className="ca-state" role="status"><span className="loading-spinner" /> Đang tải dữ liệu…</p>
        ) : !items.length ? (
          <div className="ca-state">
            <span className="ca-icon"><Icon name="search" /></span>
            <p>Không tìm thấy {noun} phù hợp.</p>
            {hasFilters && <button type="button" className="ca-button" onClick={clearAllFilters}>Đặt lại bộ lọc</button>}
          </div>
        ) : (
          <>
            <div className="ca-table-wrap" role="region" aria-label={`Danh sách ${noun}`} tabIndex={0}>
              <table className="ca-table" role="table">
                <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Tên / Mã</th>
                  {columns.map(column => <th key={column.title} role="columnheader" scope="col">{column.title}</th>)}
                  <th role="columnheader" scope="col">Trạng thái</th><th role="columnheader" scope="col">Thao tác</th></tr></thead>
                <tbody role="rowgroup">{items.map(item => (
                  <tr key={item.id} role="row" className={item.is_active ? undefined : 'ca-row-inactive'}>
                    <th role="rowheader" scope="row"><span className="ca-identity">
                      {renderIcon ? renderIcon(item) : <span className="ca-row-icon"><Icon name={resourceIcon} size={17} /></span>}
                      <span><strong>{item.name}</strong><code>{item.code}</code></span>
                    </span></th>
                    {columns.map(column => <td key={column.title} role="cell" className="ca-data-cell">
                      <span className="ca-mobile-label" aria-hidden="true">{column.title}</span>{column.cell(item)}</td>)}
                    <td role="cell" className="ca-status-cell"><span className={`ca-status ${item.is_active ? 'ca-active' : 'ca-inactive'}`}>
                      {item.is_active ? statusLabels.active : statusLabels.inactive}
                    </span></td>
                    <td role="cell" className="ca-actions-cell"><div className="ca-row-actions">
                      {extraRowActions?.(item)}
                      <button type="button" className="ca-text-button" aria-label={`Sửa ${item.name}`}
                        disabled={createDisabled} onClick={() => open({ kind: 'edit', item })}>Sửa</button>
                      <button type="button" className={`ca-text-button${item.is_active ? ' ca-text-warn' : ' ca-text-ok'}`}
                        onClick={() => open({ kind: 'status', item })}>
                        {item.is_active ? statusLabels.disable : statusLabels.enable}
                      </button>
                    </div></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {pagination && (
              <div className="ca-pagination">
                <span>
                  Hiển thị {(pagination.page - 1) * pagination.pageSize + 1}–{Math.min(pagination.page * pagination.pageSize, pagination.total)} trong {pagination.total.toLocaleString('vi-VN')} {noun}
                </span>
                <div>
                  <button className="ca-button" type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trước</button>
                  {pages.map((n, idx) => (
                    <span className="ca-page-slot" key={n}>
                      {idx > 0 && n - pages[idx - 1] > 1 && <span className="ca-page-gap">…</span>}
                      <button type="button" className={`ca-button ca-page-num${n === pagination.page ? ' is-current' : ''}`}
                        aria-current={n === pagination.page ? 'page' : undefined} onClick={() => setPage(n)}>{n}</button>
                    </span>
                  ))}
                  <button className="ca-button" type="button" disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)}>Sau</button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {action?.kind === 'edit' && <CatalogDialog title={`${existing ? 'Sửa' : 'Thêm'} ${noun}`} busy={busy} editor
        close={() => setAction(undefined)}>
        <form className="ca-form" onSubmit={submit}>
          <div className="ca-form-grid">
            <label>
              <span className="ca-label-row">
                <span>Tên {noun}</span>
                <small>{draftName.length}/{nameLength}</small>
              </span>
              <input name="name" required maxLength={nameLength} value={draftName}
                onChange={event => {
                  const next = event.target.value;
                  setDraftName(next);
                  if (!existing && !codeTouched) setDraftCode(toSlug(next, codeLength));
                }}
                placeholder={`Nhập tên ${noun}…`} />
            </label>
            <label>
              <span className="ca-label-row">
                <span>Mã {noun}</span>
                {!existing && draftName.trim() && (
                  <button type="button" className="ca-inline-link" onClick={() => {
                    setDraftCode(toSlug(draftName, codeLength));
                    setCodeTouched(false);
                  }}>Tự tạo từ tên</button>
                )}
              </span>
              <input name="code" required maxLength={codeLength} readOnly={Boolean(existing)}
                pattern="[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*"
                value={draftCode}
                onChange={event => { setDraftCode(event.target.value); setCodeTouched(true); }}
                placeholder="vd: laptop-gaming" />
            </label>
          </div>
          <label>Mô tả<textarea name="description" rows={3} maxLength={10000} defaultValue={existing?.description ?? ''}
            placeholder={`Nhập mô tả ngắn gọn về ${noun} (không bắt buộc)…`} /></label>
          {extraFields?.(existing)}
          {!existing && <label>Trạng thái ban đầu<select name="status" defaultValue="active">
            <option value="active">{statusLabels.active}</option><option value="inactive">{statusLabels.inactive}</option>
          </select></label>}
          {saveError && <p className="ca-form-error" role="alert">{saveError}</p>}
          <div className="ca-form-actions">
            <button type="button" className="ca-button" disabled={busy} onClick={() => setAction(undefined)}>Hủy</button>
            <button type="submit" className="ca-button ca-primary" disabled={busy}>{busy ? 'Đang lưu…' : existing ? 'Lưu thay đổi' : `Tạo ${noun}`}</button>
          </div>
        </form>
      </CatalogDialog>}
      {action?.kind === 'status' && <CatalogDialog title={statusAction} busy={busy} close={() => setAction(undefined)}>
        <div className="ca-confirm">
          <p>Bạn muốn <strong>{statusAction.toLowerCase()}</strong> {noun} <strong>{action.item.name}</strong> (<code>{action.item.code}</code>)?</p>
          {confirmStatusNote?.(action.item)}
        </div>
        {saveError && <p className="ca-form-error" role="alert">{saveError}</p>}
        <div className="ca-form-actions">
          <button type="button" className="ca-button" disabled={busy} onClick={() => setAction(undefined)}>Hủy</button>
          <button type="button" className="ca-button ca-primary" disabled={busy}
            onClick={() => void save({ is_active: !action.item.is_active }, action.item.id)}>
            {busy ? 'Đang lưu…' : 'Xác nhận'}
          </button>
        </div>
      </CatalogDialog>}
    </>
  );
}
