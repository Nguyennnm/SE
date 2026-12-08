import { useEffect, useState } from 'react';
import App from './App';
import { ForgotPasswordPage, LoginPage, ProfilePage, RegisterPage } from './components/account/AuthPages';
import { AdminPage } from './components/admin/AdminLayout';

function legacyAdminHash() {
  const path = window.location.pathname.replace(/\/$/, '');
  return /^\/admin\/(catalog|inventory)(\/[^/]+)?$/.test(path) ? `#${path}${window.location.search}` : '';
}

// Chuyển trang bằng hash (#/...) giống các trang có sẵn (#/san-pham/..., #/gio-hang).
//   #/dang-nhap  #/dang-ky  #/quen-mat-khau  #/ho-so  #/admin/...  → trang tài khoản / quản trị
//   còn lại → cửa hàng (App)
export default function Root() {
  const [hash, setHash] = useState(() => window.location.hash || legacyAdminHash());
  useEffect(() => {
    const legacy = legacyAdminHash();
    if (legacy) {
      const current = window.location.hash || legacy;
      window.history.replaceState(window.history.state, '', `/${current}`);
      setHash(current);
    }
    const onHash = () => { setHash(window.location.hash); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [hash.split('?')[0]]);

  if (hash.startsWith('#/dang-nhap')) return <LoginPage key={hash}/>;
  if (hash.startsWith('#/dang-ky')) return <RegisterPage/>;
  if (hash.startsWith('#/quen-mat-khau')) return <ForgotPasswordPage/>;
  if (hash.startsWith('#/ho-so')) return <ProfilePage key={hash}/>;
  if (hash.startsWith('#/admin')) return <AdminPage hash={hash}/>;
  return <App/>;
}
