import { inventoryBase } from './InventorySection';
import { LoadState } from './InventoryControls';
import { useInventory } from './inventoryApi';
import { stockSections } from './stockSection';
import { historySections } from './historySection';
import { alertsSections } from './alertsSection';
import { adjustmentSections } from './adjustmentsSection';
import './inventory.css';

const sections = [...stockSections, ...historySections, ...alertsSections, ...adjustmentSections];

export function InventoryPage({ path }: { path: string }) {
  const access = useInventory<{ data: { permissions: string[] } }>('/access');
  const permissions = access.data?.data.permissions ?? [];
  const allowed = sections.filter(section => section.permissions.some(permission => permissions.includes(permission)));
  const pathname = path.replace(/\/$/, '');
  const section = pathname === inventoryBase ? allowed[0] : allowed.find(item => `${inventoryBase}/${item.path}` === pathname);
  return <div className="warehouse">
    <header className="wh-header"><div className="wh-container">
      <a className="wh-brand" href={inventoryBase}>TechStore <span>Quản lý kho</span></a>
      <a href="/">Về cửa hàng</a>
    </div></header>
    <div className="wh-container wh-layout">
      <nav className="wh-nav" aria-label="Chức năng kho">
        {allowed.map(item => <a key={item.path} href={`${inventoryBase}/${item.path}`}
          aria-current={section === item ? 'page' : undefined}>{item.label}</a>)}
      </nav>
      <main className="wh-content">
        <h1>{section?.title ?? 'Quản lý kho'}</h1>
        <LoadState {...access} />
        {access.data && (section ? <section.Content permissions={permissions} availableSections={allowed.map(item => item.path)} />
          : <p className="wh-state">Chức năng này chưa khả dụng với quyền hiện tại.</p>)}
      </main>
    </div>
  </div>;
}
