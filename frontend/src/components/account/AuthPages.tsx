import { useEffect, useState, type FormEvent } from 'react';
import { changePassword, fetchMe, forgotPassword, login, register, resetPassword, updateProfile, type DemoMail } from '../../services/authApi';
import { AccountShell, Field, Notice, PasswordField, toFieldErrors, useSessionUser, type FieldErrors } from './ui';

const value = (form: HTMLFormElement, name: string) => String(new FormData(form).get(name) ?? '');
const go = (hash: string) => { window.location.hash = hash; };

// ---------------- UC02 — Đăng nhập ----------------
export function LoginPage() {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const notice = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('thong-bao');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const email = value(form, 'email').trim();
    const password = value(form, 'password');
    const missing: FieldErrors = {};
    if (!email) missing.email = 'Vui lòng nhập email.';
    if (!password) missing.password = 'Vui lòng nhập mật khẩu.';
    setErrors(missing); setMessage('');
    if (Object.keys(missing).length) return;
    setBusy(true);
    try {
      const result = await login(email, password);
      const merged = result.cartMerge?.mergedSkus.length ?? 0;
      sessionStorage.setItem('techstore-login-toast', merged
        ? `Xin chào ${result.user.fullName}! Đã gộp ${merged} sản phẩm từ giỏ khách vào giỏ của bạn.`
        : `Xin chào ${result.user.fullName}!`);
      // Chuyển đến trang phù hợp với vai trò (UC02 bước 7)
      go(result.user.isStaff ? '#/admin' : '');
    } catch (error) {
      const parsed = toFieldErrors(error);
      setErrors(parsed.fields); setMessage(parsed.message);
    } finally { setBusy(false); }
  };

  return <AccountShell>
    <section className="acc-card" aria-labelledby="login-title">
      <h1 id="login-title">Đăng nhập</h1>
      <p className="acc-sub">Đăng nhập để mua sắm, theo dõi đơn hàng và giữ giỏ hàng trên mọi thiết bị.</p>
      {notice === 'dang-ky' && <Notice kind="success">Đăng ký thành công. Vui lòng đăng nhập để tiếp tục.</Notice>}
      {notice === 'dat-lai' && <Notice kind="success">Đặt lại mật khẩu thành công. Vui lòng đăng nhập bằng mật khẩu mới.</Notice>}
      {notice === 'het-phien' && <Notice kind="warning">Phiên đăng nhập đã kết thúc. Vui lòng đăng nhập lại.</Notice>}
      {message && <Notice kind="error" id="login-error">{message}</Notice>}
      <form onSubmit={submit} noValidate>
        <Field label="Email" name="email" id="login-email" type="email" autoComplete="email" error={errors.email} required/>
        <PasswordField label="Mật khẩu" name="password" id="login-password" autoComplete="current-password" error={errors.password} required/>
        <div className="acc-row-between"><a href="#/quen-mat-khau" id="link-forgot">Quên mật khẩu?</a></div>
        <button className="acc-primary" id="login-submit" disabled={busy}>{busy ? 'Đang đăng nhập...' : 'Đăng nhập'}</button>
      </form>
      <p className="acc-foot">Chưa có tài khoản? <a href="#/dang-ky" id="link-register">Đăng ký ngay</a></p>
      <details className="acc-demo"><summary>Tài khoản demo (mật khẩu Demo@1234)</summary>
        <ul><li>admin@techstore.vn — Quản trị viên</li><li>quanly@techstore.vn — Quản lý cửa hàng</li>
          <li>banhang@techstore.vn — Nhân viên bán hàng</li><li>kho@techstore.vn — Nhân viên kho</li><li>khachhang@techstore.vn — Khách hàng</li></ul>
      </details>
    </section>
  </AccountShell>;
}

// ---------------- UC01 — Đăng ký ----------------
export function RegisterPage() {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const body = {
      fullName: value(form, 'fullName'), email: value(form, 'email'), phone: value(form, 'phone'),
      password: value(form, 'password'), confirmPassword: value(form, 'confirmPassword'),
    };
    const missing: FieldErrors = {};
    if (!body.fullName.trim()) missing.fullName = 'Vui lòng nhập họ tên.';
    if (!body.email.trim()) missing.email = 'Vui lòng nhập email.';
    if (!body.phone.trim()) missing.phone = 'Vui lòng nhập số điện thoại.';
    if (!body.password) missing.password = 'Vui lòng nhập mật khẩu.';
    else if (body.password !== body.confirmPassword) missing.confirmPassword = 'Mật khẩu xác nhận không khớp.';
    setErrors(missing); setMessage('');
    if (Object.keys(missing).length) return;
    setBusy(true);
    try {
      await register(body);
      go('#/dang-nhap?thong-bao=dang-ky');
    } catch (error) {
      const parsed = toFieldErrors(error);
      setErrors(parsed.fields); setMessage(parsed.message);
    } finally { setBusy(false); }
  };

  return <AccountShell>
    <section className="acc-card" aria-labelledby="register-title">
      <h1 id="register-title">Tạo tài khoản</h1>
      <p className="acc-sub">Tài khoản khách hàng giúp bạn đặt hàng nhanh và theo dõi đơn.</p>
      {message && <Notice kind="error" id="register-error">{message}</Notice>}
      {(errors.email?.includes('đã được đăng ký')) && <Notice kind="info">Bạn đã có tài khoản? <a href="#/dang-nhap">Đăng nhập</a> hoặc <a href="#/quen-mat-khau">khôi phục mật khẩu</a>.</Notice>}
      <form onSubmit={submit} noValidate>
        <Field label="Họ và tên" name="fullName" id="register-fullname" autoComplete="name" error={errors.fullName} required/>
        <Field label="Email" name="email" id="register-email" type="email" autoComplete="email" error={errors.email} required/>
        <Field label="Số điện thoại" name="phone" id="register-phone" type="tel" autoComplete="tel" placeholder="0912345678" error={errors.phone} required/>
        <PasswordField label="Mật khẩu" name="password" id="register-password" autoComplete="new-password" error={errors.password} hint="Ít nhất 8 ký tự, có cả chữ và số." required/>
        <PasswordField label="Xác nhận mật khẩu" name="confirmPassword" id="register-confirm" autoComplete="new-password" error={errors.confirmPassword} required/>
        <button className="acc-primary" id="register-submit" disabled={busy}>{busy ? 'Đang tạo tài khoản...' : 'Đăng ký'}</button>
      </form>
      <p className="acc-foot">Đã có tài khoản? <a href="#/dang-nhap">Đăng nhập</a></p>
    </section>
  </AccountShell>;
}

// ---------------- UC05 — Quên / đặt lại mật khẩu (mô phỏng email) ----------------
export function ForgotPasswordPage() {
  const [step, setStep] = useState<'email' | 'reset'>('email');
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [info, setInfo] = useState('');
  const [mail, setMail] = useState<DemoMail | null>(null);
  const [busy, setBusy] = useState(false);

  const request = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = value(event.currentTarget, 'email').trim();
    setErrors({}); setMessage('');
    if (!typed) { setErrors({ email: 'Vui lòng nhập email.' }); return; }
    setBusy(true);
    try {
      const result = await forgotPassword(typed);
      setEmail(typed); setInfo(result.message); setMail(result.demoMail ?? null); setStep('reset');
    } catch (error) {
      const parsed = toFieldErrors(error); setErrors(parsed.fields); setMessage(parsed.message);
    } finally { setBusy(false); }
  };

  const reset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setErrors({}); setMessage('');
    setBusy(true);
    try {
      await resetPassword({ email: value(form, 'email') || email, code: value(form, 'code'), newPassword: value(form, 'newPassword'), confirmPassword: value(form, 'confirmPassword') });
      go('#/dang-nhap?thong-bao=dat-lai');
    } catch (error) {
      const parsed = toFieldErrors(error); setErrors(parsed.fields); setMessage(parsed.message);
    } finally { setBusy(false); }
  };

  return <AccountShell>
    <section className="acc-card" aria-labelledby="forgot-title">
      <h1 id="forgot-title">Khôi phục mật khẩu</h1>
      {step === 'email' ? <>
        <p className="acc-sub">Nhập email đã đăng ký. Hệ thống gửi mã xác minh 6 số (hiệu lực 15 phút).</p>
        {message && <Notice kind="error">{message}</Notice>}
        <form onSubmit={request} noValidate>
          <Field label="Email đã đăng ký" name="email" id="forgot-email" type="email" autoComplete="email" error={errors.email} required/>
          <button className="acc-primary" id="forgot-submit" disabled={busy}>{busy ? 'Đang gửi...' : 'Gửi mã xác minh'}</button>
        </form>
        <p className="acc-foot"><button type="button" className="acc-link" id="forgot-have-code" onClick={() => { setInfo(''); setMail(null); setStep('reset'); }}>Tôi đã có mã (nhân viên mới nhận mã thiết lập)</button></p>
      </> : <>
        {info && <Notice kind="success" id="forgot-info">{info}</Notice>}
        {mail && <div className="acc-mail" id="demo-mail" aria-label="Email mô phỏng">
          <b>📧 {mail.note}</b>
          <span>Gửi tới: {mail.to}</span>
          <span>Mã xác minh: <code id="demo-reset-code">{mail.code}</code> · hết hạn {new Date(mail.expiresAt).toLocaleTimeString('vi-VN')}</span>
        </div>}
        {message && <Notice kind="error" id="reset-error">{message}</Notice>}
        <form onSubmit={reset} noValidate>
          {!email && <Field label="Email" name="email" id="reset-email" type="email" error={errors.email} required/>}
          <Field label="Mã xác minh (6 số)" name="code" id="reset-code" inputMode="numeric" maxLength={6} error={errors.code} required/>
          <PasswordField label="Mật khẩu mới" name="newPassword" id="reset-password" autoComplete="new-password" error={errors.newPassword} hint="Ít nhất 8 ký tự, có cả chữ và số." required/>
          <PasswordField label="Xác nhận mật khẩu mới" name="confirmPassword" id="reset-confirm" autoComplete="new-password" error={errors.confirmPassword} required/>
          <button className="acc-primary" id="reset-submit" disabled={busy}>{busy ? 'Đang lưu...' : 'Đặt lại mật khẩu'}</button>
        </form>
        <p className="acc-foot"><button type="button" className="acc-link" onClick={() => { setStep('email'); setMail(null); setEmail(''); }}>Gửi lại mã mới</button></p>
      </>}
      <p className="acc-foot"><a href="#/dang-nhap">← Quay lại đăng nhập</a></p>
    </section>
  </AccountShell>;
}

// ---------------- UC04 + UC06 — Hồ sơ cá nhân và đổi mật khẩu ----------------
export function ProfilePage() {
  const user = useSessionUser();
  const [tab, setTab] = useState<'profile' | 'password'>(window.location.hash.includes('doi-mat-khau') ? 'password' : 'profile');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { fetchMe().catch(() => undefined); }, []);
  useEffect(() => { if (!user) go('#/dang-nhap?thong-bao=het-phien'); }, [user]);
  if (!user) return null;

  const reset = () => { setErrors({}); setMessage(''); setSuccess(''); };
  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    reset(); setBusy(true);
    try {
      const result = await updateProfile({ fullName: value(form, 'fullName'), email: value(form, 'email'), phone: value(form, 'phone'), address: value(form, 'address') });
      setSuccess(result.message ?? 'Đã cập nhật hồ sơ.');
    } catch (error) {
      const parsed = toFieldErrors(error); setErrors(parsed.fields); setMessage(parsed.message);
    } finally { setBusy(false); }
  };
  const savePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    reset(); setBusy(true);
    try {
      setSuccess(await changePassword({ currentPassword: value(form, 'currentPassword'), newPassword: value(form, 'newPassword'), confirmPassword: value(form, 'confirmPassword') }));
      form.reset();
    } catch (error) {
      const parsed = toFieldErrors(error); setErrors(parsed.fields); setMessage(parsed.message);
    } finally { setBusy(false); }
  };

  return <AccountShell>
    <section className="acc-card acc-card-wide" aria-labelledby="profile-title">
      <h1 id="profile-title">Tài khoản của tôi</h1>
      <p className="acc-sub">{user.fullName} · <span className="acc-badge">{user.roleName}</span></p>
      <div className="acc-tabs" role="tablist">
        <button role="tab" id="tab-profile" aria-selected={tab === 'profile'} onClick={() => { reset(); setTab('profile'); }}>Hồ sơ cá nhân</button>
        <button role="tab" id="tab-password" aria-selected={tab === 'password'} onClick={() => { reset(); setTab('password'); }}>Đổi mật khẩu</button>
      </div>
      {success && <Notice kind="success" id="profile-success">{success}</Notice>}
      {message && <Notice kind="error" id="profile-error">{message}</Notice>}
      {tab === 'profile' ? <form key="profile" onSubmit={saveProfile} noValidate>
        <Field label="Họ và tên" name="fullName" id="profile-fullname" defaultValue={user.fullName} error={errors.fullName} required/>
        <Field label="Email" name="email" id="profile-email" type="email" defaultValue={user.email} error={errors.email} required/>
        <Field label="Số điện thoại" name="phone" id="profile-phone" type="tel" defaultValue={user.phone ?? ''} error={errors.phone}/>
        <Field label="Địa chỉ giao hàng" name="address" id="profile-address" defaultValue={user.address ?? ''} error={errors.address}/>
        <button className="acc-primary" id="profile-submit" disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu thay đổi'}</button>
      </form> : <form key="password" onSubmit={savePassword} noValidate>
        <PasswordField label="Mật khẩu hiện tại" name="currentPassword" id="password-current" autoComplete="current-password" error={errors.currentPassword} required/>
        <PasswordField label="Mật khẩu mới" name="newPassword" id="password-new" autoComplete="new-password" error={errors.newPassword} hint="Ít nhất 8 ký tự, có cả chữ và số." required/>
        <PasswordField label="Xác nhận mật khẩu mới" name="confirmPassword" id="password-confirm" autoComplete="new-password" error={errors.confirmPassword} required/>
        <button className="acc-primary" id="password-submit" disabled={busy}>{busy ? 'Đang lưu...' : 'Đổi mật khẩu'}</button>
      </form>}
    </section>
  </AccountShell>;
}
