import { useState } from 'react';
import type { Product } from '../services/productApi';
import { Icon } from './Icon';
import { ProductImage } from './ProductImage';

export function ProductCard({ product: p, saved, onSave, onDetail, onAddToCart }: { product: Product; saved: boolean; onSave: () => void; onDetail: () => void; onAddToCart?: () => Promise<void> }) {
  const [adding, setAdding] = useState(false);
  const money = (n: number) => new Intl.NumberFormat('vi-VN').format(n) + '₫';
  const hasDiscount = p.originalPrice != null && p.price != null && p.originalPrice > p.price;
  const discountPercent = hasDiscount ? Math.round(((p.originalPrice! - p.price!) / p.originalPrice!) * 100) : 0;
  const cleanCpu = p.processor && p.processor !== 'Xem thông số chi tiết' ? p.processor : '';
  const cleanDisplay = p.display && p.display !== 'Chưa có thông tin' ? p.display : '';
  const specItems = [
    cleanCpu ? { label: 'CPU', value: cleanCpu } : null,
    p.ram ? { label: 'RAM', value: `${p.ram}GB` } : null,
    p.storage ? { label: 'Lưu trữ', value: p.storage } : null,
    !cleanCpu && cleanDisplay ? { label: 'Màn hình', value: cleanDisplay } : null,
  ].filter((item): item is { label: string; value: string } => Boolean(item)).slice(0, 3);

  return <article className="product">
    <div className="product-visual">
      <span className="product-badge">{p.category}</span>
      {discountPercent > 0 && <span className="product-discount-badge">-{discountPercent}%</span>}
      <button className={`save-product ${saved ? 'saved' : ''}`} aria-label={`${saved ? 'Bỏ lưu' : 'Lưu'} ${p.name}`} aria-pressed={saved} onClick={onSave}><Icon name="heart" size={18}/></button>
      <button className="product-art-button" onClick={onDetail} aria-label={`Xem thông tin ${p.name}`}><ProductImage color={p.color} kind={p.kind} name={p.name} src={p.imageUrl}/></button>
    </div>
    <div className="product-content">
      <div className="product-meta"><span>{p.brand}</span><span className={p.stock ? 'available' : 'unavailable'}><i/>{p.stock ? 'Còn hàng' : 'Tạm hết hàng'}</span></div>
      <h3><button onClick={onDetail} title={p.variantName ?? p.name}>{p.variantName ?? p.name}</button></h3>
      {specItems.length > 0 && <ul className="product-spec-summary" aria-label="Thông số nổi bật">
        {specItems.map(item => <li key={item.label}><span>{item.label}</span><b title={item.value}>{item.value}</b></li>)}
      </ul>}
      <div className="variant-chips">{[p.ram ? `RAM ${p.ram}GB` : '', p.storage, p.variantColor].filter(Boolean).map((value, i) => <span key={i}>{value}</span>)}</div>
      {p.selectedSku && <small className="product-sku">SKU: {p.selectedSku}</small>}
      {p.sold30d != null && p.sold30d > 0 && <small className="product-sku">Dòng sản phẩm đã bán {p.sold30d} trong 30 ngày{p.demoSold30d ? ` (demo: ${p.demoSold30d})` : ''}</small>}
      {specItems.length === 0 && <p className="product-specs">{[cleanCpu, p.ram ? `${p.ram}GB` : '', p.storage].filter(Boolean).join(' · ')}</p>}
      <div className="rating">{p.rating != null && <span>★</span>}<b>{p.rating == null ? 'Chưa có đánh giá' : p.rating.toFixed(1)}</b>{p.reviews != null && <span className="review-count">({p.reviews} đánh giá)</span>}</div>
      <div className="product-price">
        <strong>{p.price == null ? 'Chưa có giá' : money(p.price)}</strong>
        {hasDiscount && <del>{money(p.originalPrice!)}</del>}
      </div>
      <div className="product-bottom"><span>{(p.variantCount ?? p.variants.length) > 1 ? `Xem ${p.variantCount ?? p.variants.length} phiên bản` : 'Xem chi tiết'}</span><button aria-label={`Xem chi tiết ${p.variantName ?? p.name}`} onClick={onDetail}><Icon name="arrow" size={17}/></button></div>
      {onAddToCart && <button type="button" className="home-add-cart" disabled={adding || !p.selectedSku || !p.stock || p.price == null}
        aria-label={`Thêm ${p.variantName ?? p.name} vào giỏ hàng`}
        onClick={async () => { setAdding(true); try { await onAddToCart(); } finally { setAdding(false); } }}>
        <Icon name="cart" size={17}/>{adding ? 'Đang thêm…' : !p.stock ? 'Tạm hết hàng' : p.price == null ? 'Chưa có giá' : !p.selectedSku ? 'Chưa có SKU' : 'Thêm vào giỏ'}
      </button>}
    </div>
  </article>;
}
