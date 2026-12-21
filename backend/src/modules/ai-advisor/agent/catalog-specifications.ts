import { catalogText } from './catalog.constraints.js';
import type { StructuredVariant } from '../retrieval/structured.retriever.js';

const fields = [
  ['chip', 'Chip xử lý', /\b(?:chip(?:set)?|vi xu ly|cpu)\b/],
  ['display', 'Màn hình', /\b(?:man hinh|kich thuoc man|oled|amoled)\b/],
  ['refresh', 'Tần số quét', /\b(?:tan so quet|may hz|bao nhieu hz)\b/],
  ['storage', 'Dung lượng lưu trữ', /\b(?:o cung|luu tru|ssd|bo nho trong|dung luong bo nho)\b/],
  ['ram', 'RAM', /\b(?:ram|ddr[345])\b/],
  ['gpu', 'GPU', /\b(?:gpu|card do hoa)\b/],
  ['rearCamera', 'Camera sau', /\b(?:camera sau|camera chinh)\b/],
  ['frontCamera', 'Camera trước', /\b(?:camera truoc|camera selfie)\b/],
  ['battery', 'Pin', /\b(?:pin|thoi luong pin|mah)\b/],
  ['charging', 'Sạc', /\b(?:sac|cong usb|usb c|magsafe)\b/],
  ['os', 'Hệ điều hành', /\b(?:he dieu hanh|phien ban ios|phien ban android)\b/],
] as const;

type Field = (typeof fields)[number][0];
const overviewFields = new Set<Field>(['chip', 'display', 'storage', 'rearCamera', 'frontCamera', 'battery', 'os']);
const number = new Intl.NumberFormat('vi-VN');

function readText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim().replace(/\s+/g, ' ');
  return text && !/^(?:n\/a|—|-|chưa có dữ liệu)$/iu.test(text) ? text : null;
}

function specValue(row: StructuredVariant, field: Field): string | null {
  const details = row.technical_details;
  const spec = (...keys: string[]) => {
    for (const source of [details?.variant, details?.product]) {
      for (const key of keys) {
        const text = readText(source?.[key]);
        if (text) return text;
      }
    }
    return null;
  };
  switch (field) {
    case 'chip': return spec('cpu_chipset', 'cpu', 'chipset') ?? readText(details?.chipset);
    case 'display': return spec('display', 'screen') ?? spec('screen_tech', 'screen_size')
      ?? (details?.screenInches ? number.format(details.screenInches) + ' inch' : null);
    case 'refresh': return spec('refresh_rate');
    case 'storage': return row.storage_gb == null ? null : number.format(row.storage_gb) + ' GB';
    case 'ram': return row.ram_gb == null ? null : number.format(row.ram_gb) + ' GB';
    case 'gpu': return readText(row.gpu);
    case 'rearCamera': return spec('rear_camera', 'camera');
    case 'frontCamera': return spec('front_camera');
    case 'battery': return spec('battery');
    case 'charging': return spec('charging_power');
    case 'os': return spec('os');
  }
}

export function isTechnicalOverview(message: string): boolean {
  return /\b(?:thong tin ky thuat|thong so(?: ky thuat)?|cau hinh cua|cau hinh the nao)\b/.test(catalogText(message));
}

export function requestedTechnicalFields(message: string): Set<Field> {
  const text = catalogText(message);
  const requested = new Set(fields.filter(([, , pattern]) => pattern.test(text)).map(([field]) => field));
  if (/\bcamera\b/.test(text) && !requested.has('rearCamera') && !requested.has('frontCamera')) {
    requested.add('rearCamera');
    requested.add('frontCamera');
  }
  return requested;
}

export function summarizeSpecifications(variants: StructuredVariant[], message: string) {
  const requested = requestedTechnicalFields(message);
  const fieldsToShow = requested.size ? requested : overviewFields;
  const lines: string[] = [];
  const missing: string[] = [];
  for (const [field, label] of fields) {
    if (!fieldsToShow.has(field)) continue;
    // Screen descriptions often include refresh rate already; honor an explicit request for Hz separately.
    const values = [...new Set(variants.map(row => specValue(row, field)).filter((value): value is string => value !== null))];
    if (values.length) lines.push('- **' + label + ':** ' + values.join(' / '));
    else if (requested.has(field)) missing.push(label);
  }
  if (!lines.length && !requested.size) missing.push('Thông số kỹ thuật');
  return { lines, missing };
}
