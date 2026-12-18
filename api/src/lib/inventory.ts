import type { InventoryCategory, InventoryItem, InventoryStatus } from './types.js';

/** Label prefixes. Mirrors INVENTORY_CATEGORIES in src/lib/inventory.ts — keep in sync (a test checks it). */
export const INVENTORY_PREFIX: Record<InventoryCategory, string> = {
  xlr: 'XL', jack: 'JK', power: 'PW', extension: 'EX', usb: 'US', ethernet: 'LN', mic: 'MC', stand: 'ST', charger: 'CH', gear: 'GR',
};
export const INVENTORY_STATUSES: readonly InventoryStatus[] = ['ok', 'faulty', 'lost', 'retired'];
export const MAX_BATCH = 50;

export const isInventoryCategory = (v: unknown): v is InventoryCategory =>
  typeof v === 'string' && Object.hasOwn(INVENTORY_PREFIX, v);

/** "XL" + 14 → "XL-014". Numbers past 999 keep all their digits. */
export function inventoryCode(category: InventoryCategory, number: number): string {
  return `${INVENTORY_PREFIX[category]}-${String(number).padStart(3, '0')}`;
}

/** The first free numbers after the category's highest one (numbers of deleted items are not reused while a higher one exists). */
export function nextInventoryNumbers(items: Pick<InventoryItem, 'category' | 'number'>[], category: InventoryCategory, count: number): number[] {
  const max = items.reduce((m, i) => (i.category === category && i.number > m ? i.number : m), 0);
  return Array.from({ length: count }, (_, k) => max + 1 + k);
}

/** The editable fields of an item, cleaned. Unknown keys are dropped; empty values are removed. */
export type InventoryFields = Pick<InventoryItem, 'status' | 'name' | 'lengthM' | 'kind' | 'sockets' | 'note'>;

/** One-of-a-kind gear shares a prefix, so its name is what says what it is. */
const NAME_REQUIRED: readonly InventoryCategory[] = ['gear'];

export function cleanInventoryFields(body: Record<string, unknown>, category: InventoryCategory): InventoryFields | string {
  const status = body.status ?? 'ok';
  if (!INVENTORY_STATUSES.includes(status as InventoryStatus)) return 'Invalid status';
  const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
  const num = (v: unknown, max: number, integer: boolean): number | undefined | null => {
    if (v === undefined || v === null || v === '') return undefined;
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0 || n > max || (integer && !Number.isInteger(n))) return null;
    return Math.round(n * 100) / 100;
  };
  const lengthM = num(body.lengthM, 1000, false);
  if (lengthM === null) return 'Invalid length';
  const sockets = num(body.sockets, 50, true);
  if (sockets === null) return 'Invalid socket count';
  const fields: InventoryFields = {
    status: status as InventoryStatus,
    name: text(body.name, 120),
    lengthM,
    kind: text(body.kind, 40),
    sockets,
    note: text(body.note, 1000),
  };
  if (NAME_REQUIRED.includes(category) && !fields.name) return 'Name required';
  for (const key of Object.keys(fields) as (keyof InventoryFields)[]) if (fields[key] === undefined) delete fields[key];
  return fields;
}

/** Short human-readable name for audit records. */
export function inventoryEntityName(item: Pick<InventoryItem, 'id' | 'name' | 'lengthM'>): string {
  const extra = [item.name, item.lengthM ? `${item.lengthM} м` : ''].filter(Boolean).join(', ');
  return extra ? `${item.id} (${extra})` : item.id;
}
