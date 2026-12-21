import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { searchProducts, getCategories, getBrands, getTechnicalFilters, getPriceRange, getDataSource, specKeys, type SpecSelection, type SpecKey, type FacetGroup, type SearchParams, type Product, type Category } from './services/productApi';
import { addCartItem, getCart } from './services/cartApi';
import { ApiError } from './services/apiClient';
import { ProductPage } from './components/ProductPage';
import { CartPage } from './components/CartPage';
import { ProductCard } from './components/ProductCard';
import { SearchBox } from './components/SearchBox';
import { TechnicalFilters } from './components/TechnicalFilters';
import { PriceFilter } from './components/PriceFilter';
import { CategoryMegaMenu, type CategoryShortcut } from './components/CategoryMegaMenu';
import { Icon } from './components/Icon';
import { ProductArt } from './components/ProductArt';
import { HomePage } from './components/HomePage';
import { AccountMenu } from './components/account/AccountMenu';
import { ChatWidget } from './components/chat/ChatWidget';
import { ProductComparisonPanel, type CompareSelection } from './components/ProductComparisonPanel';
import { getAuthToken, getCartToken, onSessionChange } from './services/session';
import { clearRecentlyViewed, getRecentlyViewed, recordRecentlyViewed } from './utils/recentlyViewed';


const money = (n: number | null) => n == null ? 'Chưa có giá' : new Intl.NumberFormat('vi-VN').format(n) + '₫';
const pageSize = 6;
const catalogHash = '#/tim-kiem';
type CartFlyer = { id: number; left: number; top: number; dx: number; dy: number };

// Đường dẫn trang chi tiết: #/san-pham/<id>?sku=<sku>
type ProductRoute = { productId: string; sku?: string } | null;
const parseRoute = (): ProductRoute => {
  const match = (typeof window === 'undefined' ? '' : window.location.hash).match(/^#\/san-pham\/([^?]+)(?:\?sku=(.+))?$/);
  return match ? { productId: decodeURIComponent(match[1]), sku: match[2] ? decodeURIComponent(match[2]) : undefined } : null;
};
const routeHash = (id: string, sku?: string) => `#/san-pham/${encodeURIComponent(id)}${sku ? `?sku=${encodeURIComponent(sku)}` : ''}`;

export default function App() {
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('Tất cả');
  const [brands, setBrands] = useState<string[]>([]);
  const [minPrice, setMinPrice] = useState(0);
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const [priceCeiling, setPriceCeiling] = useState<number | null>(null);
  const [priceRangeLoaded, setPriceRangeLoaded] = useState(false);
  const [inStock, setInStock] = useState(false);
  const [sort, setSort] = useState('best_selling');
  const [page, setPage] = useState(1);
  const [view, setView] = useState('grid');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [recentlyViewed, setRecentlyViewed] = useState<Product[]>(() => getRecentlyViewed());
  const [route, setRoute] = useState<ProductRoute>(parseRoute);
  const [cartOpen, setCartOpen] = useState(() => window.location.hash === '#/gio-hang');
  const [catalogOpen, setCatalogOpen] = useState(() => window.location.hash === catalogHash);
  const [cartToken] = useState(getCartToken);
  const authToken = useSyncExternalStore(onSessionChange, getAuthToken, () => null);
  const [cartCount, setCartCount] = useState(0);
  const [cartRefresh, setCartRefresh] = useState(0);
  const [comparison, setComparison] = useState<CompareSelection[]>([]);
  const [toast, setToast] = useState('');
  const [cartFlyer, setCartFlyer] = useState<CartFlyer | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flySequence = useRef(0);
  const cartButtonRef = useRef<HTMLButtonElement>(null);
  const openedFromList = useRef(false);
  const resultsRef = useRef<HTMLElement>(null);
  const scrollFromMenu = useRef(false);

  const [items, setItems] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  // Tăng mỗi lần bấm Tìm kiếm để tải lại kể cả khi từ khóa không đổi (bug B002).
  const [searchNonce, setSearchNonce] = useState(0);
  const [categoryOptions, setCategoryOptions] = useState<Category[]>([]);
  const [brandOptions, setBrandOptions] = useState<string[]>([]);
  const [source, setSource] = useState('');
  const [specs, setSpecs] = useState<SpecSelection>({});
  const [facetGroups, setFacetGroups] = useState<FacetGroup[]>([]);
  const [facetLoading, setFacetLoading] = useState(true);
  const [facetError, setFacetError] = useState('');
  const categories = ['Tất cả', ...categoryOptions.map(c => c.name)];
  const categoryCode = categoryOptions.find(c => c.name === category)?.code ?? category;
  const maxPriceActive = maxPrice !== null && (priceCeiling === null || maxPrice < priceCeiling);
  const priceFilterActive = minPrice > 0 || maxPriceActive;
  const selectedMaxPrice = maxPrice ?? priceCeiling;
  const criteria: SearchParams = { ...specs, q: query, category: categoryCode, brands, minPrice: minPrice > 0 ? minPrice : undefined, maxPrice: maxPriceActive ? maxPrice : undefined, inStock, sort, page, limit: pageSize };
  const criteriaKey = JSON.stringify(criteria);
  const currentPage = page;
  const visible = items;

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([getCategories(controller.signal), getDataSource(controller.signal), getPriceRange(controller.signal)])
      .then(([cats, dataSource, priceRange]) => {
        if (controller.signal.aborted) return;
        setCategoryOptions(cats); setSource(dataSource); setPriceCeiling(priceRange.max); setPriceRangeLoaded(true);
        setMinPrice(old => priceRange.max === null ? 0 : Math.min(old, priceRange.max));
        setMaxPrice(old => old !== null && priceRange.max !== null && old < priceRange.max ? old : null);
      })
      .catch(() => { if (!controller.signal.aborted) setSource('unavailable'); });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => {
    if (!catalogOpen) return;
    const controller = new AbortController();
    setFacetLoading(true); setFacetError(''); setBrandOptions([]); setFacetGroups([]);
    Promise.all([getBrands(controller.signal, categoryCode), getTechnicalFilters(categoryCode, controller.signal)])
      .then(([availableBrands, groups]) => { if (!controller.signal.aborted) { setBrandOptions(availableBrands); setFacetGroups(groups); } })
      .catch(() => { if (!controller.signal.aborted) setFacetError('Không tải được bộ lọc.'); })
      .finally(() => { if (!controller.signal.aborted) setFacetLoading(false); });
    return () => controller.abort();
  }, [categoryCode, retry, catalogOpen]);

  useEffect(() => {
    if (!catalogOpen) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setItems([]);
    searchProducts(JSON.parse(criteriaKey), controller.signal).then(result => {
      if (controller.signal.aborted) return;
      if (page > Math.max(1, result.pagination.totalPages)) { setPage(1); return; }
      setItems(result.items); setTotal(result.pagination.total); setPages(Math.max(1, result.pagination.totalPages));
    }).catch(err => {
      if (!controller.signal.aborted) { setError(err instanceof Error ? err.message : 'Không tải được sản phẩm.'); setTotal(0); }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [criteriaKey, retry, searchNonce, catalogOpen]);

  useEffect(() => {
    const onHash = () => {
      const nextRoute = parseRoute();
      const nextCart = window.location.hash === '#/gio-hang';
      setRoute(nextRoute); setCartOpen(nextCart);
      if (!nextRoute && !nextCart) {
        const nextCatalog = window.location.hash === catalogHash;
        setCatalogOpen(nextCatalog);
        if (!nextCatalog) { reset(); setQuery(''); setDraft(''); }
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => () => {
    clearTimeout(toastTimer.current);
    clearTimeout(flyTimer.current);
  }, []);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 32);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    if (!route && !cartOpen && scrollFromMenu.current) {
      scrollFromMenu.current = false;
      resultsRef.current?.querySelector('h2')?.focus({ preventScroll: true });
      resultsRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }
  }, [route, cartOpen, searchNonce]);
  const showToast = useCallback((message: string) => { setToast(message); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(''), 3500); }, []);
  const onChatCartChange = useCallback((count: number) => {
    setCartCount(count);
    setCartRefresh(value => value + 1);
  }, []);
  const flyToCart = useCallback((source?: HTMLElement) => {
    const target = cartButtonRef.current;
    if (!source || !target) return;
    const from = source.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    const left = from.left + from.width / 2 - 14;
    const top = from.top + from.height / 2 - 14;
    setCartFlyer({
      id: ++flySequence.current,
      left,
      top,
      dx: to.left + to.width / 2 - (left + 14),
      dy: to.top + to.height / 2 - (top + 14),
    });
    clearTimeout(flyTimer.current);
    flyTimer.current = setTimeout(() => setCartFlyer(null), 800);
  }, []);
  // Lời chào sau khi đăng nhập (kèm thông báo gộp giỏ khách nếu có).
  useEffect(() => {
    const message = window.sessionStorage.getItem('techstore-login-toast');
    if (message) { window.sessionStorage.removeItem('techstore-login-toast'); showToast(message); }
  }, [showToast]);
  useEffect(() => {
    const controller = new AbortController();
    setCartCount(0);
    getCart(cartToken, controller.signal)
      .then(cart => { if (!controller.signal.aborted) setCartCount(cart.itemCount); })
      .catch(error => {
        if (!controller.signal.aborted) showToast(error instanceof Error ? error.message : 'Không tải được số lượng giỏ hàng.');
      });
    return () => controller.abort();
  }, [authToken, cartToken, showToast]);
  const removeComparison = (sku: string) => setComparison(current => current.filter(item => item.sku !== sku));
  const toggleComparison = (product: Product) => {
    const sku = product.selectedSku;
    if (!sku) return;
    if (comparison.some(item => item.sku === sku)) removeComparison(sku);
    else if (comparison.length < 2) setComparison([...comparison, { sku, label: product.variantName ?? product.name }]);
    else showToast('Bỏ một phiên bản để chọn phiên bản khác.');
  };
  const openDetail = (id: string, sku?: string) => {
    openedFromList.current = route === null || openedFromList.current;
    window.location.hash = routeHash(id, sku);
    setCartOpen(false);
    setRoute({ productId: id, sku });
  };
  const closeDetail = () => {
    if (openedFromList.current && window.history.length > 1) window.history.back();
    else window.location.hash = '';
    openedFromList.current = false;
    setCartOpen(false);
    setRoute(null);
  };
  const openCart = () => {
    openedFromList.current = false;
    window.location.hash = '#/gio-hang';
    setRoute(null);
    setCartOpen(true);
  };
  const exitToList = () => {
    openedFromList.current = false;
    if (route || cartOpen) window.history.replaceState(null, '', catalogHash);
    else if (window.location.hash !== catalogHash) window.location.hash = catalogHash;
    setCatalogOpen(true);
    setRoute(null);
    setCartOpen(false);
  };
  const closeCart = () => {
    exitToList();
  };
  const changeDetailSku = (sku: string) => {
    if (!route) return;
    window.history.replaceState(null, '', routeHash(route.productId, sku));
    setRoute({ productId: route.productId, sku });
  };
  const addToCart = async (product: Product, quantity: number, buyNow: boolean, source?: HTMLElement) => {
    if (!product.selectedSku) { showToast('Không xác định được SKU của sản phẩm.'); return; }
    try {
      const cart = await addCartItem(cartToken, product.selectedSku, quantity);
      setCartCount(cart.itemCount);
      flyToCart(source);
      showToast(`Đã thêm ${quantity} × ${product.variantName ?? product.name} vào giỏ hàng.`);
      if (buyNow) openCart();
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : error instanceof Error ? error.message : 'Không thể thêm sản phẩm vào giỏ.');
    }
  };
  const reset = () => { setSpecs({}); setCategory('Tất cả'); setBrands([]); setMinPrice(0); setMaxPrice(null); setInStock(false); setPage(1); };
  const changePrice = (minimum: number, maximum: number | null) => {
    setMinPrice(minimum);
    setMaxPrice(maximum !== null && priceCeiling !== null && maximum >= priceCeiling ? null : maximum);
    setPage(1);
  };
  const changeCategory = (value: string) => {
    setCategory(value); setBrands([]); setSpecs({}); setPage(1);
    if (value !== category) { setBrandOptions([]); setFacetGroups([]); }
  };
  const toggleSpec = (key: SpecKey, value: string) => { setSpecs(old => ({ ...old, [key]: old[key]?.includes(value) ? old[key]!.filter(v => v !== value) : [...(old[key] ?? []), value] })); setPage(1); };
  const search = (value: string) => {
    if (!catalogOpen || route || cartOpen) exitToList();
    setQuery(value.trim());
    setDraft(value);
    setPage(1);
    setSearchNonce(n => n + 1);
  };
  const selectSuggestedProduct = (product: Product) => {
    setDraft(product.variantName ?? product.name);
    openDetail(product.id, product.selectedSku ?? product.variants[0]?.sku);
  };
  const goToPage = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), pages);
    setPage(clamped);
    try { resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch { /* jsdom */ }
  };
  const goHome = (e?: { preventDefault(): void }) => {
    e?.preventDefault();
    reset();
    setQuery(''); setDraft('');
    openedFromList.current = false;
    setCatalogOpen(false); setRoute(null); setCartOpen(false);
    if (window.location.hash) window.location.hash = '';
    else window.scrollTo(0, 0);
  };
  const browseFromHome = (nextCategory?: Category) => {
    reset(); changeCategory(nextCategory?.name ?? 'Tất cả'); search('');
  };
  const selectFromMenu = (nextCategory: Category | null, shortcut?: CategoryShortcut) => {
    reset();
    changeCategory(nextCategory?.name ?? 'Tất cả');
    if (shortcut?.kind === 'brand') setBrands([shortcut.value]);
    if (shortcut?.kind === 'spec') setSpecs({ [shortcut.key]: [shortcut.value] });
    if (shortcut?.kind === 'price') changePrice(shortcut.minimum, shortcut.maximum);
    scrollFromMenu.current = true;
    search('');
  };
  const handleProductViewed = useCallback((product: Product) => {
    setRecentlyViewed(recordRecentlyViewed(product));
  }, []);
  const handleClearRecentlyViewed = useCallback(() => {
    setRecentlyViewed(clearRecentlyViewed());
  }, []);
  const filterCount = brands.length + Number(category !== 'Tất cả') + Number(priceFilterActive) + Number(inStock) + specKeys.reduce((sum, key) => sum + (specs[key]?.length ?? 0), 0);
  const priceLabel = minPrice > 0
    ? `${money(minPrice)}${maxPriceActive ? ` – ${money(maxPrice)}` : ' trở lên'}`
    : `Đến ${money(maxPrice)}`;

  return <div className={`store${!route && !cartOpen && !catalogOpen ? ' home-store' : ''}`}>
    <div className="announcement"><span>Thiết bị tốt. Lựa chọn thông minh.</span></div>
    <div className={`sticky-header-shell${scrolled ? ' is-scrolled' : ''}`}>
      <header className="store-header"><div className="header-inner">
        <a className="logo" href="#" onClick={goHome}><span className="logo-symbol">t<span>•</span></span>TechStore<span className="logo-period">.</span></a>
        <SearchBox value={draft} onChange={setDraft} onSearch={search} onSelectProduct={selectSuggestedProduct} onClear={route ? () => setDraft('') : undefined} criteria={criteria}/>
        <button ref={cartButtonRef} className={`cart-nav-button ${cartOpen ? 'is-active' : ''}`} aria-label={`Mở giỏ hàng, ${cartCount} sản phẩm`} aria-current={cartOpen ? 'page' : undefined} onClick={openCart}><Icon name="cart"/><span>Giỏ hàng</span><b key={cartCount}>{cartCount}</b></button>
        <AccountMenu/>
      </div></header>
      <CategoryMegaMenu categories={categoryOptions} categorySource={source} selectedCode={categoryCode} priceCeiling={priceCeiling}
        onRetryCategories={() => { setSource(''); setRetry(value => value + 1); }} onSelect={selectFromMenu}/>
    </div>
    <main className={`container ${cartOpen ? 'cart-main' : ''}`}>
      {route ? <ProductPage productId={route.productId} sku={route.sku} onSkuChange={changeDetailSku} onOpenProduct={openDetail} onBack={closeDetail} onCategory={name => { exitToList(); reset(); changeCategory(name); search(''); }} onAddToCart={addToCart} onViewed={handleProductViewed} onCompare={toggleComparison} comparedSkus={comparison.map(item => item.sku)}/> : cartOpen ? <CartPage key={authToken ?? cartToken} token={cartToken} refreshKey={cartRefresh} onCountChange={setCartCount} onContinueShopping={closeCart} onOpenProduct={openDetail}/> : !catalogOpen ?
        <HomePage categories={categoryOptions} categorySource={source} priceCeiling={priceCeiling}
          recentlyViewed={recentlyViewed} onClearRecentlyViewed={handleClearRecentlyViewed}
          onBrowse={browseFromHome}
          onSelectShortcut={selectFromMenu}
          onOpenProduct={product => openDetail(product.id, product.selectedSku ?? product.variants[0]?.sku)}
          onAddToCart={(product, source) => addToCart(product, 1, false, source)}
          onNotify={showToast}
          onRetryCategories={() => { setSource(''); setRetry(value => value + 1); }}/>
        : <>
      <div className="breadcrumb"><a href="#" onClick={goHome}>Trang chủ</a><Icon name="chevron" size={12}/><span>{category === 'Tất cả' ? 'Danh sách sản phẩm' : category}</span></div>
      <section className="campaign"><div className="campaign-copy"><span className="campaign-label"><span/> TECHNOLOGY FOR EVERYDAY</span><h1>Công nghệ đúng gu.<br/><span>Hiệu năng đúng nhu cầu.</span></h1><p>Từ góc học tập đến bàn làm việc, tìm thiết bị dành riêng cho bạn.</p><button onClick={() => { reset(); search(''); }}>Khám phá bộ sưu tập <Icon name="arrow" size={17}/></button></div><div className="campaign-art"><span className="orbit orbit-one"/><span className="orbit orbit-two"/><ProductArt color="#79a7f2" name="Laptop"/><div className="floating-tag"><Icon name="spark" size={16}/><span>Cho mọi ý tưởng lớn</span></div></div><span className="campaign-index">01 / EVERYDAY ESSENTIALS</span></section>
      <section ref={resultsRef} className="search-results" aria-labelledby="results-title">
        <div className="results-heading"><div><div className="section-label">KHÁM PHÁ & LỰA CHỌN</div><h2 id="results-title" tabIndex={-1}>{query ? <>Kết quả cho “<span>{query}</span>”</> : category === 'Tất cả' ? 'Khám phá sản phẩm' : category}{!error && <span className="result-count">{total}</span>}</h2><p>Tìm thiết bị phù hợp, theo cách của bạn.</p></div></div>
        <div className="catalog-layout">
          <aside className={`filter-panel ${filtersOpen ? 'mobile-open' : ''}`} aria-label="Bộ lọc sản phẩm"><div className="filter-title"><h3><Icon name="filter" size={18}/>Bộ lọc</h3><button onClick={reset}>Xóa tất cả</button></div>
            <fieldset><legend>Danh mục</legend>{categories.map(c => <label className="filter-choice" key={c}><input type="radio" name="category" checked={category === c} onChange={() => changeCategory(c)}/><span>{c}</span></label>)}</fieldset>
            <PriceFilter ceiling={priceCeiling} minimum={minPrice} selected={selectedMaxPrice} loaded={priceRangeLoaded} onChange={changePrice}/>
            <fieldset><legend>Thương hiệu</legend><div className="brand-choices">{brandOptions.map(brand => <label className="filter-choice" key={brand}><input type="checkbox" checked={brands.includes(brand)} onChange={() => { setBrands(old => old.includes(brand) ? old.filter(x => x !== brand) : [...old, brand]); setPage(1); }}/><span>{brand}</span></label>)}</div></fieldset>
            {facetLoading && <p className="facet-status" role="status">Đang tải thông số...</p>}
            {facetError && <p className="facet-status" role="alert">{facetError} <button onClick={() => setRetry(n => n + 1)}>Thử lại</button></p>}
            <TechnicalFilters groups={facetGroups} selected={specs} onChange={toggleSpec}/>
            <label className="stock-toggle"><input type="checkbox" checked={inStock} onChange={e => { setInStock(e.target.checked); setPage(1); }}/><span>Chỉ xem sản phẩm còn hàng</span></label>
            <div className="filter-footer"><Icon name="shield" size={22}/><p>Chọn công nghệ tốt.<br/><b>An tâm từng lựa chọn.</b></p></div>
          </aside>
          <div className="results-body"><div className="results-toolbar"><span className="desktop-result-label">{error ? 'Chưa tải được kết quả' : <>Tìm thấy <b>{total} phiên bản</b> phù hợp</>}</span><button className="mobile-filter-button" onClick={() => setFiltersOpen(!filtersOpen)} aria-expanded={filtersOpen}><Icon name="filter" size={17}/>Bộ lọc {filterCount > 0 && `(${filterCount})`}</button><div className="toolbar-right"><label>Sắp xếp:<select aria-label="Sắp xếp sản phẩm" value={sort} onChange={e => { setSort(e.target.value); setPage(1); }}><option value="best_selling">Bán chạy (30 ngày)</option><option value="asc">Giá thấp đến cao</option><option value="desc">Giá cao đến thấp</option></select></label><div className="view-toggle"><button aria-label="Hiển thị dạng lưới" aria-pressed={view === 'grid'} onClick={() => setView('grid')}><Icon name="grid" size={17}/></button><button aria-label="Hiển thị dạng danh sách" aria-pressed={view === 'list'} onClick={() => setView('list')}><Icon name="list" size={18}/></button></div></div></div>
            {filterCount > 0 && <div className="active-filters">{specKeys.flatMap(key => (specs[key] ?? []).map(value => <button key={`${key}-${value}`} onClick={() => toggleSpec(key, value)}>{facetGroups.find(g => g.key === key)?.label}: {facetGroups.find(g => g.key === key)?.options.find(o => o.value === value)?.label ?? value}<Icon name="close" size={12}/></button>))}{category !== 'Tất cả' && <button onClick={() => changeCategory('Tất cả')}>{category}<Icon name="close" size={12}/></button>}{brands.map(b => <button key={b} onClick={() => { setBrands(brands.filter(x => x !== b)); setPage(1); }}>{b}<Icon name="close" size={12}/></button>)}{priceFilterActive && <button onClick={() => changePrice(0, null)}>{priceLabel}<Icon name="close" size={12}/></button>}{inStock && <button onClick={() => { setInStock(false); setPage(1); }}>Còn hàng<Icon name="close" size={12}/></button>}</div>}
            <div aria-live="polite" className="sr-only">{error ? 'Chưa tải được kết quả tìm kiếm.' : `Có ${total} phiên bản phù hợp.`}</div>
            {loading ? <div className="no-results" role="status"><span className="loading-spinner"/><p>Đang tìm sản phẩm...</p></div> : error ? <div className="no-results" role="alert"><Icon name="return" size={30}/><h3>Chưa tải được sản phẩm</h3><p>{error}</p><button className="primary-btn" onClick={() => setRetry(n => n + 1)}>Thử lại</button></div> : visible.length ? <div className={`product-results ${view === 'list' ? 'list-view' : ''}`}>{visible.map(p => <ProductCard key={`${p.id}:${p.selectedSku ?? p.id}`} product={p} onCompare={() => toggleComparison(p)} compared={comparison.some(item => item.sku === p.selectedSku)} onDetail={() => openDetail(p.id, p.variants[0]?.sku ?? p.selectedSku)} onAddToCart={source => addToCart(p, 1, false, source)}/>)}</div> : <div className="no-results"><div><Icon name="search" size={34}/></div><h3>Chưa tìm thấy sản phẩm phù hợp</h3><p>Thử từ khóa ngắn hơn hoặc bỏ bớt bộ lọc để có thêm lựa chọn.</p><button className="primary-btn" onClick={() => { reset(); search(''); }}>Xem tất cả sản phẩm<Icon name="arrow" size={16}/></button></div>}
            {!loading && !error && total > 0 && <div className="pagination"><span>Hiển thị {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, total)} trong {total} phiên bản</span><div><button disabled={currentPage === 1} aria-label="Trang trước" onClick={() => goToPage(currentPage - 1)}><Icon name="chevron" size={15} style={{ transform: 'rotate(180deg)' }}/></button>{Array.from(new Set([1, ...Array.from({ length: 3 }, (_, i) => currentPage - 1 + i).filter(n => n > 1 && n < pages), pages])).sort((a, b) => a - b).map((n, i, all) => <span className="page-entry" key={n}>{i > 0 && n - all[i - 1] > 1 && <span className="page-gap">…</span>}<button aria-label={`Trang ${n}`} aria-current={currentPage === n ? 'page' : undefined} onClick={() => goToPage(n)}>{n}</button></span>)}<button disabled={currentPage === pages} aria-label="Trang sau" onClick={() => goToPage(currentPage + 1)}><Icon name="chevron" size={15}/></button></div></div>}
          </div>
        </div>
      </section>
      </>}
      {!cartOpen && <section className="service-strip">{[['shield', 'Chính hãng 100%', 'An tâm về nguồn gốc'], ['truck', 'Giao hàng nhanh', 'Đồng hành mọi nơi'], ['return', 'Đổi trả thuận tiện', 'Hỗ trợ theo chính sách'], ['headphones', 'Tư vấn tận tâm', 'Lựa chọn cùng chuyên gia']].map(([icon, title, text]) => <div key={icon}><Icon name={icon} size={25}/><span><b>{title}</b><small>{text}</small></span></div>)}</section>}
    </main>
    {!cartOpen && <footer className="site-footer container"><div><a href="#" className="footer-logo" onClick={goHome}>TechStore<span>.</span></a><p>Chọn công nghệ tốt, sống tiện nghi hơn.</p></div><small>© 2026 TechStore</small></footer>}
    {toast && <div className="toast" role="status"><Icon name="cart" size={18}/>{toast}</div>}
    {cartFlyer && <span key={cartFlyer.id} className="cart-flyer" aria-hidden="true"
      style={{
        left: cartFlyer.left,
        top: cartFlyer.top,
        '--fly-x': `${cartFlyer.dx}px`,
        '--fly-y': `${cartFlyer.dy}px`,
      } as CSSProperties}
      onAnimationEnd={() => setCartFlyer(null)}><Icon name="cart" size={18}/></span>}
    <ProductComparisonPanel selection={comparison} onRemove={removeComparison} />
    <ChatWidget cartToken={cartToken} onCartChange={onChatCartChange} />
  </div>;
}
