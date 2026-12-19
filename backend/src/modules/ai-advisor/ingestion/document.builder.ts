import { createHash } from 'node:crypto';
import { parseFragment, type DefaultTreeAdapterTypes } from 'parse5';
import { normalize } from '../../catalog/product.facets.js';
import type { CatalogRow } from './catalog.extractor.js';

const sentenceSegmenter = new Intl.Segmenter('vi', { granularity: 'sentence' });
const hiddenElements = new Set(['script', 'style', 'template', 'noscript']);
const blockElements = new Set(['br', 'div', 'li', 'p', 'section', 'table', 'td', 'th', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const liveField = /(?:^|_)(?:price|pricing|stock|inventory|availability|quantity_on_hand|quantity_reserved|gia_ban|gia_niem_yet|ton_kho|khuyen_mai)(?:_|$)/;
const liveText = /\d[\d.,]*\s*(?:đồng|vnđ|vnd|₫|usd)(?!\p{L})|(?:₫|\$)\s*\d|giá\s*(?::|bán|chỉ|niêm yết|khuyến mãi|hiện tại)|còn hàng|hết hàng|sẵn hàng|tồn kho|out of stock|in stock/iu;

const specAliases = new Map(Object.entries({
  cpu: 'chipset',
  cpu_chipset: 'chipset',
  ram_gb: 'ram',
  bo_nho_ram: 'ram',
  ssd: 'storage',
  storage_gb: 'storage',
  o_cung: 'storage',
  bo_nho_trong: 'storage',
  luu_tru: 'storage',
  screen_inches: 'screen_size',
}));

function textFromHtml(node: DefaultTreeAdapterTypes.Node): string {
  if ('value' in node) return node.value;
  if (!('childNodes' in node) || hiddenElements.has(node.nodeName)) return '';
  const text = node.childNodes.map(textFromHtml).join('');
  return blockElements.has(node.nodeName) ? `\n${text}\n` : text;
}

function cleanText(value: string | null): string {
  if (!value) return '';
  const text = /[<&]/.test(value) ? textFromHtml(parseFragment(value)) : value;
  return text.normalize('NFC');
}

function singleLine(value: string | null): string {
  return cleanText(value).replace(/\s+/g, ' ').trim();
}

function catalogDescription(value: string | null): string {
  return cleanText(value).split(/\r?\n/).flatMap(line =>
    [...sentenceSegmenter.segment(line)].map(({ segment }) => segment.replace(/\s+/g, ' ').trim()),
  ).filter(sentence => sentence && !liveText.test(sentence)).join(' ');
}

function specKey(label: string): string {
  return normalize(label).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

function isLiveField(key: string): boolean {
  return key === 'gia' || liveField.test(key);
}

function formatValue(value: unknown): string {
  if (typeof value === 'string') {
    const text = singleLine(value);
    return liveText.test(text) ? '' : text;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(formatValue).filter(Boolean).join(', ');
  if (value && typeof value === 'object') {
    return formatSpecs(value).map(([, spec]) => `${spec.label}: ${spec.text}`).join('; ');
  }
  return '';
}

type Specification = { label: string; text: string };

function formatSpecs(specs: unknown): Array<[string, Specification]> {
  if (!specs || typeof specs !== 'object' || Array.isArray(specs)) return [];
  const fields: Array<[string, unknown]> = Object.entries(specs);
  const entries: Array<[string, Specification]> = [];
  for (const [rawLabel, value] of fields.sort(([a], [b]) => a.localeCompare(b, 'en'))) {
    const label = singleLine(rawLabel);
    const key = specKey(label);
    if (!key || isLiveField(key)) continue;
    const text = formatValue(value);
    if (text) entries.push([specAliases.get(key) ?? key, { label, text }]);
  }
  return entries;
}

export function buildDocument(row: CatalogRow) {
  const productSpecs = new Map(formatSpecs(row.product_specs));
  const variantSpecs = new Map(formatSpecs(row.variant_specs));
  const specs = new Map([...productSpecs, ...variantSpecs]);

  const model = singleLine(row.model_name);
  const variant = singleLine(row.variant_name);
  const brand = singleLine(row.brand);
  const chipset = variantSpecs.get('chipset')?.text || singleLine(row.chipset) || specs.get('chipset')?.text;
  const ram = row.ram_gb === null ? variantSpecs.get('ram')?.text : `${row.ram_gb} GB`;
  const storage = row.storage_gb === null ? variantSpecs.get('storage')?.text : `${row.storage_gb} GB`;
  const screen = variantSpecs.get('screen_size')?.text || (
    row.screen_inches === null ? specs.get('screen_size')?.text : `${row.screen_inches} inch`
  );
  for (const key of ['chipset', 'ram', 'storage', 'screen_size']) specs.delete(key);

  const title = `${model} - ${variant}`;
  const lines = [
    `Tên sản phẩm: ${model}`,
    `SKU: ${row.sku}`,
    `Phiên bản: ${variant}`,
    `Thương hiệu: ${brand}`,
    `Danh mục: ${singleLine(row.category_name)}`,
    chipset && `Chipset: ${chipset}`,
    ram && `RAM: ${ram}`,
    storage && `Bộ nhớ: ${storage}`,
    screen && `Màn hình: ${screen}`,
    ...[...specs].sort(([a], [b]) => a.localeCompare(b, 'en')).map(([, spec]) => `${spec.label}: ${spec.text}`),
    catalogDescription(row.variant_summary),
    catalogDescription(row.product_summary),
    Array.from(catalogDescription(row.description)).slice(0, 4000).join(''),
  ];
  const content = [...new Set(lines.filter(Boolean))].join('\n');

  return {
    documentKey: `sku:${row.sku}:specifications`,
    documentType: 'specifications' as const,
    variantId: row.variant_id,
    title,
    content,
    contentHash: createHash('sha256').update(content).digest('hex'),
    metadata: {
      productId: row.product_id,
      variantId: row.variant_id,
      sku: row.sku,
      brand,
      category: row.category_code,
      sourceUrl: row.official_source_url,
    },
  };
}
