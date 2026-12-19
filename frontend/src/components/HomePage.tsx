import { useCallback, useEffect, useState } from 'react';
import { searchProducts, type Category, type Product } from '../services/productApi';
import { getActivePromotions, type Promotion } from '../services/promotionApi';
import { Icon } from './Icon';
import { ProductCard } from './ProductCard';
import { ProductImage } from './ProductImage';
import './homepage.css';

interface Props {
  categories: Category[];
  categorySource: string;
  saved: string[];
  onBrowse: (category?: Category) => void;
  onOpenProduct: (product: Product) => void;
  onToggleSaved: (id: string) => void;
  onAddToCart: (product: Product) => Promise<void>;
  onRetryCategories: () => void;
}

const categoryIcons: Record<string, string> = { laptop: 'laptop', phone: 'phone', tablet: 'phone', pc: 'box', audio: 'headphones' };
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
  return <section className={`home-hero home-hero-${campaign.theme}`} aria-label="Bộ sưu tập nổi bật" aria-roledescription="carousel"
    onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(true); }} onPointerLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    <img className="home-hero-image" src={campaign.image} alt="" fetchPriority="high" />
    <div className="home-hero-copy">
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
  </section>;
}

function HomeShelf({ category, saved, onBrowse, onOpenProduct, onToggleSaved, onAddToCart, onLoaded, featuredAlternatives }: Pick<Props,
  'saved' | 'onBrowse' | 'onOpenProduct' | 'onToggleSaved' | 'onAddToCart'> & {
  category?: Category;
  onLoaded?: (categoryCode: string, products: Product[]) => void;
  featuredAlternatives?: Product[];
}) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const categoryCode = category?.code ?? 'Tất cả';
  const inStock = !category;
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    searchProducts({ q: '', category: categoryCode, brands: [], sort: 'best_selling', inStock, page: 1, limit: 5 }, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setProducts(result.items);
        onLoaded?.(categoryCode, result.items);
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [categoryCode, retry, onLoaded, inStock]);

  if (category && !loading && !error && !products.length) return null;
  const availableProducts = category ? products : products.filter(product => product.stock > 0 && product.price != null);
  const hasSales = availableProducts.some(product => (product.sold30d ?? 0) > 0);
  const title = category?.name ?? (hasSales ? 'Bán chạy trong 30 ngày' : 'Sản phẩm nổi bật');
  const displayProducts = !category && !hasSales && featuredAlternatives?.length
    ? [...featuredAlternatives, ...availableProducts.filter(product => !featuredAlternatives.some(candidate => candidate.id === product.id))].slice(0, 5)
    : availableProducts;
  return <section className={`home-shelf${category ? '' : ' home-featured-shelf'}`} aria-label={title}>
    <div className="home-section-heading">
      <div className="home-shelf-title"><span className="home-section-icon"><Icon name={category ? categoryIcons[category.code] ?? 'box' : 'spark'} size={20} /></span><h2>{title}</h2></div>
      <button type="button" className="home-link" onClick={() => onBrowse(category)}>Xem tất cả <Icon name="arrow" size={16} /></button>
    </div>
    {loading ? <div className="home-load" role="status"><span className="loading-spinner" />Đang tải sản phẩm…</div>
      : error ? <div className="home-load" role="alert"><p>Không tải được sản phẩm.</p><button type="button" onClick={() => setRetry(value => value + 1)}>Thử lại</button></div>
      : displayProducts.length ? <div className="home-products">{displayProducts.map(product => <ProductCard key={`${product.id}:${product.selectedSku ?? product.id}`}
        product={product} saved={saved.includes(product.id)} onSave={() => onToggleSaved(product.id)}
        onDetail={() => onOpenProduct(product)} onAddToCart={() => onAddToCart(product)} />)}</div>
      : <p className="home-load">Chưa có sản phẩm để hiển thị.</p>}
  </section>;
}

export function HomePage({ categories, categorySource, onRetryCategories, ...actions }: Props) {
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
      <aside className="home-categories" aria-label="Mua sắm theo danh mục">
        <h2><Icon name="grid" size={17} /> Danh mục sản phẩm</h2>
        {categories.map(category => <button type="button" key={category.code} onClick={() => actions.onBrowse(category)}>
          <span className="home-category-icon"><Icon name={categoryIcons[category.code] ?? 'box'} size={21} /></span>
          <span>{category.name}</span><Icon name="chevron" size={15} />
        </button>)}
        {!categories.length && <p className="home-category-state">{categorySource === '' ? 'Đang tải danh mục…'
          : categorySource === 'unavailable' ? <>Không tải được danh mục. <button type="button" onClick={onRetryCategories}>Thử lại</button></> : 'Chưa có danh mục.'}</p>}
        <a className="home-category-promo" href="#/khuyen-mai"><Icon name="tag" size={17} /> Khuyến mãi <Icon name="chevron" size={15} /></a>
        <button type="button" className="home-category-all" onClick={() => actions.onBrowse()}>Tất cả sản phẩm <Icon name="arrow" size={16} /></button>
      </aside>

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

    <section className="home-quick" aria-label="Mua sắm nhanh">
      <h2>Mua sắm nhanh</h2>
      <div className="home-quick-content">
        {featuredPromotion && <a href="#/khuyen-mai" className="home-offer">
          <span className="home-offer-icon"><Icon name="tag" size={24} /></span>
          <span><strong>{promotionLabel(featuredPromotion)}</strong><small>Đơn từ {money(featuredPromotion.minimumSubtotal)}</small><code>{featuredPromotion.code}</code></span>
          <Icon name="chevron" size={15} />
        </a>}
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

    <HomeShelf {...actions} featuredAlternatives={featuredAlternatives} />
    {shelfCategories.map(category => <HomeShelf key={category.code} category={category} {...actions} onLoaded={rememberShelf} />)}
  </div>;
}
