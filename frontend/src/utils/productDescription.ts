// Chuẩn hóa mô tả chi tiết sản phẩm (UC16):
// - Bỏ thương hiệu nguồn "Phong Vũ" (đổi sang "TechStore")
// - Ghép lại các dòng bị ngắt giữa câu do thẻ inline khi thu thập dữ liệu
// - Xen kẽ hình ảnh sản phẩm theo đúng thứ tự display_order kèm chú thích tương ứng

export type DescriptionBlock =
  | { type: 'heading'; level: 2 | 3; text: string }
  | { type: 'feature'; label: string; body: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'image'; src: string; alt: string; caption?: string; order: number };

export interface DescriptionContext {
  hasEditorialDescription?: boolean;
  brand?: string;
  category?: string;
  warranty?: string;
  ramGb?: number | null;
  storage?: string;
  specs?: Record<string, unknown>;
}

const ROMAN_HEADING = /^(I|II|III|IV|V)\.\s+\S/;
const NUMBERED_HEADING = /^\d+\.\s+\S/;
const COLON_LABEL = /^[^.:!?]{3,70}:\s*$/;
const SENTENCE_END = /[.!?…"”]$/;
const STARTS_PUNCT = /^[,.;:)\]\-%!?]/;
const STARTS_LOWER_OR_DIGIT = /^[\p{Ll}0-9]/u;
const ENDS_HANGING = /(?:^|\s)(?:của|tại|với|và|như|là|các|một|chiếc|dòng|hệ thống|cửa hàng|showroom|website|trang web|trang|những|cho|trong|trên|đến|từ|bởi|cùng|hay|hoặc|nhờ|khi|để|về|vào|ra|qua|theo|gồm|nhất|hơn|rất|khá|cũng|đã|đang|sẽ|có|được|mang|tích hợp|trang bị|sở hữu|hỗ trợ|Laptop|Điện thoại|Máy tính bảng|Asus|ASUS|Acer|Dell|HP|Lenovo|MSI|Apple|Samsung|LG|Xiaomi|OPPO|MacBook|iPhone|iPad)$/i;

function isStructuralHeading(line: string): boolean {
  return ROMAN_HEADING.test(line) || NUMBERED_HEADING.test(line) || COLON_LABEL.test(line);
}

export function sanitizeBranding(text: string): string {
  return text
    .replace(/phongvu\.vn/gi, 'techstore.vn')
    .replace(/phong\s*v[uũ]/gi, 'TechStore')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function sanitizeDescriptionLines(raw?: string | null): string[] {
  if (!raw) return [];
  const rawLines = raw
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const merged: string[] = [];
  for (const line of rawLines) {
    if (!merged.length) {
      merged.push(line);
      continue;
    }
    const prev = merged[merged.length - 1];
    if (STARTS_PUNCT.test(line)) {
      merged[merged.length - 1] = `${prev}${line}`;
      continue;
    }
    const heading = isStructuralHeading(line);
    const prevHeading = isStructuralHeading(prev);
    if (!prevHeading && !SENTENCE_END.test(prev)) {
      // Dòng trước ngắn chỉ được nối khi dòng sau cũng là mảnh câu; dòng sau là câu dài hoàn chỉnh
      // thì dòng trước là tiêu đề (vd. "Đặc điểm nổi bật").
      const shortFragment = prev.length < 22 && !(SENTENCE_END.test(line) && line.length >= 40);
      if (!heading && (ENDS_HANGING.test(prev) || STARTS_LOWER_OR_DIGIT.test(line) || shortFragment)) {
        merged[merged.length - 1] = `${prev} ${line}`;
        continue;
      }
    }
    merged.push(line);
  }

  return merged.map(sanitizeBranding).filter(Boolean);
}

export function sanitizeDescriptionText(raw?: string | null): string {
  return sanitizeDescriptionLines(raw).join('\n');
}

// Mô tả không đánh số (vd. iPhone 16): tiêu đề là dòng ngắn không chấm câu (hoặc câu hỏi ngắn)
// mà dòng ngay sau là một câu hoàn chỉnh. Dòng ngắn đứng trước một tiêu đề khác là chú thích ảnh.
function isPlainHeading(line: string, next?: string): boolean {
  if (!next || line.length > 90 || line.length < 4) return false;
  if (SENTENCE_END.test(line) && !line.endsWith('?')) return false;
  return next.length >= 60 || (SENTENCE_END.test(next) && !next.endsWith('?') && next.length >= 40);
}

const isShortSentence = (line: string) => SENTENCE_END.test(line) && !line.endsWith('?') && line.length <= 120;

function isCaptionCandidate(line: string): boolean {
  if (isStructuralHeading(line)) return false;
  if (SENTENCE_END.test(line)) return false;
  return line.length >= 16 && line.length <= 140;
}

function buildStructuredSpecOverview(
  lines: string[],
  orderedImages: string[],
  productName: string,
  context: DescriptionContext
): DescriptionBlock[] | null {
  const specs = context.specs ?? {};
  const val = (...keys: string[]): string => {
    for (const key of keys) {
      const raw = specs[key];
      if (typeof raw === 'string' || typeof raw === 'number') {
        const cleaned = sanitizeBranding(String(raw));
        if (cleaned) return cleaned;
      }
    }
    return '';
  };

  type FeatureRow = { label: string; body: string };
  type SpecSection = { title: string; rows: FeatureRow[] };
  const addRow = (rows: FeatureRow[], label: string, body: string) => {
    if (!body) return;
    if (rows.some((r) => r.body.toLowerCase() === body.toLowerCase())) return;
    rows.push({ label, body });
  };

  const perfRows: FeatureRow[] = [];
  addRow(perfRows, 'Vi xử lý', val('cpu_chipset', 'cpu', 'chipset'));
  addRow(perfRows, 'Card đồ họa', val('gpu'));
  const ramVal = val('ram') || (context.ramGb ? `${context.ramGb}GB` : '');
  addRow(perfRows, 'RAM', ramVal);
  const storageRaw = val('ssd', 'storage') || (context.storage ? sanitizeBranding(context.storage) : '');
  if (storageRaw && !ramVal.toLowerCase().includes(storageRaw.toLowerCase())) {
    addRow(perfRows, val('ssd') ? 'Ổ cứng SSD' : 'Bộ nhớ lưu trữ', storageRaw);
  }
  addRow(perfRows, 'Nhu cầu sử dụng', val('usage'));

  const displayRows: FeatureRow[] = [];
  const mainDisplay = val('display', 'screen');
  addRow(displayRows, 'Màn hình', mainDisplay);
  const screenSize = val('screen_size');
  if (screenSize && !mainDisplay.toLowerCase().includes(screenSize.toLowerCase())) {
    addRow(displayRows, 'Kích thước màn hình', screenSize);
  }
  const screenTech = val('screen_tech');
  if (screenTech && !mainDisplay.toLowerCase().includes(screenTech.toLowerCase())) {
    addRow(displayRows, 'Công nghệ tấm nền', screenTech);
  }
  const resolution = val('resolution');
  if (resolution && !mainDisplay.toLowerCase().includes(resolution.toLowerCase())) {
    addRow(displayRows, 'Độ phân giải', resolution);
  }
  const refreshRate = val('refresh_rate');
  if (refreshRate && !mainDisplay.toLowerCase().includes(refreshRate.toLowerCase())) {
    addRow(displayRows, 'Tần số quét', refreshRate);
  }
  addRow(displayRows, 'Độ sáng', val('brightness'));

  const mediaRows: FeatureRow[] = [];
  addRow(mediaRows, 'Camera sau', val('rear_camera'));
  addRow(mediaRows, 'Camera trước', val('front_camera'));
  addRow(mediaRows, val('webcam') ? 'Webcam' : 'Camera', val('webcam', 'camera'));
  addRow(mediaRows, 'Pin', val('battery'));
  addRow(mediaRows, 'Công suất sạc', val('charging_power'));
  addRow(mediaRows, 'Cổng kết nối', val('ports'));
  const wireless = [val('wireless_connectivity'), val('connectivity')]
    .filter(Boolean)
    .filter((item, idx, arr) => arr.findIndex((x) => x.toLowerCase() === item.toLowerCase()) === idx)
    .join(', ');
  addRow(mediaRows, 'Kết nối không dây', wireless);

  const designRows: FeatureRow[] = [];
  addRow(designRows, 'Hệ điều hành', val('os'));
  addRow(designRows, 'Màu sắc', val('color'));
  addRow(designRows, 'Kích thước', val('dimensions', 'dimensions_weight'));
  addRow(designRows, 'Trọng lượng', val('weight'));
  if (context.brand) addRow(designRows, 'Thương hiệu', sanitizeBranding(context.brand));
  const warrantyVal = context.warranty ? sanitizeBranding(context.warranty) : val('warranty');
  addRow(designRows, 'Bảo hành', warrantyVal);

  const sections: SpecSection[] = [
    { title: 'Hiệu năng & Bộ nhớ', rows: perfRows },
    { title: 'Màn hình & Hiển thị', rows: displayRows },
    { title: 'Camera, Pin & Kết nối', rows: mediaRows },
    { title: 'Thiết kế, Phần mềm & Bảo hành', rows: designRows },
  ].filter((sec) => sec.rows.length > 0);

  if (!sections.length) return null;

  const cleanProductName = sanitizeBranding(productName) || productName;
  const blocks: DescriptionBlock[] = [];
  if (lines.length) {
    blocks.push({ type: 'heading', level: 2, text: 'Tổng quan sản phẩm' });
    for (const line of lines) {
      blocks.push({ type: 'paragraph', text: line });
    }
  } else {
    blocks.push({ type: 'heading', level: 2, text: `Tổng quan cấu hình ${cleanProductName}` });
  }

  let imgCursor = 0;
  const takeImage = (caption?: string): DescriptionBlock | null => {
    if (imgCursor >= orderedImages.length) return null;
    const src = orderedImages[imgCursor++];
    return {
      type: 'image',
      src,
      alt: caption || `${cleanProductName} - Hình ${imgCursor}`,
      caption,
      order: imgCursor,
    };
  };

  for (const sec of sections) {
    blocks.push({ type: 'heading', level: 3, text: sec.title });
    for (const row of sec.rows) {
      blocks.push({ type: 'feature', label: row.label, body: row.body });
    }
    const img = takeImage(`${cleanProductName} - ${sec.title}`);
    if (img) blocks.push(img);
  }

  while (imgCursor < orderedImages.length) {
    const img = takeImage();
    if (img) blocks.push(img);
  }

  return blocks;
}

export function buildDescriptionBlocks(
  rawDescription: string | undefined,
  images: string[],
  productName: string,
  context?: DescriptionContext
): DescriptionBlock[] {
  const lines = sanitizeDescriptionLines(rawDescription);
  const orderedImages: string[] = [];
  for (const url of images) {
    const clean = url.trim();
    if (clean && !orderedImages.includes(clean)) orderedImages.push(clean);
  }

  if (context?.hasEditorialDescription === false) {
    const structured = buildStructuredSpecOverview(lines, orderedImages, productName, context);
    if (structured) return structured;
  }

  if (!lines.length) {
    return orderedImages.map((src, i) => ({
      type: 'image',
      src,
      alt: `${productName} - Hình ${i + 1}`,
      order: i + 1,
    }));
  }

  // Bước 1: chuyển các dòng thành block có cấu trúc (heading, feature, caption/paragraph)
  type DraftBlock =
    | { type: 'heading'; level: 2 | 3; text: string }
    | { type: 'feature'; label: string; body: string }
    | { type: 'caption'; text: string }
    | { type: 'list'; items: string[] }
    | { type: 'paragraph'; text: string };

  // Mô tả có tiêu đề đánh số (I., 1., "Nhãn:") giữ nguyên cách tách cũ;
  // mô tả không đánh số thì nhận tiêu đề theo isPlainHeading.
  const plainLayout = !lines.some(isStructuralHeading);
  // Bảng thông số chép từ nguồn (dòng "Thông số …" trở đi) có tab Thông số riêng: giữ dạng đoạn văn.
  const specStart = lines.findIndex((l) => /^Thông số(\s|$)/i.test(l));
  const plainEnd = specStart === -1 ? lines.length : specStart;

  const draft: DraftBlock[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (plainLayout && specStart !== -1 && i >= plainEnd) {
      // Phần thông số: dòng đầu làm tiêu đề, các dòng sau giữ nguyên dạng đoạn ngắn (không ăn ảnh)
      draft.push(i === plainEnd ? { type: 'heading', level: 3, text: line } : { type: 'paragraph', text: line });
    } else if (plainLayout && isPlainHeading(line, lines[i + 1])) {
      draft.push({ type: 'heading', level: 3, text: line });
      // Ngay sau tiêu đề là từ 3 câu ngắn trở lên → danh sách gạch đầu dòng
      let j = i + 1;
      while (j < lines.length && isShortSentence(lines[j])) j++;
      if (j - (i + 1) >= 3) {
        draft.push({ type: 'list', items: lines.slice(i + 1, j) });
        i = j - 1;
      }
    } else if (ROMAN_HEADING.test(line)) {
      draft.push({ type: 'heading', level: 2, text: line });
    } else if (NUMBERED_HEADING.test(line)) {
      draft.push({ type: 'heading', level: 3, text: line });
    } else if (COLON_LABEL.test(line)) {
      const next = lines[i + 1];
      if (next && !isStructuralHeading(next)) {
        draft.push({ type: 'feature', label: line.replace(/:\s*$/, ''), body: next });
        i++;
      } else {
        draft.push({ type: 'heading', level: 3, text: line.replace(/:\s*$/, '') });
      }
    } else if (isCaptionCandidate(line)) {
      draft.push({ type: 'caption', text: line });
    } else {
      draft.push({ type: 'paragraph', text: line });
    }
  }

  const hasCaption = draft.some((b) => b.type === 'caption');
  const hasNumberedHeading = !plainLayout && draft.some((b) => b.type === 'heading' && b.level === 3);

  const blocks: DescriptionBlock[] = [];
  let imgCursor = 0;
  const takeImage = (caption?: string): DescriptionBlock | null => {
    if (imgCursor >= orderedImages.length) return null;
    const src = orderedImages[imgCursor++];
    return {
      type: 'image',
      src,
      alt: caption || `${productName} - Hình ${imgCursor}`,
      caption,
      order: imgCursor,
    };
  };

  let pendingSectionImage = false;
  for (const item of draft) {
    if (item.type === 'caption') {
      const img = takeImage(item.text);
      if (img) {
        blocks.push(img);
      } else {
        blocks.push({ type: 'paragraph', text: item.text });
      }
      continue;
    }

    if (item.type === 'heading') {
      // Trước phần thông số: đặt nốt các ảnh chưa dùng để ảnh luôn nằm trong phần mô tả
      if (plainLayout && specStart !== -1 && item.text === lines[plainEnd]) {
        for (let img = takeImage(); img; img = takeImage()) blocks.push(img);
      }
      blocks.push(item);
      pendingSectionImage = !hasCaption && hasNumberedHeading && item.level === 3;
      continue;
    }

    blocks.push(item);
    if (pendingSectionImage && item.type === 'paragraph') {
      const img = takeImage();
      if (img) blocks.push(img);
      pendingSectionImage = false;
    }
  }

  // Nếu mô tả ngắn (chưa có ảnh xen kẽ nào) mà sản phẩm có gallery, hiển thị ảnh theo đúng thứ tự
  if (imgCursor === 0 && orderedImages.length > 0) {
    while (imgCursor < orderedImages.length) {
      const img = takeImage();
      if (img) blocks.push(img);
    }
  }

  return blocks;
}
