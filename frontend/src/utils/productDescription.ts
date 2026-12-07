// Chuẩn hóa mô tả chi tiết sản phẩm (UC16):
// - Bỏ thương hiệu nguồn "Phong Vũ" (đổi sang "TechStore")
// - Ghép lại các dòng bị ngắt giữa câu do thẻ inline khi thu thập dữ liệu
// - Xen kẽ hình ảnh sản phẩm theo đúng thứ tự display_order kèm chú thích tương ứng

export type DescriptionBlock =
  | { type: 'heading'; level: 2 | 3; text: string }
  | { type: 'feature'; label: string; body: string }
  | { type: 'paragraph'; text: string }
  | { type: 'image'; src: string; alt: string; caption?: string; order: number };

const ROMAN_HEADING = /^(I|II|III|IV|V)\.\s+\S/;
const NUMBERED_HEADING = /^\d+\.\s+\S/;
const COLON_LABEL = /^[^.:!?]{3,70}:\s*$/;
const SENTENCE_END = /[.!?…"”]$/;
const STARTS_PUNCT = /^[,.;:)\]\-%!?]/;
const STARTS_LOWER_OR_DIGIT = /^[\p{Ll}0-9]/u;
const ENDS_HANGING = /(?:^|\s)(?:của|tại|với|và|như|là|các|một|chiếc|dòng|hệ thống|cửa hàng|showroom|website|trang web|những|cho|trong|trên|đến|từ|bởi|cùng|hay|hoặc|nhờ|khi|để|về|vào|ra|qua|theo|gồm|nhất|hơn|rất|khá|cũng|đã|đang|sẽ|có|được|mang|tích hợp|trang bị|sở hữu|hỗ trợ|Laptop|Điện thoại|Máy tính bảng|Asus|ASUS|Acer|Dell|HP|Lenovo|MSI|Apple|Samsung|LG|Xiaomi|OPPO|MacBook|iPhone|iPad)$/i;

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
      if (!heading && (ENDS_HANGING.test(prev) || STARTS_LOWER_OR_DIGIT.test(line) || prev.length < 22)) {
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

function isCaptionCandidate(line: string): boolean {
  if (isStructuralHeading(line)) return false;
  if (SENTENCE_END.test(line)) return false;
  return line.length >= 16 && line.length <= 140;
}

export function buildDescriptionBlocks(
  rawDescription: string | undefined,
  images: string[],
  productName: string
): DescriptionBlock[] {
  const lines = sanitizeDescriptionLines(rawDescription);
  const orderedImages: string[] = [];
  for (const url of images) {
    const clean = url.trim();
    if (clean && !orderedImages.includes(clean)) orderedImages.push(clean);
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
    | { type: 'paragraph'; text: string };

  const draft: DraftBlock[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (ROMAN_HEADING.test(line)) {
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
  const hasNumberedHeading = draft.some((b) => b.type === 'heading' && b.level === 3);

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
