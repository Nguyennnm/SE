import type { CatalogSection } from './CatalogSection';
import { CatalogManager } from './CatalogManager';
import { Icon } from '../Icon';

const categoryIcons: Record<string, string> = {
  laptop: 'laptop',
  phone: 'phone',
  tablet: 'phone',
  audio: 'headphones',
  'test-phu-kien': 'headphones',
};

function Categories() {
  return (
    <CatalogManager
      resource="categories"
      noun="danh mục"
      codeLength={20}
      nameLength={100}
      extraStat={summary => ({
        label: 'Sản phẩm đã phân loại',
        value: (summary.linkedProducts ?? 0).toLocaleString('vi-VN'),
        hint: 'Tổng số dòng sản phẩm',
        tone: 'amber',
      })}
      renderIcon={item => (
        <span className="ca-row-icon">
          <Icon name={categoryIcons[item.code] ?? 'grid'} size={17} />
        </span>
      )}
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
          href={`#/admin/catalog/products?category_id=${encodeURIComponent(item.id)}`}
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
              Danh mục này hiện có <strong>{item.active_product_count}</strong> sản phẩm đang kinh doanh. Ngừng sử dụng sẽ
              chặn chọn danh mục này khi tạo hoặc cập nhật sản phẩm mới.
            </span>
          </p>
        ) : null
      }
      csvColumns={[
        { header: 'Mã danh mục', value: item => item.code },
        { header: 'Tên danh mục', value: item => item.name },
        { header: 'Tổng sản phẩm', value: item => item.product_count ?? 0 },
        { header: 'Sản phẩm đang bán', value: item => item.active_product_count ?? 0 },
        { header: 'Mô tả', value: item => item.description ?? '' },
        { header: 'Trạng thái', value: item => item.is_active ? 'Đang sử dụng' : 'Ngừng sử dụng' },
      ]}
    />
  );
}

export const categorySection: CatalogSection[] = [
  { resource: 'categories', title: 'Quản lý danh mục sản phẩm', label: 'Danh mục', Content: Categories },
];
