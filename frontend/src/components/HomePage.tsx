import { useCallback, useEffect, useState } from 'react';
import { searchProducts, type Category, type Product } from '../services/productApi';
import { getActivePromotions, type Promotion } from '../services/promotionApi';
import { Icon } from './Icon';
import { ProductCard } from './ProductCard';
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
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    searchProducts({ q: '', category: categoryCode, brands: [], sort: 'best_selling', inStock: false, page: 1, limit: 5 }, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setProducts(result.items);
        onLoaded?.(categoryCode, result.items);
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [categoryCode, retry, onLoaded]);

  if (category && !loading && !error && !products.length) return null;
  const hasSales = products.some(product => (product.sold30d ?? 0) > 0);
  const title = category?.name ?? (hasSales ? 'Bán chạy trong 30 ngày' : 'Sản phẩm nổi bật');
  const displayProducts = !category && !hasSales && featuredAlternatives?.length
    ? [...featuredAlternatives, ...products.filter(product => !featuredAlternatives.some(candidate => candidate.id === product.id))].slice(0, 5)
    : products;
  return <section className="home-shelf" aria-label={title}>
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
  const laptop = categories.find(category => category.code === 'laptop');
  const shelfCategories = categories.slice(0, 4);
  const featuredAlternatives: Product[] = [];
  for (let position = 0; position < 5; position++) {
    for (const category of shelfCategories) {
      const product = categoryProducts[category.code]?.[position];
      if (product && !featuredAlternatives.some(candidate => candidate.id === product.id)) featuredAlternatives.push(product);
      if (featuredAlternatives.length === 5) break;
    }
    if (featuredAlternatives.length === 5) break;
  }

  return <div className="home-page">
    <div className="home-top">
      <aside className="home-categories" aria-label="Mua sắm theo danh mục">
        <h2><Icon name="grid" size={18} /> Danh mục</h2>
        {categories.map(category => <button type="button" key={category.code} onClick={() => actions.onBrowse(category)}>
          <span className="home-category-icon"><Icon name={categoryIcons[category.code] ?? 'box'} size={21} /></span>
          <span>{category.name}</span><Icon name="chevron" size={15} />
        </button>)}
        {!categories.length && <p className="home-category-state">{categorySource === '' ? 'Đang tải danh mục…'
          : categorySource === 'unavailable' ? <>Không tải được danh mục. <button type="button" onClick={onRetryCategories}>Thử lại</button></> : 'Chưa có danh mục.'}</p>}
        <button type="button" className="home-category-all" onClick={() => actions.onBrowse()}>Tất cả sản phẩm <Icon name="arrow" size={16} /></button>
      </aside>

      <section className="home-hero" aria-labelledby="home-title">
        <img className="home-hero-image" src="/home/techstore-hero.webp" alt="" fetchPriority="high" width={1672} height={941} />
        <div className="home-hero-copy">
          <h1 id="home-title">Công nghệ cho<br /><span>mọi nhu cầu.</span></h1>
          <p>Khám phá laptop, điện thoại và thiết bị thông minh cho học tập, công việc và giải trí.</p>
          <button type="button" onClick={() => actions.onBrowse()}>Khám phá sản phẩm <Icon name="arrow" size={18} /></button>
        </div>
      </section>

      <div className="home-highlights">
        <a className="home-highlight home-highlight-promo" href="#/khuyen-mai">
          <span className="home-highlight-icon"><Icon name="tag" size={22} /></span>
          <strong>{featuredPromotion ? promotionLabel(featuredPromotion) : 'Ưu đãi mua sắm'}</strong>
          <span>{featuredPromotion ? `Đơn từ ${money(featuredPromotion.minimumSubtotal)}` : 'Khám phá các chương trình khuyến mãi'}</span>
          <span className="home-highlight-action">Xem khuyến mãi <Icon name="arrow" size={16} /></span>
        </a>
        <button type="button" className="home-highlight home-highlight-laptop" onClick={() => actions.onBrowse(laptop)}>
          <span className="home-highlight-icon"><Icon name={laptop ? 'laptop' : 'box'} size={24} /></span>
          <strong>{laptop ? 'Laptop cho bạn' : 'Khám phá catalog'}</strong>
          <span>{laptop ? 'Tìm cấu hình phù hợp ngân sách' : 'Tìm thiết bị theo nhu cầu'}</span>
          <span className="home-highlight-action">{laptop ? 'Xem laptop' : 'Xem sản phẩm'} <Icon name="arrow" size={16} /></span>
        </button>
      </div>
    </div>

    {promotions.length > 0 && <section className="home-offers" aria-label="Khuyến mãi đang diễn ra">
      <div className="home-section-heading"><div className="home-shelf-title"><span className="home-section-icon"><Icon name="tag" size={20} /></span><h2>Khuyến mãi đang diễn ra</h2></div>
        <a className="home-link" href="#/khuyen-mai">Xem tất cả <Icon name="arrow" size={16} /></a></div>
      <div className="home-offer-grid">{promotions.slice(0, 3).map(promotion => <a key={promotion.code} href="#/khuyen-mai" className="home-offer">
        <span className="home-offer-icon"><Icon name="tag" size={25} /></span>
        <span><strong>{promotionLabel(promotion)}</strong>{promotion.title.replace(/\s/g, '') !== promotionLabel(promotion).replace(/\s/g, '') && <span>{promotion.title}</span>}
          <small>Đơn tối thiểu {money(promotion.minimumSubtotal)}{promotion.maxDiscount != null ? ` · Tối đa ${money(promotion.maxDiscount)}` : ''}</small></span>
        <code>{promotion.code}</code>
      </a>)}</div>
    </section>}

    <HomeShelf {...actions} featuredAlternatives={featuredAlternatives} />
    {shelfCategories.map(category => <HomeShelf key={category.code} category={category} {...actions} onLoaded={rememberShelf} />)}
  </div>;
}
