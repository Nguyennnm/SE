import { useEffect, useRef, useState } from 'react';
import { fetchMe, logout } from '../../services/authApi';
import { useSessionUser } from './ui';
import { catalogFeatures } from '../admin/catalogFeatures';
import { inventoryFeatures } from '../admin/inventoryFeatures';

const ADMIN_PERMISSIONS = [
  'reports:view',
  'customers:read',
  'inventory:read',
  'inventory:alerts:read',
  'inventory:alerts:manage',
  'inventory:adjust:request',
  'inventory:adjust:approve',
  'inventory:adjust:apply',
  'users:manage',
  'roles:manage',
  ...catalogFeatures.flatMap(feature => feature.permissions),
  ...inventoryFeatures.flatMap(feature => feature.permissions),
];

/** Nút tài khoản trên thanh đầu trang: Đăng nhập / tên người dùng + menu (Hồ sơ, Quản trị, Đăng xuất). */
export function AccountMenu({ onLoggedOut }: { onLoggedOut?: () => void }) {
  const user = useSessionUser();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // Kiểm tra phiên còn hiệu lực khi mở trang (phiên có thể bị thu hồi ở nơi khác).
  useEffect(() => { if (user) fetchMe().catch(() => undefined); }, [user?.id]);
  useEffect(() => {
    const close = (event: MouseEvent) => { if (box.current && !box.current.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);

  if (!user) {
    return <a className="account-button" id="header-login" href="#/dang-nhap">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>
      <span>Đăng nhập</span>
    </a>;
  }

  const canAdmin = user.isStaff && ADMIN_PERMISSIONS.some(p => user.permissions.includes(p));
  const signOut = async () => {
    setOpen(false);
    await logout();
    onLoggedOut?.();
    window.location.hash = '#/dang-nhap';
  };

  return <div className="account-menu" ref={box}>
    <button className="account-button" id="header-account" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)}>
      <span className="account-avatar" aria-hidden="true">{user.fullName.trim().split(' ').pop()?.[0]?.toUpperCase() ?? 'U'}</span>
      <span className="account-name" id="header-user-name">{user.fullName}</span>
    </button>
    {open && <div className="account-dropdown" role="menu">
      <div className="account-dropdown-head"><b>{user.fullName}</b><small>{user.email} · {user.roleName}</small></div>
      <a role="menuitem" href="#/ho-so" id="menu-profile" onClick={() => setOpen(false)}>Hồ sơ cá nhân</a>
      <a role="menuitem" href="#/don-hang" id="menu-orders" onClick={() => setOpen(false)}>Đơn hàng của tôi</a>
      <a role="menuitem" href="#/lich-su-mua-hang" id="menu-purchase-history" onClick={() => setOpen(false)}>Lịch sử mua hàng</a>
      <a role="menuitem" href="#/ho-so/doi-mat-khau" id="menu-change-password" onClick={() => setOpen(false)}>Đổi mật khẩu</a>
      {canAdmin && <a role="menuitem" href="#/admin" id="menu-admin" onClick={() => setOpen(false)}>Trang quản trị</a>}
      <button role="menuitem" id="menu-logout" onClick={signOut}>Đăng xuất</button>
    </div>}
  </div>;
}
