import { useEffect, useState } from 'react';
import type { CatalogSection } from './CatalogSection';
import { CatalogManager } from './CatalogManager';
import { readAdminCatalog, type AdminCatalogRecord } from '../../services/catalogAdminApi';
import './catalog-product.css';

interface Product extends AdminCatalogRecord {
  category_id: string;
  category_name: string;
  brand_id: string;
  brand_name: string;
  specifications: Record<string, unknown>;
  official_source_url: string | null;
  has_active_variant: boolean;
}

interface Choice { id: string; name: string; is_active: boolean }
interface Options { categories: Choice[]; brands: Choice[] }
const emptyOptions: Options = { categories: [], brands: [] };
const specText = (value: unknown) => typeof value === 'string' ? value : JSON.stringify(value);

function Specifications({ values }: { values: Record<string, unknown> }) {
  const [rows, setRows] = useState(() => Object.entries(values).map(([key, value], id) => ({
    id, key, value: specText(value), original: JSON.stringify(value),
  })));
  const [nextId, setNextId] = useState(rows.length);
  return (
    <fieldset className="ca-specifications">
      <legend>Thông số kỹ thuật</legend>
      {rows.map(row => <div key={row.id} className="ca-spec-row">
        <input name="spec_key" maxLength={100} defaultValue={row.key} placeholder="Tên thông số" aria-label="Tên thông số" />
        <input name="spec_value" defaultValue={row.value} placeholder="Giá trị" aria-label="Giá trị thông số" />
        <input name="spec_original" type="hidden" value={row.original} />
        <button type="button" className="ca-text-button" aria-label={`Xóa thông số ${row.key || 'mới'}`}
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

function Products() {
  const [options, setOptions] = useState<Options>(emptyOptions);
  const [optionsError, setOptionsError] = useState('');
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [category, setCategory] = useState('');
  const [brand, setBrand] = useState('');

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
      createDisabled={optionsLoading || Boolean(optionsError)}
      columns={[
        { title: 'Danh mục', cell: product => product.category_name },
        { title: 'Thương hiệu', cell: product => product.brand_name },
        { title: 'Phiên bản', cell: product => product.has_active_variant ? 'Có SKU hoạt động' : 'Chưa có SKU hoạt động' },
      ]}
      extraFields={product => <ProductFields product={product} options={options} />}
      readExtraFields={readProductFields} />
  </>;
}

export const productSection: CatalogSection[] = [
  { resource: 'products', title: 'Quản lý thông tin sản phẩm', label: 'Sản phẩm', Content: Products },
];
