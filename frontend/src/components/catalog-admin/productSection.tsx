import { useEffect, useState } from 'react';
import type { CatalogSection } from './CatalogSection';
import { CatalogManager } from './CatalogManager';
import { readAdminCatalog, type AdminCatalogRecord } from '../../services/catalogAdminApi';
import { Icon } from '../Icon';
import './catalog-product.css';

interface Product extends AdminCatalogRecord {
  category_id: string;
  category_name: string;
  brand_id: string;
  brand_name: string;
  specifications: Record<string, unknown>;
  official_source_url: string | null;
  has_active_variant: boolean;
  variant_count?: number;
  active_variant_count?: number;
  min_price?: string | number | null;
  max_price?: string | number | null;
  total_stock?: number;
  image_url?: string | null;
}

interface Choice { id: string; name: string; is_active: boolean }
interface Options { categories: Choice[]; brands: Choice[] }
const emptyOptions: Options = { categories: [], brands: [] };
const specText = (value: unknown) => typeof value === 'string' ? value : JSON.stringify(value);

const moneyVnd = (value: string | number | null | undefined) => {
  if (value == null || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? `${new Intl.NumberFormat('vi-VN').format(num)}₫` : null;
};

const SPEC_TEMPLATES: { label: string; keys: string[] }[] = [
  { label: '+ Mẫu Laptop', keys: ['cpu', 'ram', 'storage', 'screen', 'gpu', 'os', 'usage', 'weight'] },
  { label: '+ Mẫu Điện thoại', keys: ['cpu_chipset', 'ram', 'storage', 'screen', 'rear_camera', 'battery', 'os'] },
  { label: '+ Mẫu Tablet', keys: ['cpu_chipset', 'ram', 'storage', 'screen', 'battery', 'os'] },
];

function Specifications({ values }: { values: Record<string, unknown> }) {
  const [rows, setRows] = useState(() => Object.entries(values).map(([key, value], id) => ({
    id, key, value: specText(value), original: JSON.stringify(value),
  })));
  const [nextId, setNextId] = useState(rows.length);

  function applyTemplate(keys: string[]) {
    setRows(previous => {
      const existingKeys = new Set(previous.map(r => r.key.trim().toLowerCase()));
      let cursor = nextId;
      const additions = keys
        .filter(k => !existingKeys.has(k.toLowerCase()))
        .map(k => ({ id: cursor++, key: k, value: '', original: '""' }));
      if (!additions.length) return previous;
      setNextId(cursor);
      return [...previous, ...additions];
    });
  }

  return (
    <fieldset className="ca-specifications">
      <legend>
        Thông số kỹ thuật <span className="ca-spec-count">{rows.length} trường</span>
      </legend>
      <div className="ca-spec-templates">
        <span>Chèn nhanh:</span>
        {SPEC_TEMPLATES.map(tpl => (
          <button type="button" key={tpl.label} className="ca-spec-tpl-btn" onClick={() => applyTemplate(tpl.keys)}>
            {tpl.label}
          </button>
        ))}
      </div>
      {!rows.length && <p className="ca-spec-empty">Chưa có thông số kỹ thuật. Chọn mẫu gợi ý ở trên hoặc bấm “+ Thêm thông số”.</p>}
      {rows.map(row => <div key={row.id} className="ca-spec-row">
        <input name="spec_key" maxLength={100} defaultValue={row.key} placeholder="Tên thông số (vd: cpu, ram…)" aria-label="Tên thông số" />
        <input name="spec_value" defaultValue={row.value} placeholder="Giá trị thông số" aria-label="Giá trị thông số" />
        <input name="spec_original" type="hidden" value={row.original} />
        <button type="button" className="ca-text-button ca-text-warn" aria-label={`Xóa thông số ${row.key || 'mới'}`}
          onClick={() => setRows(previous => previous.filter(item => item.id !== row.id))}>Xóa</button>
      </div>)}
      <button type="button" className="ca-text-button" onClick={() => {
        setRows(previous => [...previous, { id: nextId, key: '', value: '', original: '""' }]);
        setNextId(previous => previous + 1);
      }}>+ Thêm thông số</button>
    </fieldset>
  );
}

function readProductFields(data: FormData) {
  const values = data.getAll('spec_value').map(String);
  const originals = data.getAll('spec_original').map(String);
  const specifications = new Map<string, unknown>();
  for (const [index, entry] of data.getAll('spec_key').entries()) {
    const key = String(entry).trim();
    const value = values[index];
    if (!key && !value.trim()) continue;
    if (!key) throw new Error('Nhập tên cho từng thông số có giá trị.');
    if (specifications.has(key)) throw new Error(`Thông số “${key}” bị trùng.`);
    const original: unknown = JSON.parse(originals[index]);
    specifications.set(key, specText(original) === value ? original : value.trim());
  }
  return { category_id: data.get('category_id'), brand_id: data.get('brand_id'),
    official_source_url: data.get('official_source_url'), specifications: Object.fromEntries(specifications) };
}

function ProductFields({ product, options }: { product?: Product; options: Options }) {
  const [category, setCategory] = useState(product?.category_id ?? '');
  const [brand, setBrand] = useState(product?.brand_id ?? '');
  const inactive = options.categories.some(item => item.id === category && !item.is_active)
    || options.brands.some(item => item.id === brand && !item.is_active);
  const choices = (items: Choice[], selected: string) => items
    .filter(item => item.is_active || item.id === selected)
    .map(item => <option key={item.id} value={item.id} disabled={!item.is_active}>
      {item.name}{item.is_active ? '' : ' (đã ngừng sử dụng)'}
    </option>);
  return <>
    <div className="ca-form-grid">
      <label>Danh mục<select name="category_id" required value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">Chọn danh mục</option>{choices(options.categories, category)}
      </select></label>
      <label>Thương hiệu<select name="brand_id" required value={brand} onChange={event => setBrand(event.target.value)}>
        <option value="">Chọn thương hiệu</option>{choices(options.brands, brand)}
      </select></label>
    </div>
    {inactive && <p className="ca-help">Chọn danh mục và thương hiệu đang sử dụng để lưu thay đổi.</p>}
    <Specifications values={product?.specifications ?? {}} />
    <label>URL nguồn (không bắt buộc)<input type="url" name="official_source_url" maxLength={2048}
      defaultValue={product?.official_source_url ?? ''} placeholder="https://…" /></label>
  </>;
}

function ProductThumb({ src }: { src?: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <span className="ca-row-icon"><Icon name="box" size={17} /></span>;
  }
  return (
    <span className="ca-prod-thumb">
      <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
    </span>
  );
}

function formatPriceRange(minPrice?: string | number | null, maxPrice?: string | number | null): string {
  const minText = moneyVnd(minPrice);
  const maxText = moneyVnd(maxPrice);
  if (!minText) return 'Chưa có giá';
  if (!maxText || minText === maxText) return minText;
  return `${minText} – ${maxText}`;
}

function readHashParam(key: string): string {
  if (typeof window === 'undefined') return '';
  const query = window.location.hash.split('?')[1] ?? '';
  return new URLSearchParams(query).get(key) ?? '';
}

function Products() {
  const [options, setOptions] = useState<Options>(emptyOptions);
  const [optionsError, setOptionsError] = useState('');
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [category, setCategory] = useState(() => readHashParam('category_id'));
  const [brand, setBrand] = useState(() => readHashParam('brand_id'));

  useEffect(() => {
    const controller = new AbortController();
    setOptionsLoading(true);
    setOptionsError('');
    readAdminCatalog<Options>('product-options', controller.signal).then(result => {
      if (!controller.signal.aborted) setOptions(result);
    }).catch(error => {
      if (!controller.signal.aborted) setOptionsError(error instanceof Error ? error.message : 'Không tải được danh mục và thương hiệu.');
    }).finally(() => {
      if (!controller.signal.aborted) setOptionsLoading(false);
    });
    return () => controller.abort();
  }, [retry]);

  const filterOptions = (items: Choice[]) => items.map(item => <option key={item.id} value={item.id}>{item.name}</option>);
  const filters = <>
    <select aria-label="Lọc theo danh mục" value={category} onChange={event => setCategory(event.target.value)}>
      <option value="">Mọi danh mục</option>{filterOptions(options.categories)}
    </select>
    <select aria-label="Lọc theo thương hiệu" value={brand} onChange={event => setBrand(event.target.value)}>
      <option value="">Mọi thương hiệu</option>{filterOptions(options.brands)}
    </select>
  </>;

  return <>
    {optionsError && <p className="ca-form-error">
      Không tải được danh mục và thương hiệu. <button type="button" className="ca-text-button"
        onClick={() => setRetry(previous => previous + 1)}>Tải lại bộ lọc</button>
    </p>}
    <CatalogManager<Product> resource="products" noun="sản phẩm" codeLength={160} nameLength={255}
      statusLabels={{ active: 'Đang kinh doanh', inactive: 'Ngừng kinh doanh', enable: 'Bán lại', disable: 'Ngừng kinh doanh' }}
      extraFilters={{ category_id: category, brand_id: brand }} filterControls={filters}
      onClearExtraFilters={() => { setCategory(''); setBrand(''); }}
      createDisabled={optionsLoading || Boolean(optionsError)}
      extraStat={summary => ({
        label: 'Chưa có SKU hoạt động',
        value: (summary.withoutActiveVariant ?? 0).toLocaleString('vi-VN'),
        hint: summary.withoutActiveVariant ? 'Cần cấu hình biến thể để bán' : 'Tất cả sản phẩm đang bán đều có SKU',
        tone: summary.withoutActiveVariant ? 'amber' : 'green',
      })}
      renderIcon={product => <ProductThumb src={product.image_url} />}
      columns={[
        {
          title: 'Phân loại',
          cell: product => (
            <div className="ca-prod-taxonomy">
              <span className="ca-prod-cat">{product.category_name}</span>
              <span className="ca-prod-brand">{product.brand_name}</span>
            </div>
          ),
        },
        {
          title: 'Phiên bản & Kho',
          cell: product => {
            const activeSku = product.active_variant_count ?? (product.has_active_variant ? 1 : 0);
            const totalSku = product.variant_count ?? activeSku;
            const stock = product.total_stock ?? 0;
            return (
              <div className="ca-count-stack">
                <span className={`ca-sku-pill${activeSku > 0 ? ' has-sku' : ' no-sku'}`}>
                  {activeSku > 0 ? `${activeSku}/${totalSku} SKU` : 'Chưa có SKU'}
                </span>
                {activeSku > 0 && (
                  <small className={stock <= 0 ? 'ca-stock-empty' : stock <= 5 ? 'ca-stock-low' : ''}>
                    Khả dụng: {stock.toLocaleString('vi-VN')} sp
                  </small>
                )}
              </div>
            );
          },
        },
        {
          title: 'Khoảng giá',
          cell: product => <strong className="ca-prod-price">{formatPriceRange(product.min_price, product.max_price)}</strong>,
        },
      ]}
      extraRowActions={product => (
        <a
          className="ca-text-button"
          href={`#/san-pham/${encodeURIComponent(product.id)}`}
          title={`Mở trang sản phẩm ${product.name}`}
        >
          Xem bán
        </a>
      )}
      confirmStatusNote={product =>
        product.is_active && (product.active_variant_count ?? 0) > 0 ? (
          <p className="ca-confirm-warn">
            <Icon name="info" size={16} />
            <span>
              Sản phẩm này có <strong>{product.active_variant_count} SKU</strong> đang hoạt động
              {(product.total_stock ?? 0) > 0 ? ` với tổng tồn khả dụng ${product.total_stock} sp` : ''}. Khi ngừng kinh
              doanh, sản phẩm sẽ ẩn khỏi cửa hàng.
            </span>
          </p>
        ) : null
      }
      csvColumns={[
        { header: 'Slug / Mã', value: p => p.code },
        { header: 'Tên sản phẩm', value: p => p.name },
        { header: 'Danh mục', value: p => p.category_name },
        { header: 'Thương hiệu', value: p => p.brand_name },
        { header: 'SKU hoạt động', value: p => p.active_variant_count ?? 0 },
        { header: 'Tồn khả dụng', value: p => p.total_stock ?? 0 },
        { header: 'Khoảng giá', value: p => formatPriceRange(p.min_price, p.max_price) },
        { header: 'Trạng thái', value: p => p.is_active ? 'Đang kinh doanh' : 'Ngừng kinh doanh' },
      ]}
      extraFields={product => <ProductFields product={product} options={options} />}
      readExtraFields={readProductFields} />
  </>;
}

export const productSection: CatalogSection[] = [
  { resource: 'products', title: 'Quản lý thông tin sản phẩm', label: 'Sản phẩm', Content: Products },
];
