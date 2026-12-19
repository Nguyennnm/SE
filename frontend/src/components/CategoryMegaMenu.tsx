import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getBrands, getTechnicalFilters, type Category, type FacetGroup, type SpecKey } from '../services/productApi';
import { Icon } from './Icon';
import './category-mega-menu.css';

export type CategoryShortcut =
  | { kind: 'brand'; value: string }
  | { kind: 'spec'; key: SpecKey; value: string }
  | { kind: 'price'; minimum: number; maximum: number | null };

interface Props {
  categories: Category[];
  categorySource: string;
  selectedCode: string;
  priceCeiling: number | null;
  onRetryCategories: () => void;
  onSelect: (category: Category | null, shortcut?: CategoryShortcut) => void;
}

interface CategoryFilters { brands: string[]; facets: FacetGroup[] }
interface CachedFilters { data: CategoryFilters; expiresAt: number }
type MenuData = { code: string; data?: CategoryFilters; error?: string };
const cacheDuration = 60_000;
const visibleOptions = 7;

const categoryIcons: Record<string, string> = {
  laptop: 'laptop', phone: 'phone', tablet: 'tablet', pc: 'monitor', desktop: 'monitor',
  monitor: 'monitor', component: 'cpu', components: 'cpu', audio: 'headphones',
};
const facetColumns: (SpecKey | 'brand' | 'price')[][] = [
  ['brand'], ['usage', 'price', 'os'], ['cpu', 'ram', 'storage'], ['screenSize', 'screenTech', 'refreshRate'],
];
const priceBands = [
  { label: 'Dưới 15 triệu', minimum: 0, maximum: 15_000_000 },
  { label: '15 – 20 triệu', minimum: 15_000_000, maximum: 20_000_000 },
  { label: '20 – 25 triệu', minimum: 20_000_000, maximum: 25_000_000 },
  { label: '25 – 30 triệu', minimum: 25_000_000, maximum: 30_000_000 },
  { label: 'Từ 30 triệu', minimum: 30_000_000, maximum: null },
];

function MenuGroup({ title, options }: { title: string; options: ReactNode[] }) {
  if (!options.length) return null;
  return <section className="mega-group">
    <h3>{title}</h3>
    <div className="mega-options">{options.slice(0, visibleOptions)}</div>
    {options.length > visibleOptions && <details className="mega-more">
      <summary>Xem thêm ({options.length - visibleOptions})</summary>
      <div className="mega-options">{options.slice(visibleOptions)}</div>
    </details>}
  </section>;
}

export function CategoryMegaMenu({ categories, categorySource, selectedCode, priceCeiling, onRetryCategories, onSelect }: Props) {
  const [mode, setMode] = useState<'hover' | 'click' | null>(null);
  const [previewCode, setPreviewCode] = useState('');
  const [resource, setResource] = useState<MenuData>();
  const [retry, setRetry] = useState(0);
  const cache = useRef(new Map<string, CachedFilters>());
  const nav = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const open = mode !== null;
  const active = categories.find(category => category.code === previewCode)
    ?? categories.find(category => category.code === selectedCode) ?? categories[0];
  const activeCode = active?.code;

  useEffect(() => {
    if (!open || !activeCode) return;
    const cached = cache.current.get(activeCode);
    if (cached && cached.expiresAt > Date.now()) {
      setResource({ code: activeCode, data: cached.data });
      return;
    }
    const controller = new AbortController();
    setResource({ code: activeCode });
    Promise.all([getBrands(controller.signal, activeCode), getTechnicalFilters(activeCode, controller.signal)])
      .then(([brands, facets]) => {
        if (controller.signal.aborted) return;
        const data = { brands, facets };
        cache.current.set(activeCode, { data, expiresAt: Date.now() + cacheDuration });
        setResource({ code: activeCode, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResource({ code: activeCode, error: 'Không tải được danh mục này.' });
      });
    return () => controller.abort();
  }, [open, activeCode, retry]);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!nav.current?.contains(event.target as Node)) setMode(null);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  function preview(code?: string) {
    setPreviewCode(code ?? selectedCode);
    setMode(current => current ?? 'hover');
  }

  function select(category: Category | null, shortcut?: CategoryShortcut) {
    setMode(null);
    onSelect(category, shortcut);
  }

  const current = resource?.code === activeCode ? resource : undefined;
  const filters = current?.data;
  const groups = active && filters ? facetColumns.map(column => column.flatMap(key => {
    if (key === 'brand') return filters.brands.length ? [<MenuGroup key={key} title="Thương hiệu" options={filters.brands.map(brand =>
      <button type="button" key={brand} onClick={() => select(active, { kind: 'brand', value: brand })}>{brand}</button>)}/>] : [];
    if (key === 'price') return priceCeiling !== null && priceCeiling > 0 ? [<MenuGroup key={key} title="Phân khúc giá" options={priceBands
      .filter(band => band.minimum < priceCeiling)
      .map(band => <button type="button" key={band.label} onClick={() => select(active, { kind: 'price', minimum: band.minimum,
        maximum: band.maximum !== null && band.maximum < priceCeiling ? band.maximum : null })}>{band.label}</button>)}/>] : [];
    const facet = filters.facets.find(group => group.key === key);
    if (!facet) return [];
    const options = facet.options.length > visibleOptions
      ? [...facet.options].sort((left, right) => right.count - left.count)
      : facet.options;
    return [<MenuGroup key={facet.key} title={facet.label} options={options.map(option =>
      <button type="button" key={option.value} onClick={() => select(active, { kind: 'spec', key: facet.key, value: option.value })}>{option.label}</button>)}/>];
  })) : [];

  return <nav className="category-nav mega-nav" aria-label="Danh mục" ref={nav}
    onPointerLeave={() => {
      if (mode === 'hover' && !nav.current?.querySelector('.mega-panel')?.contains(document.activeElement)) setMode(null);
    }}
    onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) setMode(null); }}
    onKeyDown={event => {
      if (event.key === 'Escape' && open) { event.preventDefault(); setMode(null); trigger.current?.focus(); }
    }}>
    <div className="container mega-nav-row">
      <button ref={trigger} type="button" className="mega-trigger" aria-expanded={open} aria-controls="category-mega-panel"
        onPointerEnter={event => { if (event.pointerType === 'mouse' && !open) preview(); }}
        onClick={() => { if (mode === 'click') setMode(null); else { if (!open) setPreviewCode(selectedCode); setMode('click'); } }}>
        <Icon name="menu" size={18} /><span>Danh mục sản phẩm</span><Icon name="down" size={15} />
      </button>
      <div className="mega-quick-links">
        <button type="button" aria-current={selectedCode === 'Tất cả' ? 'page' : undefined} onClick={() => select(null)}>Tất cả</button>
        {categories.map(category => <button type="button" key={category.code} aria-current={selectedCode === category.code ? 'page' : undefined}
          onPointerEnter={event => { if (event.pointerType === 'mouse') preview(category.code); }}
          onClick={() => select(category)}>{category.name}</button>)}
      </div>
      <a className="mega-promotion" href="#/khuyen-mai" onClick={() => setMode(null)}><Icon name="tag" size={16} />Khuyến mãi</a>
      <span className="mega-service"><Icon name="shield" size={16} /> An tâm chọn công nghệ</span>
    </div>
    {open && <div className="container mega-panel" id="category-mega-panel">
      <div className="mega-rail">
        <p>Danh mục sản phẩm</p>
        {categories.map(category => <button type="button" key={category.code} aria-pressed={activeCode === category.code}
          aria-controls="mega-category-details" className="mega-category"
          onPointerEnter={event => { if (event.pointerType === 'mouse') setPreviewCode(category.code); }}
          onClick={() => { setPreviewCode(category.code); setMode('click'); }}>
          <Icon name={categoryIcons[category.code] ?? 'box'} size={19} /><span>{category.name}</span><Icon name="chevron" size={15} />
        </button>)}
        <button type="button" className="mega-all" onClick={() => select(null)}>Xem tất cả sản phẩm <Icon name="arrow" size={15} /></button>
      </div>
      <div className="mega-details" id="mega-category-details" aria-busy={Boolean(active && !filters && !current?.error)}>
        <div className="mega-details-heading">
          <h2>{active?.name ?? 'Danh mục sản phẩm'}</h2>
          {active && <button type="button" className="mega-view-all" onClick={() => select(active)}>Xem tất cả {active.name}<Icon name="arrow" size={15} /></button>}
          <button type="button" className="mega-close" aria-label="Đóng danh mục" onClick={() => { setMode(null); trigger.current?.focus(); }}><Icon name="close" size={19} /></button>
        </div>
        {!active ? categorySource === '' ? <p className="mega-state" role="status">Đang tải danh mục…</p>
          : categorySource === 'unavailable' ? <div className="mega-state" role="alert"><p>Không tải được danh mục.</p>
            <button type="button" onClick={onRetryCategories}>Thử lại</button></div>
          : <p className="mega-state">Chưa có danh mục sản phẩm.</p>
          : current?.error ? <div className="mega-state" role="alert">
          <p>{current.error}</p><button type="button" onClick={() => setRetry(value => value + 1)}>Thử lại</button>
        </div> : !filters ? <p className="mega-state" role="status"><span className="loading-spinner" />Đang tải bộ lọc…</p>
          : !filters.brands.length && !filters.facets.length ? <p className="mega-state">Chưa có sản phẩm trong danh mục này.</p>
          : <div className="mega-groups" key={active.code}>
            {groups.map((column, index) => column.length > 0 && <div className="mega-column" key={index}>{column}</div>)}
          </div>}
      </div>
    </div>}
  </nav>;
}
