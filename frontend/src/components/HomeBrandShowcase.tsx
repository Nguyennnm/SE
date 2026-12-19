import { useEffect, useState } from 'react';
import { getBrands } from '../services/productApi';
import { Icon } from './Icon';

interface BrandMeta {
  accent: string;
  bg: string;
  subtitle: string;
  logo?: string;
  wide?: boolean;
}

const brandStyles: Record<string, BrandMeta> = {
  Apple: { accent: '#1d1d1f', bg: '#f4f6fa', subtitle: 'MacBook · iPhone · iPad', logo: '/brands/apple.svg' },
  ASUS: { accent: '#00539b', bg: '#eef4ff', subtitle: 'Zenbook · ROG · Vivobook', logo: '/brands/asus.svg', wide: true },
  Lenovo: { accent: '#c9232c', bg: '#fff2f2', subtitle: 'ThinkPad · Legion · IdeaPad', logo: '/brands/lenovo.svg', wide: true },
  Dell: { accent: '#007db8', bg: '#eef7fc', subtitle: 'XPS · Inspiron · Latitude', logo: '/brands/dell.svg', wide: true },
  HP: { accent: '#0096d6', bg: '#eef8fd', subtitle: 'Pavilion · Victus · Envy', logo: '/brands/hp.svg' },
  Acer: { accent: '#5a9e1f', bg: '#f3faeb', subtitle: 'Nitro · Swift · Aspire', logo: '/brands/acer.svg', wide: true },
  MSI: { accent: '#c8102e', bg: '#fff1f3', subtitle: 'Gaming & Creator', logo: '/brands/msi.svg', wide: true },
  Samsung: { accent: '#1428a0', bg: '#eff2ff', subtitle: 'Galaxy S · Z · Tab', logo: '/brands/samsung.svg', wide: true },
  Xiaomi: { accent: '#ff6900', bg: '#fff4ec', subtitle: 'Smartphone & Tablet', logo: '/brands/xiaomi.svg' },
  OPPO: { accent: '#0f7b3e', bg: '#edf9f2', subtitle: 'Reno · Find Series', logo: '/brands/oppo.svg', wide: true },
  HONOR: { accent: '#1b55cc', bg: '#eff4ff', subtitle: 'Magic & X Series', logo: '/brands/honor.svg', wide: true },
  LG: { accent: '#a50034', bg: '#fdf1f5', subtitle: 'Gram Siêu Nhẹ', logo: '/brands/lg.svg' },
  Microsoft: { accent: '#0078d4', bg: '#eef6fc', subtitle: 'Surface · Windows', logo: '/brands/microsoft.svg' },
  Gigabyte: { accent: '#d9531e', bg: '#fff3ed', subtitle: 'Gaming & Hiệu năng', logo: '/brands/gigabyte.svg', wide: true },
  Thunderobot: { accent: '#1e3a8a', bg: '#eef2fa', subtitle: 'Laptop Gaming', logo: '/brands/thunderobot.svg' },
};

interface Props {
  onSelectBrand: (brand: string) => void;
}

export function HomeBrandShowcase({ onSelectBrand }: Props) {
  const [brands, setBrands] = useState<string[]>([]);
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});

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
          const showLogo = Boolean(meta.logo && !failedLogos[brand]);
          const monogram = brand.slice(0, 2).toUpperCase();
          return (
            <button
              type="button"
              key={brand}
              className="home-brand-card"
              onClick={() => onSelectBrand(brand)}
            >
              <span
                className={`home-brand-badge${showLogo ? ' has-logo' : ''}${meta.wide ? ' is-wide' : ''}`}
                style={{ color: meta.accent, background: showLogo ? '#fff' : meta.bg }}
                aria-hidden="true"
              >
                {showLogo ? (
                  <img
                    src={meta.logo}
                    alt=""
                    loading="lazy"
                    onError={() => setFailedLogos(prev => ({ ...prev, [brand]: true }))}
                  />
                ) : (
                  monogram
                )}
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
