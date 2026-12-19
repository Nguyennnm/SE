import { useEffect, useState } from 'react';
import { fetchMe, logout } from '../../services/authApi';
import { hasPermission } from '../../services/session';
import { useSessionUser } from '../account/ui';
import { Icon } from '../Icon';
import { DashboardSection } from './DashboardSection';
import { SalesReportSection, ProductReportSection, InventoryReportSection, OrderStatusSection } from './ReportSections';
import { InventoryMovementSection } from './InventoryMovementSection';
import { InventoryAlertsSection } from './InventoryAlertsSection';
import { InventoryAdjustmentsSection } from './InventoryAdjustmentsSection';
import { CustomersSection } from './CustomersSection';
import { StaffSection } from './StaffSection';
import { RolesSection } from './RolesSection';
import type { AdminFeature } from './AdminFeature';
import { catalogFeatures } from './catalogFeatures';
import { inventoryFeatures } from './inventoryFeatures';
import '../account/account.css';
import './admin-workspace.css';

// Trang quản trị: #/admin/<path>. Mỗi mục chỉ hiện với người có quyền tương ứng (RBAC).
const sections: AdminFeature[] = [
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
  ...catalogFeatures,
  ...inventoryFeatures,
];

const navigation = [
  { label: 'Sản phẩm', paths: catalogFeatures.map(section => section.path) },
  { label: 'Kho hàng', paths: ['ton-kho', 'lich-su-kho', 'canh-bao-kho', 'dieu-chinh-ton', ...inventoryFeatures.map(section => section.path)] },
  { label: 'Báo cáo', paths: ['tong-quan', 'doanh-thu', 'san-pham', 'trang-thai-don'] },
  { label: 'Tài khoản', paths: ['khach-hang', 'tai-khoan', 'vai-tro'] },
];

const pageDisplay: Record<string, { icon: string; description?: string }> = {
  'catalog/categories': { icon: 'grid', description: 'Sắp xếp sản phẩm theo danh mục và cập nhật trạng thái sử dụng.' },
  'catalog/brands': { icon: 'tag', description: 'Quản lý thương hiệu dùng để phân loại sản phẩm trong cửa hàng.' },
  'catalog/products': { icon: 'box', description: 'Cập nhật thông tin, thông số kỹ thuật và trạng thái kinh doanh của sản phẩm.' },
  'ton-kho': { icon: 'box', description: 'Theo dõi tồn thực tế, số lượng giữ chỗ, tồn khả dụng và giá trị tồn kho theo từng SKU.' },
  'lich-su-kho': { icon: 'history', description: 'Tra cứu đầy đủ lịch sử nhập, xuất, giữ chỗ, kiểm kê và điều chỉnh tồn kho.' },
  'canh-bao-kho': { icon: 'bell', description: 'Phát hiện SKU sắp hết hàng, xử lý cảnh báo và cấu hình ngưỡng tồn tối thiểu theo SKU.' },
  'dieu-chinh-ton': { icon: 'filter', description: 'Tạo yêu cầu, phê duyệt 2 bước (4-eyes) và áp dụng điều chỉnh số lượng tồn kho theo phân quyền.' },
  'inventory/stock': { icon: 'box', description: 'Theo dõi tồn thực tế, số lượng giữ chỗ và tồn khả dụng theo SKU.' },
  'inventory/history': { icon: 'history', description: 'Tra cứu các giao dịch nhập, xuất và điều chỉnh tồn kho.' },
  'inventory/alerts': { icon: 'bell', description: 'Phát hiện SKU sắp hết hàng và đặt ngưỡng tồn tối thiểu.' },
  'inventory/adjustments': { icon: 'filter', description: 'Tạo yêu cầu, phê duyệt và áp dụng điều chỉnh tồn kho.' },
  'tong-quan': { icon: 'grid' }, 'doanh-thu': { icon: 'activity' }, 'san-pham': { icon: 'box' },
  'trang-thai-don': { icon: 'cart' },
  'khach-hang': { icon: 'users' }, 'tai-khoan': { icon: 'users' }, 'vai-tro': { icon: 'shield' },
};

export function AdminPage({ hash }: { hash: string }) {
  const user = useSessionUser();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    if (!user?.id) { window.location.hash = '#/dang-nhap?thong-bao=het-phien'; return; }
    void fetchMe().catch(() => undefined);
  }, [user?.id]);
  useEffect(() => { setMenuOpen(false); }, [hash]);
  if (!user) return null;
  const allowed = sections.filter(section => hasPermission(user, ...section.permissions));
  const [path, search = ''] = hash.replace(/^#\/admin\/?/, '').split('?', 2);
  const group = path === 'catalog' || path === 'inventory';
  const current = !path ? allowed[0] : group ? allowed.find(section => section.path.startsWith(`${path}/`))
    : sections.find(section => section.path === path);
  const permitted = current && allowed.includes(current);
  const currentGroup = navigation.find(group => current && group.paths.includes(current.path));
  const display = current && pageDisplay[current.path];
  const initials = user.fullName.trim().split(/\s+/).slice(-2).map(name => name.charAt(0)).join('').toUpperCase();

  return <div className="adm adm-workspace">
    <header className="adm-bar">
      <div className="adm-brand">
        <button className="adm-menu-toggle" type="button" aria-label={menuOpen ? 'Đóng menu' : 'Mở menu'}
          aria-expanded={menuOpen} aria-controls="admin-navigation" onClick={() => setMenuOpen(open => !open)}>
          <Icon name={menuOpen ? 'close' : 'menu'} />
        </button>
        <a href="#/admin" className="adm-brand-link"><span className="adm-brand-mark">t<span>.</span></span>
          <span>TechStore<small>Quản trị cửa hàng</small></span></a>
      </div>
      <div className="adm-utilities">
        <a className="adm-store-link" href="#" aria-label="Về cửa hàng"><Icon name="external" size={16} /><span>Về cửa hàng</span></a>
        <div className="adm-account" id="admin-user"><span className="adm-avatar" aria-hidden="true">{initials}</span>
          <span className="adm-account-text"><strong>{user.fullName}</strong><small>{user.roleName}</small></span></div>
        <button className="adm-sign-out" id="admin-logout" aria-label="Đăng xuất" title="Đăng xuất"
          onClick={async () => { await logout(); window.location.hash = '#/dang-nhap'; }}><Icon name="logout" size={18} /></button>
      </div>
    </header>
    <div className="adm-frame">
      <nav className="adm-sidebar" id="admin-navigation" data-open={menuOpen} aria-label="Chức năng quản trị">
        {navigation.map(({ label, paths }) => {
          const visible = allowed.filter(section => paths.includes(section.path));
          return visible.length > 0 && <div className="adm-nav-group" key={label}>
            <p>{label}</p>
            {visible.map(section => <a key={section.path} id={`nav-${section.path}`} href={`#/admin/${section.path}`}
              aria-current={section === current ? 'page' : undefined} onClick={() => setMenuOpen(false)}>
              <Icon name={pageDisplay[section.path]?.icon ?? 'list'} size={18} /><span>{section.label}</span>
            </a>)}
          </div>;
        })}
        {!allowed.length && <p className="adm-muted">Tài khoản chưa được cấp chức năng quản trị.</p>}
      </nav>
      <main className="adm-content">
        {current && permitted ? <>
          <div className="adm-page-heading">
            <p className="adm-breadcrumb">Quản trị <Icon name="chevron" size={13} /> <span>{currentGroup?.label}</span></p>
            <div className="adm-page-title"><h1>{current.title}</h1><span className="adm-uc">{current.uc}</span></div>
            {display?.description && <p className="adm-page-description">{display.description}</p>}
          </div>
          <current.Content key={current.path} permissions={user.permissions} allowedPaths={allowed.map(section => section.path)} search={search}/>
        </> : <div className="acc-notice acc-notice-error" role="alert" id="admin-forbidden">
          Bạn không có quyền truy cập chức năng này. Vui lòng liên hệ quản trị viên nếu cần cấp quyền.
        </div>}
      </main>
    </div>
  </div>;
}
