import { catalogAdminPath } from './CatalogSection';
import { categorySection } from './categorySection';
import { brandSection } from './brandSection';
import { productSection } from './productSection';
import './catalog-admin.css';

const sections = [...categorySection, ...brandSection, ...productSection];

export function CatalogAdminPage({ path }: { path: string }) {
  const section = path.replace(/\/$/, '') === catalogAdminPath
    ? sections[0]
    : sections.find(item => `${catalogAdminPath}/${item.resource}` === path.replace(/\/$/, ''));
  return (
    <div className="catalog-admin">
      <header className="ca-header">
        <div className="ca-container ca-header-inner">
          <a className="ca-wordmark" href={catalogAdminPath}>TechStore <span>Quản trị</span></a>
          <a className="ca-store-link" href="/">Về cửa hàng</a>
        </div>
      </header>
      <div className="ca-container ca-shell">
        <nav className="ca-nav" aria-label="Quản lý catalog">
          <span>Catalog</span>
          {sections.map(item => (
            <a key={item.resource} href={`${catalogAdminPath}/${item.resource}`}
              aria-current={section === item ? 'page' : undefined}>{item.label}</a>
          ))}
        </nav>
        <main className="ca-content">
          <h1>{section?.title ?? 'Quản lý catalog'}</h1>
          {section ? <section.Content /> : <p className="ca-state">Trang quản trị này hiện chưa khả dụng.</p>}
        </main>
      </div>
    </div>
  );
}
