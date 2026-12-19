import { useEffect, useState } from 'react';
import { getBrands } from '../services/productApi';
import { Icon } from './Icon';

const brandStyles: Record<string, { accent: string; bg: string; subtitle: string }> = {
  Apple: { accent: '#1d1d1f', bg: '#f2f4f8', subtitle: 'MacBook · iPhone · iPad' },
  ASUS: { accent: '#00539b', bg: '#ebf3ff', subtitle: 'Zenbook · ROG · Vivobook' },
  Lenovo: { accent: '#c9232c', bg: '#fff0f1', subtitle: 'ThinkPad · Legion · IdeaPad' },
  Dell: { accent: '#007db8', bg: '#ebf6fc', subtitle: 'XPS · Inspiron · Latitude' },
  HP: { accent: '#0096d6', bg: '#eaf7fd', subtitle: 'Pavilion · Victus · Envy' },
  Acer: { accent: '#5a9e1f', bg: '#f1f9e8', subtitle: 'Nitro · Swift · Aspire' },
  MSI: { accent: '#c8102e', bg: '#fff0f2', subtitle: 'Gaming & Creator' },
  Samsung: { accent: '#1428a0', bg: '#edf0ff', subtitle: 'Galaxy S · Z · Tab' },
  Xiaomi: { accent: '#ff6900', bg: '#fff3ea', subtitle: 'Smartphone & Tablet' },
  OPPO: { accent: '#0f7b3e', bg: '#eaf8f0', subtitle: 'Reno · Find Series' },
  HONOR: { accent: '#1b55cc', bg: '#edf3ff', subtitle: 'Magic & X Series' },
  LG: { accent: '#a50034', bg: '#fdf0f4', subtitle: 'Gram Siêu Nhẹ' },
  Gigabyte: { accent: '#d9531e', bg: '#fff2ec', subtitle: 'Gaming & Hiệu năng' },
  Thunderobot: { accent: '#233a6b', bg: '#eef2fa', subtitle: 'Laptop Gaming' },
};

interface Props {
  onSelectBrand: (brand: string) => void;
}

export function HomeBrandShowcase({ onSelectBrand }: Props) {
  const [brands, setBrands] = useState<string[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    getBrands(controller.signal)
      .then(list => {
        if (!controller.signal.aborted) {
          setBrands(list.filter(brand => brand && brand !== 'Chưa xác định'));
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  if (!brands.length) return null;

  return (
    <section className="home-brands" aria-label="Mua sắm theo thương hiệu">
      <div className="home-section-heading">
        <div className="home-shelf-title">
          <span className="home-section-icon">
            <Icon name="shield" size={19} />
          </span>
          <h2>Mua sắm theo thương hiệu</h2>
        </div>
        <span className="home-brand-count">{brands.length} thương hiệu chính hãng</span>
      </div>
      <div className="home-brand-grid">
        {brands.map(brand => {
          const meta = brandStyles[brand] ?? {
            accent: '#1957d5',
            bg: '#eef4ff',
            subtitle: 'Chính hãng',
          };
          const monogram = brand.slice(0, 2).toUpperCase();
          return (
            <button
              type="button"
              key={brand}
              className="home-brand-card"
              onClick={() => onSelectBrand(brand)}
            >
              <span
                className="home-brand-badge"
                style={{ color: meta.accent, background: meta.bg }}
                aria-hidden="true"
              >
                {monogram}
              </span>
              <span className="home-brand-text">
                <strong>{brand}</strong>
                <small>{meta.subtitle}</small>
              </span>
              <Icon name="chevron" size={14} />
            </button>
          );
        })}
      </div>
    </section>
  );
}
