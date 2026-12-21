import { useState } from 'react';
import type { Product } from '../services/productApi';
import { Icon } from './Icon';
import { ProductImage } from './ProductImage';

export function ProductCard({ product: p, onDetail, onAddToCart, onCompare, compared = false }: { product: Product; onDetail: () => void; onAddToCart?: (source: HTMLElement) => Promise<void>; onCompare?: () => void; compared?: boolean }) {
  const [adding, setAdding] = useState(false);
  const money = (n: number) => new Intl.NumberFormat('vi-VN').format(n) + '₫';
  const hasDiscount = p.originalPrice != null && p.price != null && p.originalPrice > p.price;
  const discountPercent = hasDiscount ? Math.round(((p.originalPrice! - p.price!) / p.originalPrice!) * 100) : 0;
  const cleanCpu = p.processor && p.processor !== 'Xem thông số chi tiết' ? p.processor : '';

  return <article className="product">
    <div className="product-visual">
      <span className="product-badge">{p.category}</span>
      {discountPercent > 0 && <span className="product-discount-badge">-{discountPercent}%</span>}
      <button className="product-art-button" onClick={onDetail} aria-label={`Xem thông tin ${p.name}`}><ProductImage color={p.color} kind={p.kind} name={p.name} src={p.imageUrl}/></button>
    </div>
    <div className="product-content">
      <div className="product-meta"><span>{p.brand}</span><span className={p.stock ? 'available' : 'unavailable'}><i/>{p.stock ? 'Còn hàng' : 'Tạm hết hàng'}</span></div>
      <h3><button onClick={onDetail} title={p.variantName ?? p.name}>{p.variantName ?? p.name}</button></h3>
      <div className="variant-chips">{[p.ram ? `RAM ${p.ram}GB` : '', p.storage, p.variantColor].filter(Boolean).map((value, i) => <span key={i}>{value}</span>)}</div>
      {p.selectedSku && <small className="product-sku">SKU: {p.selectedSku}</small>}
      {p.sold30d != null && p.sold30d > 0 && <small className="product-sku">Đã bán {p.sold30d} trong 30 ngày</small>}
      {cleanCpu && <p className="product-specs">{[cleanCpu, p.ram ? `${p.ram}GB` : '', p.storage].filter(Boolean).join(' · ')}</p>}
      <div className="rating">{p.rating != null && <span>★</span>}<b>{p.rating == null ? 'Chưa có đánh giá' : p.rating.toFixed(1)}</b>{p.reviews != null && <span className="review-count">({p.reviews} đánh giá)</span>}</div>
      <div className="product-price">
        <strong>{p.price == null ? 'Chưa có giá' : money(p.price)}</strong>
        {hasDiscount && <del>{money(p.originalPrice!)}</del>}
      </div>
      {p.selectedSku && onCompare && <button type="button" className="compare-choice" aria-pressed={compared} onClick={onCompare}>
        <Icon name={compared ? 'check' : 'plus'} size={13} />So sánh
      </button>}
      <div className="product-bottom"><span>{(p.variantCount ?? p.variants.length) > 1 ? `Xem ${p.variantCount ?? p.variants.length} phiên bản` : 'Xem chi tiết'}</span><button aria-label={`Xem chi tiết ${p.variantName ?? p.name}`} onClick={onDetail}><Icon name="arrow" size={17}/></button></div>
      {onAddToCart && <button type="button" className="home-add-cart" disabled={adding || !p.selectedSku || !p.stock || p.price == null}
        aria-label={`Thêm ${p.variantName ?? p.name} vào giỏ hàng`}
        onClick={async event => { setAdding(true); try { await onAddToCart(event.currentTarget); } finally { setAdding(false); } }}>
        <Icon name="cart" size={17}/>{adding ? 'Đang thêm…' : !p.stock ? 'Tạm hết hàng' : p.price == null ? 'Chưa có giá' : !p.selectedSku ? 'Chưa có SKU' : 'Thêm vào giỏ'}
      </button>}
    </div>
  </article>;
}
