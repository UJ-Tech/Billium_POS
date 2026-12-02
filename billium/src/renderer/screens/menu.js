import { renderComponentSlot } from '../components/index.js';

export const title = '06 Menu Management (FE-06)';
export function render() {
  return [
    renderComponentSlot('CategorySortedMenuDirectory', 'Displays items grouped by category and sorted by unique positive #displayOrder.', [
      { label: 'Add New Item', action: 'menu-add' },
      { label: 'Edit Item', action: 'menu-edit' },
      { label: 'Delete Item', action: 'menu-delete' }
    ]),
    renderComponentSlot('MenuItemVariantForm', 'Item Name, unique # Index, Category, KDS Station, and dynamic multi-variant pricing rows.', [
      { label: 'Save Menu Item', action: 'menu-save' }
    ])
  ].join('');
}
