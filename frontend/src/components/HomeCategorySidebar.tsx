import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Category } from '../services/productApi';
import type { CategoryShortcut } from './CategoryMegaMenu';
import {
  categoryIcons,
  fetchCategoryFilters,
  getCachedCategoryFilters,
  megaFacetColumns,
  priceBands,
  type CategoryFilterData,
} from '../utils/categoryFilters';
import { Icon } from './Icon';

interface Props {
  categories: Category[];
  categorySource: string;
  priceCeiling: number | null;
  onBrowse: (category?: Category) => void;
  onSelectShortcut: (category: Category | null, shortcut?: CategoryShortcut) => void;
  onRetryCategories: () => void;
}

type FlyoutResource = { code: string; data?: CategoryFilterData; error?: string };
const VISIBLE_OPTIONS = 7;

function FlyoutGroup({ title, options }: { title: string; options: ReactNode[] }) {
  if (!options.length) return null;
  return (
    <section className="home-flyout-group">
      <h4>{title}</h4>
      <div className="home-flyout-options">{options.slice(0, VISIBLE_OPTIONS)}</div>
      {options.length > VISIBLE_OPTIONS && (
        <details className="home-flyout-more">
          <summary>Xem thêm ({options.length - VISIBLE_OPTIONS})</summary>
          <div className="home-flyout-options">{options.slice(VISIBLE_OPTIONS)}</div>
        </details>
      )}
    </section>
  );
}

export function HomeCategorySidebar({
  categories,
  categorySource,
  priceCeiling,
  onBrowse,
  onSelectShortcut,
  onRetryCategories,
}: Props) {
  const [activeCode, setActiveCode] = useState<string | null>(null);
  const [resource, setResource] = useState<FlyoutResource>();
  const [retry, setRetry] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const activeCategory = activeCode ? categories.find(c => c.code === activeCode) ?? null : null;

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  useEffect(() => {
    if (!activeCode) return;
    const cached = getCachedCategoryFilters(activeCode);
    if (cached) {
      setResource({ code: activeCode, data: cached });
      return;
    }
    const controller = new AbortController();
    setResource({ code: activeCode });
    fetchCategoryFilters(activeCode, controller.signal)
      .then(data => {
        if (!controller.signal.aborted) setResource({ code: activeCode, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setResource({ code: activeCode, error: 'Không tải được bộ lọc danh mục.' });
        }
      });
    return () => controller.abort();
  }, [activeCode, retry]);

  useEffect(() => {
    if (!activeCode) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setActiveCode(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [activeCode]);

  const cancelClose = () => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = undefined;
    }
  };

  const scheduleClose = () => {
    cancelClose();
    closeTimer.current = setTimeout(() => setActiveCode(null), 130);
  };

  const selectAndClose = (category: Category | null, shortcut?: CategoryShortcut) => {
    setActiveCode(null);
    onSelectShortcut(category, shortcut);
  };

  const current = resource?.code === activeCode ? resource : undefined;
  const filters = current?.data;

  const columns =
    activeCategory && filters
      ? megaFacetColumns.map(col =>
          col.flatMap(key => {
            if (key === 'brand') {
              return filters.brands.length
                ? [
                    <FlyoutGroup
                      key="brand"
                      title="Thương hiệu"
                      options={filters.brands.map(brand => (
                        <button
                          type="button"
                          key={brand}
                          onClick={() => selectAndClose(activeCategory, { kind: 'brand', value: brand })}
                        >
                          {brand}
                        </button>
                      ))}
                    />,
                  ]
                : [];
            }
            if (key === 'price') {
              return priceCeiling !== null && priceCeiling > 0
                ? [
                    <FlyoutGroup
                      key="price"
                      title="Phân khúc giá"
                      options={priceBands
                        .filter(band => band.minimum < priceCeiling)
                        .map(band => (
                          <button
                            type="button"
                            key={band.label}
                            onClick={() =>
                              selectAndClose(activeCategory, {
                                kind: 'price',
                                minimum: band.minimum,
                                maximum: band.maximum !== null && band.maximum < priceCeiling ? band.maximum : null,
                              })
                            }
                          >
                            {band.label}
                          </button>
                        ))}
                    />,
                  ]
                : [];
            }
            const facet = filters.facets.find(group => group.key === key);
            if (!facet || !facet.options.length) return [];
            const options =
              facet.options.length > VISIBLE_OPTIONS
                ? [...facet.options].sort((a, b) => b.count - a.count)
                : facet.options;
            return [
              <FlyoutGroup
                key={facet.key}
                title={facet.label}
                options={options.map(option => (
                  <button
                    type="button"
                    key={option.value}
                    onClick={() =>
                      selectAndClose(activeCategory, { kind: 'spec', key: facet.key, value: option.value })
                    }
                  >
                    {option.label}
                  </button>
                ))}
              />,
            ];
          }),
        )
      : [];

  return (
    <div
      className="home-sidebar-wrap"
      ref={wrapRef}
      onPointerEnter={event => {
        if (event.pointerType === 'mouse') cancelClose();
      }}
      onPointerLeave={event => {
        if (event.pointerType === 'mouse') scheduleClose();
      }}
      onKeyDown={event => {
        if (event.key === 'Escape' && activeCode) {
          event.preventDefault();
          setActiveCode(null);
        }
      }}
    >
      <aside className="home-categories" aria-label="Mua sắm theo danh mục">
        <h2>
          <Icon name="grid" size={17} /> Danh mục sản phẩm
        </h2>
        {categories.map(category => {
          const isActive = activeCode === category.code;
          return (
            <button
              type="button"
              key={category.code}
              className={isActive ? 'is-hovered' : undefined}
              aria-expanded={isActive}
              aria-controls={isActive ? 'home-sidebar-mega-panel' : undefined}
              onPointerEnter={event => {
                if (event.pointerType === 'mouse') {
                  cancelClose();
                  setActiveCode(category.code);
                }
              }}
              onFocus={() => setActiveCode(category.code)}
              onClick={() => {
                setActiveCode(null);
                onBrowse(category);
              }}
            >
              <span className="home-category-icon">
                <Icon name={categoryIcons[category.code] ?? 'box'} size={20} />
              </span>
              <span>{category.name}</span>
              <Icon name="chevron" size={15} />
            </button>
          );
        })}
        {!categories.length && (
          <p className="home-category-state">
            {categorySource === '' ? (
              'Đang tải danh mục…'
            ) : categorySource === 'unavailable' ? (
              <>
                Không tải được danh mục.{' '}
                <button type="button" onClick={onRetryCategories}>
                  Thử lại
                </button>
              </>
            ) : (
              'Chưa có danh mục.'
            )}
          </p>
        )}
        <a
          className="home-category-promo"
          href="#/khuyen-mai"
          onPointerEnter={() => setActiveCode(null)}
        >
          <Icon name="tag" size={17} /> Khuyến mãi <Icon name="chevron" size={15} />
        </a>
        <button
          type="button"
          className="home-category-all"
          onPointerEnter={() => setActiveCode(null)}
          onClick={() => {
            setActiveCode(null);
            onBrowse();
          }}
        >
          Tất cả sản phẩm <Icon name="arrow" size={16} />
        </button>
      </aside>

      {activeCategory && (
        <div
          id="home-sidebar-mega-panel"
          className="home-sidebar-flyout"
          role="region"
          aria-label={`Danh mục ${activeCategory.name}`}
          onPointerEnter={event => {
            if (event.pointerType === 'mouse') cancelClose();
          }}
        >
          <div className="home-flyout-head">
            <h3>
              <Icon name={categoryIcons[activeCategory.code] ?? 'box'} size={18} />
              {activeCategory.name}
            </h3>
            <button
              type="button"
              className="home-flyout-viewall"
              onClick={() => selectAndClose(activeCategory)}
            >
              Xem tất cả {activeCategory.name}
              <Icon name="arrow" size={14} />
            </button>
            <button
              type="button"
              className="home-flyout-close"
              aria-label="Đóng bảng danh mục"
              onClick={() => setActiveCode(null)}
            >
              <Icon name="close" size={16} />
            </button>
          </div>

          {current?.error ? (
            <div className="home-flyout-state" role="alert">
              <p>{current.error}</p>
              <button type="button" onClick={() => setRetry(v => v + 1)}>
                Thử lại
              </button>
            </div>
          ) : !filters ? (
            <div className="home-flyout-state" role="status">
              <span className="loading-spinner" /> Đang tải bộ lọc…
            </div>
          ) : !filters.brands.length && !filters.facets.length ? (
            <p className="home-flyout-state">Chưa có bộ lọc chi tiết cho danh mục này.</p>
          ) : (
            <div className="home-flyout-grid" key={activeCategory.code}>
              {columns.map(
                (col, idx) =>
                  col.length > 0 && (
                    <div className="home-flyout-col" key={idx}>
                      {col}
                    </div>
                  ),
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
