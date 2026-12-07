import { useState, type FormEvent } from 'react';
import { createRole, deleteRole, listPermissions, listRoles, updateRole, type Role } from '../../services/adminApi';
import { errorMessage } from '../../services/apiClient';
import { Field, Notice, toFieldErrors, type FieldErrors } from '../account/ui';
import { LoadState, useLoad } from './shared';

// UC07 — Quản lý vai trò và quyền hạn
export function RolesSection() {
  const roles = useLoad(listRoles, []);
  const permissions = useLoad(listPermissions, []);
  const [editing, setEditing] = useState<Role | 'new' | null>(null);
  const [flash, setFlash] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const remove = async (role: Role) => {
    if (!window.confirm(`Xóa vai trò “${role.name}”?`)) return;
    try { await deleteRole(role.code); setFlash({ kind: 'success', text: `Đã xóa vai trò ${role.name}.` }); }
    catch (error) { setFlash({ kind: 'error', text: errorMessage(error) }); }
    roles.reload();
  };

  const groups = new Map<string, { code: string; name: string }[]>();
  permissions.data?.forEach(p => groups.set(p.group, [...(groups.get(p.group) ?? []), p]));

  return <>
    <div className="adm-filters"><button className="adm-btn adm-btn-primary" id="role-new" onClick={() => { setFlash(null); setEditing('new'); }}>+ Tạo vai trò</button>
      <span className="adm-muted">Gán vai trò cho từng tài khoản tại mục “Tài khoản nhân viên”.</span></div>
    {flash && <Notice kind={flash.kind} id="role-flash">{flash.text}</Notice>}
    {editing && permissions.data && <RoleForm role={editing === 'new' ? null : editing} groups={groups}
      onCancel={() => setEditing(null)} onSaved={text => { setEditing(null); setFlash({ kind: 'success', text }); roles.reload(); }}/>}
    <LoadState loading={roles.loading || permissions.loading} error={roles.error || permissions.error} reload={() => { roles.reload(); permissions.reload(); }}/>
    {roles.data && <section className="adm-panel"><table className="adm-table" id="role-table"><thead><tr><th>Vai trò</th><th>Mã</th><th className="num">Số tài khoản</th><th>Quyền</th><th></th></tr></thead>
      <tbody>{roles.data.map(r => <tr key={r.code}>
        <td><b>{r.name}</b>{r.isSystem && <span className="adm-tag">Mặc định</span>}<br/><small className="adm-muted">{r.description}</small></td>
        <td><code>{r.code}</code></td><td className="num">{r.userCount}</td>
        <td className="adm-perms">{r.permissions.length ? r.permissions.map(p => <span key={p} className="adm-tag">{p}</span>) : <span className="adm-muted">Không có quyền quản trị</span>}</td>
        <td className="adm-actions">{r.code !== 'admin' && <button className="adm-btn" id={`role-edit-${r.code}`} onClick={() => { setFlash(null); setEditing(r); }}>Sửa quyền</button>}
          {!r.isSystem && <button className="adm-btn adm-btn-danger" id={`role-delete-${r.code}`} onClick={() => remove(r)}>Xóa</button>}</td>
      </tr>)}</tbody></table></section>}
  </>;
}

function RoleForm({ role, groups, onCancel, onSaved }: { role: Role | null; groups: Map<string, { code: string; name: string }[]>; onCancel: () => void; onSaved: (text: string) => void }) {
  const [selected, setSelected] = useState<string[]>(role?.permissions ?? []);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const body = { name: String(f.get('name') ?? ''), description: String(f.get('description') ?? ''), permissions: selected };
    setErrors({}); setMessage(''); setBusy(true);
    try {
      const result = role ? await updateRole(role.code, body) : await createRole(body);
      onSaved(`${result.message ?? 'Đã lưu.'} (${result.data.name})`);
    } catch (error) {
      const parsed = toFieldErrors(error); setErrors(parsed.fields); setMessage(parsed.message);
    } finally { setBusy(false); }
  };
  const toggle = (code: string) => setSelected(old => old.includes(code) ? old.filter(c => c !== code) : [...old, code]);
  return <section className="adm-panel adm-form-panel" id="role-form">
    <h2>{role ? `Sửa vai trò: ${role.name}` : 'Tạo vai trò mới'}</h2>
    {message && <Notice kind="error" id="role-form-error">{message}</Notice>}
    <form onSubmit={submit} noValidate>
      <div className="adm-form-grid">
        <Field label="Tên vai trò" name="name" id="role-name" defaultValue={role?.name} error={errors.name} required/>
        <Field label="Mô tả" name="description" id="role-description" defaultValue={role?.description ?? ''} error={errors.description}/>
      </div>
      <fieldset className="adm-permissions"><legend>Quyền được phép</legend>
        {errors.permissions && <small className="acc-error" role="alert">{errors.permissions}</small>}
        <div className="adm-perm-grid">{[...groups.entries()].map(([group, items]) => <div key={group}><b>{group}</b>
          {items.map(p => <label key={p.code} className="adm-check" title={p.code}><input type="checkbox" id={`perm-${p.code.replace(/:/g, '-')}`} checked={selected.includes(p.code)} onChange={() => toggle(p.code)}/>{p.name}</label>)}
        </div>)}</div>
      </fieldset>
      <div className="adm-form-actions"><button className="adm-btn adm-btn-primary" id="role-save" disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu cấu hình'}</button>
        <button type="button" className="adm-btn" onClick={onCancel}>Hủy</button></div>
    </form>
  </section>;
}
