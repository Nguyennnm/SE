import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { listAdminCatalog, saveAdminCatalog, type AdminCatalogInput, type AdminCatalogRecord } from '../../services/catalogAdminApi';
import type { Pagination } from '../../services/productApi';
import { Icon } from '../Icon';

export interface CatalogManagerProps<T extends AdminCatalogRecord> {
  resource: string;
  noun: string;
  codeLength: number;
  nameLength: number;
  statusLabels?: { active: string; inactive: string; enable: string; disable: string };
  extraFilters?: Record<string, string>;
  filterControls?: ReactNode;
  columns?: { title: string; cell: (item: T) => ReactNode }[];
  extraFields?: (item: T | undefined) => ReactNode;
  readExtraFields?: (data: FormData) => AdminCatalogInput;
  createDisabled?: boolean;
}

const statusDefaults = { active: 'Đang sử dụng', inactive: 'Ngừng sử dụng', enable: 'Dùng lại', disable: 'Ngừng sử dụng' };
const message = (error: unknown) => error instanceof Error ? error.message : 'Có lỗi xảy ra. Vui lòng thử lại.';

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
  statusLabels = statusDefaults, extraFilters = {}, filterControls, columns = [], extraFields, readExtraFields,
  createDisabled = false }: CatalogManagerProps<T>) {
  const [keyword, setKeyword] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [pagination, setPagination] = useState<Pagination>();
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<T[]>([]);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [action, setAction] = useState<{ kind: 'edit'; item?: T } | { kind: 'status'; item: T }>();
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const extraFilterKey = new URLSearchParams(Object.entries(extraFilters).filter(([, value]) => value)).toString();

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
    }).catch(error => {
      if (!controller.signal.aborted) setError(message(error));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [resource, query, status, page, revision, extraFilterKey]);

  function open(next: NonNullable<typeof action>) {
    setNotice('');
    setSaveError('');
    setAction(next);
  }

  async function save(changes: AdminCatalogInput, id?: string) {
    setBusy(true);
    setSaveError('');
    try {
      await saveAdminCatalog(resource, changes, id);
      setNotice(id ? 'Đã cập nhật thành công.' : 'Đã thêm thành công.');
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

  const existing = action?.kind === 'edit' ? action.item : undefined;
  const statusAction = action?.kind === 'status' && action.item.is_active ? statusLabels.disable : statusLabels.enable;
  const resourceIcon = resource === 'brands' ? 'tag' : resource === 'categories' ? 'grid' : 'box';
  return (
    <>
      {notice && <p className="ca-notice" role="status"><Icon name="check" size={16} />{notice}</p>}
      <section className="ca-results" aria-labelledby="ca-results-title" aria-busy={loading}>
      <div className="ca-results-heading">
        <div className="ca-results-title"><span className="ca-icon"><Icon name={resourceIcon} size={19} /></span>
          <h2 id="ca-results-title">Danh sách {noun}</h2>
          {pagination && !loading && !error && <span className="ca-total" title={`${pagination.total} kết quả`}>{pagination.total.toLocaleString('vi-VN')}</span>}
        </div>
        <button type="button" className="ca-button ca-primary ca-add" disabled={loading || Boolean(error) || createDisabled}
          onClick={() => open({ kind: 'edit' })}><Icon name="plus" size={17} /> Thêm {noun}</button>
      </div>
      <div className="ca-toolbar">
        <form role="search" onSubmit={event => { event.preventDefault(); setQuery(keyword.trim()); setPage(1); }}>
          <label className="ca-search-field"><Icon name="search" size={17} />
            <span className="ca-visually-hidden">Tìm theo tên hoặc mã</span>
            <input id="ca-search" type="search" placeholder="Tìm theo tên hoặc mã" value={keyword}
              maxLength={200} onChange={event => setKeyword(event.target.value)} />
          </label>
          <button type="submit" className="ca-button">Tìm</button>
        </form>
        <label className="ca-visually-hidden" htmlFor="ca-filter-status">Trạng thái</label>
        <select id="ca-filter-status" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
          <option value="">Mọi trạng thái</option>
          <option value="active">{statusLabels.active}</option>
          <option value="inactive">{statusLabels.inactive}</option>
        </select>
        <div className="ca-extra-filters" onChange={() => setPage(1)}>{filterControls}</div>
      </div>
      {error ? (
        <div className="ca-state" role="alert">
          <span className="ca-icon"><Icon name="info" /></span>
          <p>{error}</p>
          <button type="button" className="ca-button" onClick={() => setRevision(value => value + 1)}>Thử lại</button>
        </div>
      ) : loading ? <p className="ca-state" role="status">Đang tải dữ liệu…</p> : !items.length ? (
        <div className="ca-state"><span className="ca-icon"><Icon name="search" /></span>
          <p>Không tìm thấy {noun} phù hợp.</p></div>
      ) : (
        <>
          <div className="ca-table-wrap" role="region" aria-label={`Danh sách ${noun}`} tabIndex={0}>
            <table className="ca-table" role="table">
              <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Tên / Mã</th>
                {columns.map(column => <th key={column.title} role="columnheader" scope="col">{column.title}</th>)}
                <th role="columnheader" scope="col">Trạng thái</th><th role="columnheader" scope="col">Thao tác</th></tr></thead>
              <tbody role="rowgroup">{items.map(item => (
                <tr key={item.id} role="row">
                  <th role="rowheader" scope="row"><span className="ca-identity"><span className="ca-row-icon"><Icon name={resourceIcon} size={17} /></span>
                    <span><strong>{item.name}</strong><code>{item.code}</code></span></span></th>
                  {columns.map(column => <td key={column.title} role="cell" className="ca-data-cell">
                    <span className="ca-mobile-label" aria-hidden="true">{column.title}</span>{column.cell(item)}</td>)}
                  <td role="cell" className="ca-status-cell"><span className={`ca-status ${item.is_active ? 'ca-active' : 'ca-inactive'}`}>
                    {item.is_active ? statusLabels.active : statusLabels.inactive}
                  </span></td>
                  <td role="cell" className="ca-actions-cell"><div className="ca-row-actions">
                    <button type="button" className="ca-text-button" aria-label={`Sửa ${item.name}`}
                      disabled={createDisabled} onClick={() => open({ kind: 'edit', item })}>Sửa</button>
                    <button type="button" className="ca-text-button" onClick={() => open({ kind: 'status', item })}>
                      {item.is_active ? statusLabels.disable : statusLabels.enable}
                    </button>
                  </div></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {pagination && <div className="ca-pagination">
            <span>{pagination.total} {noun} · Trang {pagination.page}/{pagination.totalPages}</span>
            <div>
              <button className="ca-button" type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trước</button>
              <button className="ca-button" type="button" disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)}>Sau</button>
            </div>
          </div>}
        </>
      )}
      </section>

      {action?.kind === 'edit' && <CatalogDialog title={`${existing ? 'Sửa' : 'Thêm'} ${noun}`} busy={busy} editor
        close={() => setAction(undefined)}>
        <form className="ca-form" onSubmit={submit}>
          <div className="ca-form-grid">
            <label>Mã {noun}<input name="code" required maxLength={codeLength} readOnly={Boolean(existing)}
              pattern="[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*" defaultValue={existing?.code ?? ''}
              placeholder="Chữ không dấu, số hoặc dấu gạch ngang" /></label>
            <label>Tên {noun}<input name="name" required maxLength={nameLength} defaultValue={existing?.name ?? ''} /></label>
          </div>
          <label>Mô tả<textarea name="description" rows={3} maxLength={10000} defaultValue={existing?.description ?? ''} /></label>
          {extraFields?.(existing)}
          {!existing && <label>Trạng thái<select name="status" defaultValue="active">
            <option value="active">{statusLabels.active}</option><option value="inactive">{statusLabels.inactive}</option>
          </select></label>}
          {saveError && <p className="ca-form-error" role="alert">{saveError}</p>}
          <div className="ca-form-actions">
            <button type="button" className="ca-button" disabled={busy} onClick={() => setAction(undefined)}>Hủy</button>
            <button type="submit" className="ca-button ca-primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
          </div>
        </form>
      </CatalogDialog>}
      {action?.kind === 'status' && <CatalogDialog title={statusAction} busy={busy} close={() => setAction(undefined)}>
        <p className="ca-confirm">Bạn muốn {statusAction.toLowerCase()} <strong>{action.item.name}</strong>?</p>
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
