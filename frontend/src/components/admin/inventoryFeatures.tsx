import type { AdminFeature } from './AdminFeature';
import { stockSections } from '../inventory/stockSection';
import { historySections } from '../inventory/historySection';
import { alertsSections } from '../inventory/alertsSection';
import { adjustmentSections } from '../inventory/adjustmentsSection';
import '../inventory/inventory.css';

const useCases = { stock: 'UC33', history: 'UC36', alerts: 'UC37', adjustments: 'UC39' };
export const inventoryFeatures: AdminFeature[] = [...stockSections, ...historySections, ...alertsSections, ...adjustmentSections].map(section => ({
  path: `inventory/${section.path}`,
  label: section.label,
  title: section.title,
  uc: useCases[section.path as keyof typeof useCases],
  permissions: section.permissions,
  Content: ({ permissions, allowedPaths, search }) => (
    <div className="warehouse">
      <section.Content permissions={permissions}
        availableSections={allowedPaths.filter(path => path.startsWith('inventory/')).map(path => path.slice('inventory/'.length))}
        search={search} />
    </div>
  ),
}));
