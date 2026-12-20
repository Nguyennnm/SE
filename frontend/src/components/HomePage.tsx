import { useCallback, useEffect, useMemo, useState } from 'react';
import { searchProducts, type Category, type Product, type SearchParams } from '../services/productApi';
import { getActivePromotions, type Promotion } from '../services/promotionApi';
import { categoryIcons, fetchCategoryFilters, priceBands, type CategoryFilterData } from '../utils/categoryFilters';
import { Icon } from './Icon';
import { HomeCategorySidebar } from './HomeCategorySidebar';
import { HomeBrandShowcase } from './HomeBrandShowcase';
import { HomeVoucherCard } from './HomeVoucherCard';
import type { CategoryShortcut } from './CategoryMegaMenu';
import { ProductCard } from './ProductCard';
import { ProductCarousel } from './ProductCarousel';
import { ProductImage } from './ProductImage';
import './homepage.css';

interface Props {
  categories: Category[];
  categorySource: string;
  priceCeiling: number | null;
  saved: string[];
  recentlyViewed: Product[];
  onClearRecentlyViewed: () => void;
  onBrowse: (category?: Category) => void;
  onSelectShortcut: (category: Category | null, shortcut?: CategoryShortcut) => void;
  onOpenProduct: (product: Product) => void;
  onToggleSaved: (id: string) => void;
  onAddToCart: (product: Product, source: HTMLElement) => Promise<void>;
  onNotify?: (message: string) => void;
  onRetryCategories: () => void;
}

const money = (amount: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
const promotionLabel = (promotion: Promotion) => promotion.discountType === 'percent'
  ? `Giảm ${promotion.discountValue}%` : `Giảm ${money(promotion.discountValue)}`;

const campaigns = [
  { image: '/home/campaign-blue.webp', theme: 'blue', heading: 'Nâng cấp công nghệ', highlight: 'Chọn ngay hôm nay', description: 'Laptop, điện thoại và thiết bị thông minh.', action: 'Mua sắm ngay', categoryCode: '' },
  { image: '/home/campaign-mobile.webp', theme: 'orange', heading: 'Kết nối mọi lúc', highlight: 'Bứt phá trải nghiệm', description: 'Khám phá điện thoại và các thiết bị di động.', action: 'Xem điện thoại', categoryCode: 'phone' },
  { image: '/home/techstore-hero.webp', theme: 'navy', heading: 'Laptop đa nhiệm', highlight: 'Hiệu năng trong tầm tay', description: 'Chọn cấu hình cho học tập, làm việc và giải trí.', action: 'Xem laptop', categoryCode: 'laptop' },
];

function HomeCampaign({ categories, promotion, onBrowse }: { categories: Category[]; promotion?: Promotion; onBrowse: Props['onBrowse'] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (paused || hovered || focused) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setIndex(previous => (previous + 1) % campaigns.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [paused, hovered, focused]);
  function changeSlide(next: number) { setIndex((next + campaigns.length) % campaigns.length); setPaused(true); }
  const campaign = campaigns[index];
  const autoRunning = !paused && !hovered && !focused;
  return <section className={`home-hero home-hero-${campaign.theme}`} aria-label="Bộ sưu tập nổi bật" aria-roledescription="carousel"
    onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(true); }} onPointerLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    <img key={campaign.image} className="home-hero-image" src={campaign.image} alt="" fetchPriority="high" />
    <div key={index} className="home-hero-copy">
      <span className="home-hero-pill">
        <i className="live-dot" aria-hidden="true" />
        {index === 0 && promotion ? 'ƯU ĐÃI ĐANG DIỄN RA' : 'BỘ SƯU TẬP NỔI BẬT'}
      </span>
      <h1>{campaign.heading}<span>{index === 0 && promotion ? promotionLabel(promotion) : campaign.highlight}</span></h1>
      <p>{index === 0 && promotion ? `Đơn hàng từ ${money(promotion.minimumSubtotal)} · Mã ${promotion.code}` : campaign.description}</p>
      <button type="button" className="home-hero-action" onClick={() => onBrowse(categories.find(category => category.code === campaign.categoryCode))}>{campaign.action} <Icon name="arrow" size={17} /></button>
    </div>
    <div className="home-carousel-controls" aria-label="Điều khiển banner">
      <button type="button" aria-label="Banner trước" onClick={() => changeSlide(index - 1)}><Icon name="chevron" size={16} style={{ transform: 'rotate(180deg)' }} /></button>
      {campaigns.map((slide, position) => <button type="button" className="home-carousel-dot" key={slide.image} aria-label={`Banner ${position + 1}: ${slide.heading}`} aria-pressed={index === position} onClick={() => changeSlide(position)} />)}
      <button type="button" aria-label="Banner tiếp theo" onClick={() => changeSlide(index + 1)}><Icon name="chevron" size={16} /></button>
      <button type="button" aria-label={paused ? 'Phát banner' : 'Tạm dừng banner'} onClick={() => setPaused(previous => !previous)}><span aria-hidden="true">{paused ? '▶' : 'Ⅱ'}</span></button>
    </div>
    {autoRunning && <span key={`bar-${index}`} className="home-hero-progress" aria-hidden="true" />}
  </section>;
}

type QuickFilterTab = 'brand' | 'usage' | 'price';
type ActiveQuickFilter =
  | { kind: 'brand'; value: string; label: string }
  | { kind: 'usage'; value: string; label: string }
  | { kind: 'price'; minimum: number; maximum: number | null; label: string };

function HomeShelf({ category, priceCeiling, saved, onBrowse, onSelectShortcut, onOpenProduct, onToggleSaved, onAddToCart, onLoaded, featuredAlternatives }: Pick<Props,
  'saved' | 'priceCeiling' | 'onBrowse' | 'onSelectShortcut' | 'onOpenProduct' | 'onToggleSaved' | 'onAddToCart'> & {
  category?: Category;
  onLoaded?: (categoryCode: string, products: Product[]) => void;
  featuredAlternatives?: Product[];
}) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [filterMeta, setFilterMeta] = useState<CategoryFilterData | null>(null);
  const [filterTab, setFilterTab] = useState<QuickFilterTab>('brand');
  const [activeFilter, setActiveFilter] = useState<ActiveQuickFilter | null>(null);
  const categoryCode = category?.code ?? 'Tất cả';
  const inStock = !category;

  useEffect(() => {
    if (!category) return;
    const controller = new AbortController();
    fetchCategoryFilters(category.code, controller.signal)
      .then(data => { if (!controller.signal.aborted) setFilterMeta(data); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [category]);

  const usageOptions = useMemo(
    () => filterMeta?.facets.find(group => group.key === 'usage')?.options ?? [],
    [filterMeta],
  );
  const brandChips = useMemo(() => (filterMeta?.brands ?? []).slice(0, 8), [filterMeta]);
  const priceChips = useMemo(
    () => (priceCeiling !== null && priceCeiling > 0 ? priceBands.filter(b => b.minimum < priceCeiling) : priceBands),
    [priceCeiling],
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    const params: SearchParams = {
      q: '',
      category: categoryCode,
      brands: activeFilter?.kind === 'brand' ? [activeFilter.value] : [],
      usage: activeFilter?.kind === 'usage' ? [activeFilter.value] : undefined,
      minPrice: activeFilter?.kind === 'price' && activeFilter.minimum > 0 ? activeFilter.minimum : undefined,
      maxPrice: activeFilter?.kind === 'price' && activeFilter.maximum !== null ? activeFilter.maximum : undefined,
      sort: 'best_selling',
      inStock,
      page: 1,
      limit: 12,
    };
    searchProducts(params, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setProducts(result.items);
        if (!activeFilter) onLoaded?.(categoryCode, result.items);
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [categoryCode, retry, onLoaded, inStock, activeFilter]);

  if (category && !activeFilter && !loading && !error && !products.length) return null;
  const availableProducts = category ? products : products.filter(product => product.stock > 0 && product.price != null);
  const hasSales = availableProducts.some(product => (product.sold30d ?? 0) > 0);
  const title = category?.name ?? (hasSales ? 'Bán chạy trong 30 ngày' : 'Sản phẩm nổi bật');
  const displayProducts = !category && !hasSales && featuredAlternatives?.length
    ? [...featuredAlternatives, ...availableProducts.filter(product => !featuredAlternatives.some(candidate => candidate.id === product.id))].slice(0, 12)
    : availableProducts;

  const handleViewAll = () => {
    if (!category || !activeFilter) {
      onBrowse(category);
      return;
    }
    if (activeFilter.kind === 'brand') {
      onSelectShortcut(category, { kind: 'brand', value: activeFilter.value });
    } else if (activeFilter.kind === 'usage') {
      onSelectShortcut(category, { kind: 'spec', key: 'usage', value: activeFilter.value });
    } else {
      onSelectShortcut(category, {
        kind: 'price',
        minimum: activeFilter.minimum,
        maximum: activeFilter.maximum !== null && priceCeiling !== null && activeFilter.maximum < priceCeiling ? activeFilter.maximum : null,
      });
    }
  };

  const hasQuickFilters = Boolean(category && (brandChips.length > 0 || usageOptions.length > 0 || priceChips.length > 0));

  return <section className={`home-shelf${category ? '' : ' home-featured-shelf'}`} aria-label={title}>
    <div className="home-section-heading">
      <div className="home-shelf-title">
        <span className="home-section-icon"><Icon name={category ? categoryIcons[category.code] ?? 'box' : 'spark'} size={20} /></span>
        <h2>{title}</h2>
      </div>
      <button type="button" className="home-link" onClick={handleViewAll}>
        {activeFilter ? `Xem tất cả (${activeFilter.label})` : 'Xem tất cả'} <Icon name="arrow" size={16} />
      </button>
    </div>

    {hasQuickFilters && (
      <div className="home-shelf-filters" aria-label={`Bộ lọc nhanh ${title}`}>
        <div className="home-filter-tabs" role="tablist" aria-label="Nhóm lọc nhanh">
          {brandChips.length > 0 && (
            <button type="button" role="tab" aria-selected={filterTab === 'brand'} className={filterTab === 'brand' ? 'is-active' : undefined}
              onClick={() => setFilterTab('brand')}>Thương hiệu</button>
          )}
          {usageOptions.length > 0 && (
            <button type="button" role="tab" aria-selected={filterTab === 'usage'} className={filterTab === 'usage' ? 'is-active' : undefined}
              onClick={() => setFilterTab('usage')}>Nhu cầu</button>
          )}
          <button type="button" role="tab" aria-selected={filterTab === 'price'} className={filterTab === 'price' ? 'is-active' : undefined}
            onClick={() => setFilterTab('price')}>Khoảng giá</button>
        </div>
        <div className="home-filter-chips">
          <button type="button" className={!activeFilter ? 'is-selected' : undefined} onClick={() => setActiveFilter(null)}>Tất cả</button>
          {filterTab === 'brand' && brandChips.map(brand => {
            const selected = activeFilter?.kind === 'brand' && activeFilter.value === brand;
            return <button type="button" key={brand} className={selected ? 'is-selected' : undefined}
              onClick={() => setActiveFilter(selected ? null : { kind: 'brand', value: brand, label: brand })}>{brand}</button>;
          })}
          {filterTab === 'usage' && usageOptions.map(option => {
            const selected = activeFilter?.kind === 'usage' && activeFilter.value === option.value;
            return <button type="button" key={option.value} className={selected ? 'is-selected' : undefined}
              onClick={() => setActiveFilter(selected ? null : { kind: 'usage', value: option.value, label: option.label })}>{option.label}</button>;
          })}
          {filterTab === 'price' && priceChips.map(band => {
            const selected = activeFilter?.kind === 'price' && activeFilter.minimum === band.minimum && activeFilter.maximum === band.maximum;
            return <button type="button" key={band.label} className={selected ? 'is-selected' : undefined}
              onClick={() => setActiveFilter(selected ? null : { kind: 'price', minimum: band.minimum, maximum: band.maximum, label: band.label })}>{band.label}</button>;
          })}
        </div>
      </div>
    )}

    {loading ? <div className="home-load" role="status"><span className="loading-spinner" />Đang tải sản phẩm…</div>
      : error ? <div className="home-load" role="alert"><p>Không tải được sản phẩm.</p><button type="button" onClick={() => setRetry(value => value + 1)}>Thử lại</button></div>
      : displayProducts.length ? <ProductCarousel label={title} itemCount={displayProducts.length}>
        {displayProducts.map(product => <ProductCard key={`${product.id}:${product.selectedSku ?? product.id}`}
          product={product} saved={saved.includes(product.id)} onSave={() => onToggleSaved(product.id)}
          onDetail={() => onOpenProduct(product)} onAddToCart={source => onAddToCart(product, source)} />)}
      </ProductCarousel>
      : <div className="home-load"><p>Chưa có sản phẩm phù hợp với bộ lọc này.</p>{activeFilter && <button type="button" onClick={() => setActiveFilter(null)}>Xem tất cả {title}</button>}</div>}
  </section>;
}

export function HomePage({ categories, categorySource, priceCeiling, recentlyViewed, onClearRecentlyViewed, onSelectShortcut, onNotify, onRetryCategories, ...actions }: Props) {
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [categoryProducts, setCategoryProducts] = useState<Record<string, Product[]>>({});
  const rememberShelf = useCallback((code: string, products: Product[]) => {
    setCategoryProducts(previous => ({ ...previous, [code]: products }));
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    getActivePromotions(controller.signal).then(data => {
      if (!controller.signal.aborted) setPromotions(data);
    }).catch(() => undefined);
    return () => controller.abort();
  }, []);

  const featuredPromotion = promotions[0];
  const phone = categories.find(category => category.code === 'phone');
  const laptop = categories.find(category => category.code === 'laptop');
  const tablet = categories.find(category => category.code === 'tablet');
  const shelfCategories = categories.slice(0, 4);
  const featuredAlternatives: Product[] = [];
  for (let position = 0; position < 5; position++) {
    for (const category of shelfCategories) {
      const product = categoryProducts[category.code]?.[position];
      if (product && product.stock > 0 && product.price != null && !featuredAlternatives.some(candidate => candidate.id === product.id)) featuredAlternatives.push(product);
      if (featuredAlternatives.length === 5) break;
    }
    if (featuredAlternatives.length === 5) break;
  }

  return <div className="home-page">
    <div className="home-top">
      <HomeCategorySidebar
        categories={categories}
        categorySource={categorySource}
        priceCeiling={priceCeiling}
        onBrowse={actions.onBrowse}
        onSelectShortcut={onSelectShortcut}
        onRetryCategories={onRetryCategories}
      />

      <HomeCampaign categories={categories} promotion={featuredPromotion} onBrowse={actions.onBrowse} />

      <div className="home-highlights">
        <button type="button" className="home-highlight home-highlight-laptop" onClick={() => actions.onBrowse(laptop)}>
          <strong>{laptop ? 'Laptop' : 'Công nghệ'}</strong><span>Học tập &amp; làm việc</span>
          <span className="home-highlight-action">Xem sản phẩm <Icon name="arrow" size={16} /></span>
        </button>
        <button type="button" className="home-highlight home-highlight-phone" onClick={() => actions.onBrowse(phone)}>
          <strong>{phone ? 'Điện thoại' : 'Thiết bị thông minh'}</strong>
          <span className="home-highlight-action">Khám phá <Icon name="arrow" size={16} /></span>
        </button>
      </div>
    </div>

    <section className="home-promo-strip" aria-label="Chương trình nổi bật">
      <button type="button" className="home-promo-tile tile-blue" onClick={() => actions.onBrowse(laptop)}>
        <span className="home-promo-icon"><Icon name="laptop" size={20} /></span>
        <span><strong>Laptop Hiệu Năng</strong><small>Học tập · Văn phòng · Gaming</small></span>
        <Icon name="arrow" size={15} />
      </button>
      <button type="button" className="home-promo-tile tile-orange" onClick={() => actions.onBrowse(phone)}>
        <span className="home-promo-icon"><Icon name="phone" size={20} /></span>
        <span><strong>Điện Thoại Mới</strong><small>Chính hãng · Đủ phiên bản</small></span>
        <Icon name="arrow" size={15} />
      </button>
      <button type="button" className="home-promo-tile tile-indigo" onClick={() => actions.onBrowse(tablet)}>
        <span className="home-promo-icon"><Icon name="tablet" size={20} /></span>
        <span><strong>Máy Tính Bảng</strong><small>Gọn nhẹ · Màn hình sắc nét</small></span>
        <Icon name="arrow" size={15} />
      </button>
      <a className="home-promo-tile tile-red" href="#/khuyen-mai">
        <span className="home-promo-icon"><Icon name="tag" size={20} /></span>
        <span>
          <strong>{featuredPromotion ? promotionLabel(featuredPromotion) : 'Săn Ưu Đãi Hot'}</strong>
          <small>{featuredPromotion ? `Nhập mã ${featuredPromotion.code}` : 'Khuyến mãi đang mở'}</small>
        </span>
        <span className="home-promo-badge"><i className="live-dot" aria-hidden="true" />HOT</span>
      </a>
    </section>

    <section className="home-quick" aria-label="Mua sắm nhanh">
      <h2>Mua sắm nhanh</h2>
      <div className="home-quick-content">
        {featuredPromotion && (
          <HomeVoucherCard
            promotion={featuredPromotion}
            onCopied={code => onNotify?.(`Đã sao chép mã khuyến mãi ${code}.`)}
          />
        )}
        <div className="home-shortcuts">
          {categories.map(category => {
            const product = categoryProducts[category.code]?.find(item => item.imageUrl);
            return <button type="button" className="home-shortcut" key={category.code} onClick={() => actions.onBrowse(category)}>
              <span className="home-shortcut-image">{product ? <ProductImage name={category.name} src={product.imageUrl} color={product.color} kind={product.kind} /> : <Icon name={categoryIcons[category.code] ?? 'box'} size={30} />}</span>
              <span>{category.name}</span>
            </button>;
          })}
          <button type="button" className="home-shortcut" onClick={() => actions.onBrowse()}><span className="home-shortcut-image home-shortcut-all"><Icon name="grid" size={29} /></span><span>Tất cả sản phẩm</span></button>
        </div>
      </div>
      {!categories.length && categorySource === 'unavailable' && <p className="home-category-state">Không tải được danh mục. <button type="button" onClick={onRetryCategories}>Thử lại</button></p>}
    </section>

    <HomeShelf {...actions} priceCeiling={priceCeiling} onSelectShortcut={onSelectShortcut} featuredAlternatives={featuredAlternatives} />
    <HomeBrandShowcase onSelectBrand={brand => onSelectShortcut(null, { kind: 'brand', value: brand })} />
    {shelfCategories.map(category => <HomeShelf key={category.code} category={category} priceCeiling={priceCeiling} onSelectShortcut={onSelectShortcut} {...actions} onLoaded={rememberShelf} />)}

    {recentlyViewed.length > 0 && (
      <section className="home-shelf home-recent-shelf" aria-label="Sản phẩm đã xem gần đây">
        <div className="home-section-heading">
          <div className="home-shelf-title">
            <span className="home-section-icon"><Icon name="history" size={19} /></span>
            <h2>Sản phẩm đã xem gần đây</h2>
          </div>
          <button type="button" className="home-clear-history" onClick={onClearRecentlyViewed}>
            <Icon name="trash" size={14} /> Xóa lịch sử
          </button>
        </div>
        <ProductCarousel label="Sản phẩm đã xem gần đây" itemCount={recentlyViewed.length}>
          {recentlyViewed.map(product => (
            <ProductCard
              key={`recent:${product.id}:${product.selectedSku ?? product.id}`}
              product={product}
              saved={actions.saved.includes(product.id)}
              onSave={() => actions.onToggleSaved(product.id)}
              onDetail={() => actions.onOpenProduct(product)}
              onAddToCart={source => actions.onAddToCart(product, source)}
            />
          ))}
        </ProductCarousel>
      </section>
    )}
  </div>;
}
