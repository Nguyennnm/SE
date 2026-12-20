import { useState, type FormEvent } from 'react';
import { ApiError } from '../../services/apiClient';
import { createCustomer, getCustomer, searchCustomers, updateCustomer, type Customer } from '../../services/customerApi';
import { statusLabel } from '../../services/reportApi';
import { hasPermission } from '../../services/session';
import { Field, Notice, dateTime, money, toFieldErrors, useSessionUser, type FieldErrors } from '../account/ui';
import { Empty, LoadState, useLoad } from './shared';

// UC45 — Tìm kiếm và xem hồ sơ khách hàng; UC44 — Tạo/cập nhật (cần quyền customers:write)
export function CustomersSection() {
  const user = useSessionUser();
  const canWrite = hasPermission(user, 'customers:write');
  const [draft, setDraft] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number | null>(null);
  const [editing, setEditing] = useState<Customer | 'new' | null>(null);
  const [flash, setFlash] = useState('');
  const [version, setVersion] = useState(0);   // tăng sau mỗi lần lưu để khung chi tiết tải lại (sửa lỗi B009)
  const list = useLoad(() => searchCustomers(q, page), [q, page]);

  const saved = (customer: Customer, message: string) => {
    setEditing(null); setFlash(message); setSelected(customer.id); setVersion(v => v + 1); list.reload();
  };

  return <>
    <form className="adm-filters" onSubmit={e => { e.preventDefault(); setPage(1); setQ(draft.trim()); setSelected(null); }}>
      <label className="adm-grow">Tên, email, số điện thoại hoặc mã khách hàng<input id="customer-search" value={draft} onChange={e => setDraft(e.target.value)} placeholder="VD: 0911111111 hoặc KH000001"/></label>
      <button className="adm-btn adm-btn-primary" id="customer-search-submit">Tìm kiếm</button>
      {canWrite && <button type="button" className="adm-btn" id="customer-new" onClick={() => { setFlash(''); setEditing('new'); }}>+ Tạo hồ sơ</button>}
    </form>
    {flash && <Notice kind="success" id="customer-flash">{flash}</Notice>}
    {editing && <CustomerForm customer={editing === 'new' ? null : editing} onCancel={() => setEditing(null)} onSaved={saved}
      onOpen={id => { setEditing(null); setSelected(id); }}/>}
    <LoadState loading={list.loading} error={list.error} reload={list.reload}/>
    {list.data && !list.loading && <div className="adm-grid-2 adm-grid-list">
      <section className="adm-panel">
        <h2>Kết quả ({list.data.pagination?.total ?? 0})</h2>
        {list.data.data.length ? <ul className="adm-cards" id="customer-results">{list.data.data.map(c => <li key={c.id}>
          <button aria-pressed={selected === c.id} onClick={() => setSelected(c.id)}>
            <b>{c.fullName}</b><span>{c.code} · {c.phone ?? 'Chưa có SĐT'}</span><small>{c.email ?? 'Chưa có email'}{c.hasAccount && ' · có tài khoản online'}</small>
          </button></li>)}</ul>
          : <Empty>Không tìm thấy hồ sơ phù hợp. Hãy đổi từ khóa{canWrite ? ' hoặc tạo hồ sơ mới' : ''}.</Empty>}
        {(list.data.pagination?.totalPages ?? 1) > 1 && <div className="adm-pager">
          <button className="adm-btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Trước</button>
          <span>Trang {page}/{list.data.pagination?.totalPages}</span>
          <button className="adm-btn" disabled={page >= (list.data.pagination?.totalPages ?? 1)} onClick={() => setPage(page + 1)}>Sau ›</button></div>}
      </section>
      <section className="adm-panel">{selected ? <CustomerDetail id={selected} version={version} canWrite={canWrite} onEdit={c => { setFlash(''); setEditing(c); }}/> : <Empty>Chọn một hồ sơ để xem chi tiết.</Empty>}</section>
    </div>}
  </>;
}

function CustomerDetail({ id, version, canWrite, onEdit }: { id: number; version: number; canWrite: boolean; onEdit: (c: Customer) => void }) {
  const { data, error, loading, reload } = useLoad(() => getCustomer(id), [id, version]);
  if (loading || error || !data) return <LoadState loading={loading} error={error} reload={reload}/>;
  const c = data.customer;
  return <div id="customer-detail">
    <div className="adm-panel-head"><h2>{c.fullName} <small>{c.code}</small></h2>{canWrite && <button className="adm-btn" id="customer-edit" onClick={() => onEdit(c)}>Sửa hồ sơ</button>}</div>
    <dl className="adm-dl">
      <dt>Số điện thoại</dt><dd>{c.phone ?? '—'}</dd><dt>Email</dt><dd>{c.email ?? '—'}</dd>
      <dt>Địa chỉ</dt><dd>{c.address ?? '—'}</dd><dt>Ghi chú</dt><dd>{c.notes ?? '—'}</dd>
      <dt>Tài khoản online</dt><dd>{c.hasAccount ? (c.accountActive ? 'Có, đang hoạt động' : 'Có, đang bị khóa') : 'Không (khách tại quầy)'}</dd>
      <dt>Cập nhật lần cuối</dt><dd>{dateTime(c.updatedAt)}</dd>
    </dl>
    <h3>Lịch sử đơn hàng ({data.orders.length})</h3>
    {data.orders.length ? <table className="adm-table" id="customer-orders"><thead><tr><th>Mã đơn</th><th>Ngày</th><th>Trạng thái</th><th className="num">SL</th><th className="num">Tổng</th></tr></thead>
      <tbody>{data.orders.map(o => <tr key={o.orderCode}><td>{o.orderCode}</td><td>{dateTime(o.createdAt)}</td><td>{statusLabel(o.status)}</td><td className="num">{o.itemCount}</td><td className="num">{money(o.total)}</td></tr>)}</tbody></table>
      : <Empty>Khách hàng chưa có đơn hàng.</Empty>}
  </div>;
}

function CustomerForm({ customer, onCancel, onSaved, onOpen }: { customer: Customer | null; onCancel: () => void; onSaved: (c: Customer, msg: string) => void; onOpen: (id: number) => void }) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [duplicates, setDuplicates] = useState<Customer[]>([]);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const body = { fullName: String(f.get('fullName') ?? ''), email: String(f.get('email') ?? ''), phone: String(f.get('phone') ?? ''), address: String(f.get('address') ?? ''), notes: String(f.get('notes') ?? '') };
    setErrors({}); setMessage(''); setDuplicates([]); setBusy(true);
    try {
      const result = customer ? await updateCustomer(customer.id, body) : await createCustomer(body);
      onSaved(result.data, result.message ?? 'Đã lưu hồ sơ.');
    } catch (error) {
      if (error instanceof ApiError && error.code === 'CUSTOMER_DUPLICATE') setDuplicates(error.details?.duplicates ?? []);
      const parsed = toFieldErrors(error); setErrors(parsed.fields); setMessage(parsed.message);
    } finally { setBusy(false); }
  };
  return <section className="adm-panel adm-form-panel" id="customer-form">
    <h2>{customer ? `Sửa hồ sơ ${customer.code}` : 'Tạo hồ sơ khách hàng'}</h2>
    {message && <Notice kind="error" id="customer-form-error">{message}</Notice>}
    {duplicates.length > 0 && <div className="acc-notice acc-notice-warning">Hồ sơ có thể trùng:
      <ul>{duplicates.map(d => <li key={d.id}><button className="acc-link" onClick={() => onOpen(d.id)}>{d.code} — {d.fullName} ({d.phone ?? d.email})</button></li>)}</ul></div>}
    <form onSubmit={submit} noValidate className="adm-form-grid">
      <Field label="Họ và tên" name="fullName" id="customer-fullname" defaultValue={customer?.fullName} error={errors.fullName} required/>
      <Field label="Số điện thoại" name="phone" id="customer-phone" defaultValue={customer?.phone ?? ''} error={errors.phone}/>
      <Field label="Email" name="email" id="customer-email" type="email" defaultValue={customer?.email ?? ''} error={errors.email} readOnly={customer?.hasAccount}
        hint={customer?.hasAccount ? 'Email gắn tài khoản online, khách tự đổi trong trang Hồ sơ.' : undefined}/>
      <Field label="Địa chỉ" name="address" id="customer-address" defaultValue={customer?.address ?? ''} error={errors.address}/>
      <Field label="Ghi chú" name="notes" id="customer-notes" defaultValue={customer?.notes ?? ''} error={errors.notes}/>
      <div className="adm-form-actions">
        <button className="adm-btn adm-btn-primary" id="customer-save" disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu hồ sơ'}</button>
        <button type="button" className="adm-btn" onClick={onCancel}>Hủy</button>
      </div>
    </form>
  </section>;
}
