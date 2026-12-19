import { useState } from 'react';
import type { CatalogSection } from './CatalogSection';
import { CatalogManager } from './CatalogManager';
import { Icon } from '../Icon';

const brandPalette: Record<string, { color: string; bg: string }> = {
  apple: { color: '#1d1d1f', bg: '#f1f3f7' },
  asus: { color: '#00539b', bg: '#eaf3ff' },
  lenovo: { color: '#c9232c', bg: '#fff0f1' },
  dell: { color: '#007db8', bg: '#e9f6fc' },
  hp: { color: '#0096d6', bg: '#e9f7fd' },
  acer: { color: '#5a9e1f', bg: '#f0f9e8' },
  msi: { color: '#c8102e', bg: '#fff0f2' },
  samsung: { color: '#1428a0', bg: '#edf0ff' },
  xiaomi: { color: '#ff6900', bg: '#fff3ea' },
  oppo: { color: '#0f7b3e', bg: '#eaf8f0' },
  honor: { color: '#1b55cc', bg: '#edf3ff' },
  lg: { color: '#a50034', bg: '#fdf0f4' },
  microsoft: { color: '#0078d4', bg: '#ebf5fc' },
  gigabyte: { color: '#d9531e', bg: '#fff2ec' },
  thunderobot: { color: '#1e3a8a', bg: '#eef2fa' },
};

function BrandAvatar({ code, name }: { code: string; name: string }) {
  const [imgFailed, setImgFailed] = useState(false);
  const key = code.toLowerCase();
  const tone = brandPalette[key] ?? { color: '#1740bd', bg: '#eaf0ff' };
  const knownSvg = Object.prototype.hasOwnProperty.call(brandPalette, key);
  const monogram = name.trim().slice(0, 2).toUpperCase();

  return (
    <span
      className="ca-row-icon"
      style={{
        background: knownSvg && !imgFailed ? '#fff' : tone.bg,
        color: tone.color,
        border: knownSvg && !imgFailed ? '1px solid #dce4f1' : 'none',
        fontWeight: 800,
        fontSize: '12px',
        letterSpacing: '-.03em',
      }}
      aria-hidden="true"
    >
      {knownSvg && !imgFailed ? (
        <img
          src={`/brands/${key}.svg`}
          alt=""
          style={{ width: 22, height: 22, objectFit: 'contain' }}
          onError={() => setImgFailed(true)}
        />
      ) : (
        monogram
      )}
    </span>
  );
}

function Brands() {
  return (
    <CatalogManager
      resource="brands"
      noun="thương hiệu"
      codeLength={30}
      nameLength={80}
      extraStat={summary => ({
        label: 'Sản phẩm gắn thương hiệu',
        value: (summary.linkedProducts ?? 0).toLocaleString('vi-VN'),
        hint: 'Tổng dòng sản phẩm thuộc các hãng',
        tone: 'amber',
      })}
      renderIcon={item => <BrandAvatar code={item.code} name={item.name} />}
      columns={[
        {
          title: 'Sản phẩm',
          cell: item => {
            const total = item.product_count ?? 0;
            const active = item.active_product_count ?? 0;
            return (
              <div className="ca-count-stack">
                <span className="ca-count-pill">{total.toLocaleString('vi-VN')} sản phẩm</span>
                {total > 0 && <small>{active.toLocaleString('vi-VN')} đang kinh doanh</small>}
              </div>
            );
          },
        },
        {
          title: 'Mô tả',
          cell: item => <span className="ca-description">{item.description || 'Chưa có mô tả'}</span>,
        },
      ]}
      extraRowActions={item => (
        <a
          className="ca-text-button"
          href={`#/admin/catalog/products?brand_id=${encodeURIComponent(item.id)}`}
          title={`Xem sản phẩm thuộc ${item.name}`}
        >
          Sản phẩm
        </a>
      )}
      confirmStatusNote={item =>
        item.is_active && (item.active_product_count ?? 0) > 0 ? (
          <p className="ca-confirm-warn">
            <Icon name="info" size={16} />
            <span>
              Thương hiệu <strong>{item.name}</strong> hiện có <strong>{item.active_product_count}</strong> sản phẩm
              đang kinh doanh. Ngừng sử dụng sẽ không cho phép chọn thương hiệu này khi tạo/cập nhật sản phẩm mới.
            </span>
          </p>
        ) : null
      }
      csvColumns={[
        { header: 'Mã thương hiệu', value: item => item.code },
        { header: 'Tên thương hiệu', value: item => item.name },
        { header: 'Tổng sản phẩm', value: item => item.product_count ?? 0 },
        { header: 'Sản phẩm đang bán', value: item => item.active_product_count ?? 0 },
        { header: 'Mô tả', value: item => item.description ?? '' },
        { header: 'Trạng thái', value: item => item.is_active ? 'Đang sử dụng' : 'Ngừng sử dụng' },
      ]}
    />
  );
}

export const brandSection: CatalogSection[] = [
  { resource: 'brands', title: 'Quản lý thương hiệu', label: 'Thương hiệu', Content: Brands },
];
