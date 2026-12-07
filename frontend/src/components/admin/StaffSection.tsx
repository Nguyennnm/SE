import { useState, type FormEvent } from 'react';
import { assignRole, createStaff, listRoles, listUsers, setUserStatus, type UserRow } from '../../services/adminApi';
import type { DemoMail } from '../../services/authApi';
import { errorMessage } from '../../services/apiClient';
import { hasPermission } from '../../services/session';
import { Field, Notice, dateTime, toFieldErrors, useSessionUser, type FieldErrors } from '../account/ui';
import { Empty, LoadState, useLoad } from './shared';

// UC08 — Quản lý tài khoản nhân viên (cấp tài khoản, khóa/mở khóa, gán vai trò theo UC07)
export function StaffSection() {
  const me = useSessionUser();
  const canAssign = hasPermission(me, 'roles:manage', 'users:manage');
  const [filters, setFilters] = useState({ q: '', role: '', status: '', scope: 'staff' });
  const [draft, setDraft] = useState(filters);
  const [creating, setCreating] = useState(false);
  const [confirm, setConfirm] = useState<UserRow | null>(null);
  const [flash, setFlash] = useState<{ kind: 'success' | 'error'; text: string; mail?: DemoMail } | null>(null);
  const roles = useLoad(listRoles, []);
  const users = useLoad(() => listUsers(filters), [filters.q, filters.role, filters.status, filters.scope]);
  const staffRoles = roles.data?.filter(r => r.isStaff) ?? [];

  const toggle = async (user: UserRow) => {
    try {
      const result = await setUserStatus(user.id, !user.isActive);
      setFlash({ kind: 'success', text: result.message ?? 'Đã cập nhật.' });
    } catch (error) { setFlash({ kind: 'error', text: errorMessage(error) }); }
    setConfirm(null); users.reload();
  };
  const changeRole = async (user: UserRow, roleCode: string) => {
    try {
      const result = await assignRole(user.id, roleCode);
      setFlash({ kind: 'success', text: `${result.message} ${user.fullName} → ${result.data.roleName}.` });
    } catch (error) { setFlash({ kind: 'error', text: errorMessage(error) }); }
    users.reload();
  };

  return <>
    <form className="adm-filters" onSubmit={e => { e.preventDefault(); setFilters(draft); }}>
      <label className="adm-grow">Tìm tên / email / SĐT<input id="staff-search" value={draft.q} onChange={e => setDraft({ ...draft, q: e.target.value })}/></label>
      <label>Vai trò<select id="staff-role-filter" value={draft.role} onChange={e => setDraft({ ...draft, role: e.target.value })}>
        <option value="">Tất cả</option>{roles.data?.map(r => <option key={r.code} value={r.code}>{r.name}</option>)}</select></label>
      <label>Trạng thái<select id="staff-status-filter" value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value })}>
        <option value="">Tất cả</option><option value="active">Hoạt động</option><option value="locked">Đã khóa</option></select></label>
      <label>Phạm vi<select id="staff-scope" value={draft.scope} onChange={e => setDraft({ ...draft, scope: e.target.value })}>
        <option value="staff">Nhân viên</option><option value="all">Tất cả tài khoản</option></select></label>
      <button className="adm-btn adm-btn-primary" id="staff-filter-apply">Lọc</button>
      <button type="button" className="adm-btn" id="staff-new" onClick={() => { setFlash(null); setCreating(true); }}>+ Cấp tài khoản</button>
    </form>
    {flash && <Notice kind={flash.kind} id="staff-flash">{flash.text}
      {flash.mail && <div className="acc-mail" id="staff-demo-mail"><b>📧 {flash.mail.note}</b><span>Gửi tới: {flash.mail.to}</span>
        <span>Mã thiết lập mật khẩu: <code id="staff-setup-code">{flash.mail.code}</code> (hết hạn {dateTime(flash.mail.expiresAt)}). Nhân viên vào “Quên mật khẩu → Tôi đã có mã” để đặt mật khẩu.</span></div>}
    </Notice>}
    {creating && <StaffForm roles={staffRoles} onCancel={() => setCreating(false)} onCreated={(text, mail) => { setCreating(false); setFlash({ kind: 'success', text, mail }); users.reload(); }}/>}
    {confirm && <div className="adm-confirm" role="dialog" aria-modal="true" aria-labelledby="confirm-title" id="staff-confirm">
      <h3 id="confirm-title">{confirm.isActive ? 'Khóa' : 'Mở khóa'} tài khoản?</h3>
      <p><b>{confirm.fullName}</b> ({confirm.email}) · {confirm.roleName} · đang {confirm.isActive ? 'hoạt động' : 'bị khóa'}</p>
      {confirm.isActive && <p>Tài khoản sẽ bị đăng xuất khỏi mọi thiết bị và không thể đăng nhập cho đến khi được mở khóa.</p>}
      <div className="adm-form-actions"><button className="adm-btn adm-btn-danger" id="staff-confirm-yes" onClick={() => toggle(confirm)}>Xác nhận</button>
        <button className="adm-btn" onClick={() => setConfirm(null)}>Hủy</button></div>
    </div>}
    <LoadState loading={users.loading} error={users.error} reload={users.reload}/>
    {users.data && !users.loading && <section className="adm-panel">
      {users.data.data.length ? <div className="adm-scroll"><table className="adm-table" id="staff-table"><thead><tr><th>Họ tên</th><th>Email</th><th>Vai trò</th><th>Trạng thái</th><th>Đăng nhập gần nhất</th><th></th></tr></thead>
        <tbody>{users.data.data.map(u => <tr key={u.id} className={u.isActive ? '' : 'adm-row-off'}>
          <td>{u.fullName}{u.id === me?.id && <span className="adm-tag">Bạn</span>}</td><td>{u.email}</td>
          <td>{canAssign && u.id !== me?.id ? <select aria-label={`Vai trò của ${u.fullName}`} value={u.role} onChange={e => changeRole(u, e.target.value)}>
            {roles.data?.map(r => <option key={r.code} value={r.code}>{r.name}</option>)}</select> : u.roleName}</td>
          <td>{u.isActive ? <span className="adm-tag adm-tag-ok">Hoạt động</span> : <span className="adm-tag adm-tag-bad">Đã khóa</span>}</td>
          <td>{dateTime(u.lastLoginAt)}</td>
          <td>{u.id !== me?.id && <button className={`adm-btn ${u.isActive ? 'adm-btn-danger' : ''}`} id={`staff-toggle-${u.id}`} onClick={() => setConfirm(u)}>{u.isActive ? 'Khóa' : 'Mở khóa'}</button>}</td>
        </tr>)}</tbody></table></div> : <Empty>Không có tài khoản phù hợp.</Empty>}
    </section>}
  </>;
}

function StaffForm({ roles, onCancel, onCreated }: { roles: { code: string; name: string }[]; onCancel: () => void; onCreated: (text: string, mail?: DemoMail) => void }) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<{ fullName: string; email: string; phone: string; roleCode: string } | null>(null);
  // Giữ dữ liệu đã nhập khi quay lại form (sau lỗi từ server hoặc bấm "Quay lại sửa") — sửa lỗi B007.
  const [draft, setDraft] = useState({ fullName: '', email: '', phone: '', roleCode: '' });
  const [busy, setBusy] = useState(false);
  const review = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const body = { fullName: String(f.get('fullName') ?? ''), email: String(f.get('email') ?? ''), phone: String(f.get('phone') ?? ''), roleCode: String(f.get('roleCode') ?? '') };
    const missing: FieldErrors = {};
    if (!body.fullName.trim()) missing.fullName = 'Vui lòng nhập họ tên.';
    if (!body.email.trim()) missing.email = 'Vui lòng nhập email công việc.';
    if (!body.roleCode) missing.roleCode = 'Vui lòng chọn vai trò.';
    setDraft(body); setErrors(missing); setMessage('');
    if (!Object.keys(missing).length) setPreview(body);   // UC08 bước 5: hiển thị nội dung để xác nhận
  };
  const save = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      const result = await createStaff(preview);
      onCreated(result.message ?? 'Đã cấp tài khoản.', result.data.demoMail);
    } catch (error) {
      const parsed = toFieldErrors(error); setErrors(parsed.fields); setMessage(parsed.message); setPreview(null);
    } finally { setBusy(false); }
  };
  return <section className="adm-panel adm-form-panel" id="staff-form">
    <h2>Cấp tài khoản nhân viên</h2>
    {message && <Notice kind="error">{message}</Notice>}
    {preview ? <div id="staff-preview">
      <p>Xác nhận cấp tài khoản:</p>
      <dl className="adm-dl"><dt>Họ tên</dt><dd>{preview.fullName}</dd><dt>Email công việc</dt><dd>{preview.email}</dd><dt>SĐT</dt><dd>{preview.phone || '—'}</dd>
        <dt>Vai trò</dt><dd>{roles.find(r => r.code === preview.roleCode)?.name}</dd></dl>
      <div className="adm-form-actions"><button className="adm-btn adm-btn-primary" id="staff-create-confirm" disabled={busy} onClick={save}>{busy ? 'Đang lưu...' : 'Xác nhận cấp tài khoản'}</button>
        <button className="adm-btn" onClick={() => setPreview(null)}>Quay lại sửa</button></div>
    </div> : <form onSubmit={review} noValidate className="adm-form-grid">
      <Field label="Họ và tên" name="fullName" id="staff-fullname" defaultValue={draft.fullName} error={errors.fullName} required/>
      <Field label="Email công việc" name="email" id="staff-email" type="email" defaultValue={draft.email} error={errors.email} required/>
      <Field label="Số điện thoại" name="phone" id="staff-phone" defaultValue={draft.phone} error={errors.phone}/>
      <label className={`acc-field ${errors.roleCode ? 'has-error' : ''}`}><span>Vai trò *</span>
        <select name="roleCode" id="staff-role" defaultValue={draft.roleCode}><option value="" disabled>Chọn vai trò</option>{roles.map(r => <option key={r.code} value={r.code}>{r.name}</option>)}</select>
        {errors.roleCode && <small className="acc-error" role="alert">{errors.roleCode}</small>}</label>
      <div className="adm-form-actions"><button className="adm-btn adm-btn-primary" id="staff-review">Tiếp tục</button><button type="button" className="adm-btn" onClick={onCancel}>Hủy</button></div>
    </form>}
  </section>;
}
