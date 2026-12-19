import type { ChatProduct } from '../../services/aiApi';
import { Icon } from '../Icon';

const currency = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
export const chatPrice = (value: number | null) => value === null ? 'Chưa có giá' : currency.format(value);
export const chatCapacity = (value: number | null) => value === null ? '—' : value + ' GB';
export const chatProductHref = (product: ChatProduct) =>
  '#/san-pham/' + encodeURIComponent(product.productId) + '?sku=' + encodeURIComponent(product.sku);

export function ChatProductCard({ product }: { product: ChatProduct }) {
  const specs = [
    product.ramGb === null ? null : 'RAM ' + chatCapacity(product.ramGb),
    product.storageGb === null ? null : chatCapacity(product.storageGb) + ' lưu trữ',
  ].filter(Boolean);
  return (
    <article className="ai-chat-product">
      <div>
        <h4><a href={chatProductHref(product)}>{product.modelName}</a></h4>
        <p>{product.variantName} · {product.sku}</p>
        {specs.length > 0 && <p>{specs.join(' · ')}</p>}
        {product.gpu && <p>{product.gpu}</p>}
        <div className="ai-chat-product-meta">
          <strong>{chatPrice(product.priceVnd)}</strong>
          <span className={product.availableStock > 0 ? 'ai-chat-in-stock' : ''}>
            {product.availableStock > 0 ? 'Còn hàng' : 'Hết hàng'}
          </span>
        </div>
      </div>
      <a className="ai-chat-icon" href={chatProductHref(product)} aria-label={'Xem ' + product.modelName + ' ' + product.sku}>
        <Icon name="arrow" size={17} />
      </a>
    </article>
  );
}
