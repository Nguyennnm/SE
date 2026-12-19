import type { ChatProduct } from '../../services/aiApi';
import { chatCapacity, chatPrice, chatProductHref } from './ChatProductCard';

const rows: Array<[string, (product: ChatProduct) => string]> = [
  ['Giá', product => chatPrice(product.priceVnd)],
  ['RAM', product => chatCapacity(product.ramGb)],
  ['Lưu trữ', product => chatCapacity(product.storageGb)],
  ['GPU', product => product.gpu ?? '—'],
  ['Nhu cầu theo catalog', product => product.usage ?? '—'],
  ['Tình trạng', product => product.availableStock > 0 ? 'Còn hàng' : 'Hết hàng'],
];

export function ComparisonTable({ products }: { products: ChatProduct[] }) {
  return (
    <div className="ai-chat-comparison" role="region" aria-label="Bảng so sánh phiên bản" tabIndex={0}>
      <table>
        <caption>So sánh phiên bản</caption>
        <thead>
          <tr>
            <th scope="col">Thông số</th>
            {products.map(product => (
              <th key={product.variantId} scope="col">
                <a href={chatProductHref(product)}>{product.modelName}<small>{product.sku}</small></a>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {products.map(product => <td key={product.variantId}>{value(product)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
