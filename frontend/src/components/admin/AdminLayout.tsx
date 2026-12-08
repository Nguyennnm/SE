import type { ComponentType } from 'react';
import { logout } from '../../services/authApi';
import { hasPermission } from '../../services/session';
import { useSessionUser } from '../account/ui';
import { DashboardSection } from './DashboardSection';
import { SalesReportSection, ProductReportSection, InventoryReportSection, OrderStatusSection } from './ReportSections';
import { InventoryMovementSection } from './InventoryMovementSection';
import { InventoryAlertsSection } from './InventoryAlertsSection';
import { InventoryAdjustmentsSection } from './InventoryAdjustmentsSection';
import { CustomersSection } from './CustomersSection';
import { StaffSection } from './StaffSection';
import { RolesSection } from './RolesSection';
import '../account/account.css';

interface Section { path: string; label: string; title: string; uc: string; permissions: string[]; Content: ComponentType }

// Trang quản trị: #/admin/<path>. Mỗi mục chỉ hiện với người có quyền tương ứng (RBAC).
const sections: Section[] = [
  { path: 'tong-quan', label: 'Tổng quan', title: 'Bảng điều khiển kinh doanh', uc: 'UC48', permissions: ['reports:view'], Content: DashboardSection },
  { path: 'doanh-thu', label: 'Doanh thu', title: 'Báo cáo bán hàng và doanh thu', uc: 'UC49', permissions: ['reports:view'], Content: SalesReportSection },
  { path: 'san-pham', label: 'Doanh số sản phẩm', title: 'Báo cáo doanh số sản phẩm', uc: 'UC50', permissions: ['reports:view'], Content: ProductReportSection },
  { path: 'ton-kho', label: 'Tồn kho', title: 'Theo dõi mức tồn kho', uc: 'UC33 · UC51', permissions: ['reports:view', 'inventory:read'], Content: InventoryReportSection },
  { path: 'lich-su-kho', label: 'Lịch sử kho', title: 'Lịch sử biến động kho', uc: 'UC36', permissions: ['inventory:history'], Content: InventoryMovementSection },
  { path: 'canh-bao-kho', label: 'Cảnh báo tồn', title: 'Cấu hình và cảnh báo sắp hết hàng', uc: 'UC37', permissions: ['inventory:alerts:read', 'inventory:alerts:manage'], Content: InventoryAlertsSection },
  { path: 'dieu-chinh-ton', label: 'Điều chỉnh tồn', title: 'Yêu cầu và phê duyệt điều chỉnh tồn kho', uc: 'UC39', permissions: ['inventory:adjust:request', 'inventory:adjust:approve', 'inventory:adjust:apply'], Content: InventoryAdjustmentsSection },
  { path: 'trang-thai-don', label: 'Trạng thái đơn', title: 'Báo cáo trạng thái đơn hàng', uc: 'UC52', permissions: ['reports:view'], Content: OrderStatusSection },
  { path: 'khach-hang', label: 'Khách hàng', title: 'Hồ sơ khách hàng', uc: 'UC44–UC45', permissions: ['customers:read'], Content: CustomersSection },
  { path: 'tai-khoan', label: 'Tài khoản nhân viên', title: 'Quản lý tài khoản nhân viên', uc: 'UC08', permissions: ['users:manage'], Content: StaffSection },
  { path: 'vai-tro', label: 'Vai trò & quyền', title: 'Quản lý vai trò và quyền hạn', uc: 'UC07', permissions: ['roles:manage'], Content: RolesSection },
];

export function AdminPage({ hash }: { hash: string }) {
  const user = useSessionUser();
  if (!user) {
    window.location.hash = '#/dang-nhap?thong-bao=het-phien';
    return null;
  }
  const allowed = sections.filter(section => hasPermission(user, ...section.permissions));
  const path = hash.replace(/^#\/admin\/?/, '').split('?')[0];
  const current = path ? sections.find(section => section.path === path) : allowed[0];
  const permitted = current && allowed.includes(current);

  return <div className="adm">
    <header className="adm-top"><div className="adm-top-inner">
      <a className="logo" href="#"><span className="logo-symbol">t<span>•</span></span>TechStore<span className="logo-period">.</span></a>
      <span className="adm-area">Quản trị</span>
      <span className="adm-user" id="admin-user">{user.fullName} · {user.roleName}</span>
      <a href="#">Về cửa hàng</a>
      <button className="adm-logout" id="admin-logout" onClick={async () => { await logout(); window.location.hash = '#/dang-nhap'; }}>Đăng xuất</button>
    </div></header>
    <div className="adm-layout">
      <nav className="adm-nav" aria-label="Chức năng quản trị">
        {allowed.map(section => <a key={section.path} id={`nav-${section.path}`} href={`#/admin/${section.path}`} aria-current={section === current ? 'page' : undefined}>{section.label}</a>)}
        {!allowed.length && <p className="adm-muted">Tài khoản chưa được cấp chức năng quản trị.</p>}
      </nav>
      <main className="adm-content">
        {current && permitted ? <>
          <div className="adm-heading"><h1>{current.title}</h1><span className="adm-uc">{current.uc}</span></div>
          <current.Content/>
        </> : <div className="acc-notice acc-notice-error" role="alert" id="admin-forbidden">
          Bạn không có quyền truy cập chức năng này. Vui lòng liên hệ quản trị viên nếu cần cấp quyền.
        </div>}
      </main>
    </div>
  </div>;
}
