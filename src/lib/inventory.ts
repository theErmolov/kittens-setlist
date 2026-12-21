/**
 * Band gear inventory: fixed categories with label prefixes, label codes and lookup.
 * A code is the category prefix plus a per-category number, e.g. "XL-014"; the label reads "🐱 XL-014".
 * Prefixes mirror api/src/lib/inventory.ts — keep in sync (test/inventory.test.mjs checks it).
 */
import type { InventoryCategory, InventoryFields, InventoryItem, InventoryStatus } from './types';

/** Category-specific fields; every category also has a name and a note. */
export type InventoryAttr = 'lengthM' | 'kind' | 'sockets';

/** Top level of the filter: cables are one group, every other category is its own. */
export type InventoryGroup = 'cables' | 'mic' | 'stand' | 'charger' | 'gear';

export interface InventoryCategoryDef {
  id: InventoryCategory;
  group: InventoryGroup;
  prefix: string;
  emoji: string;
  attrs: InventoryAttr[];
  /** Choices for the `kind` field (plug types, stand types); translated by `inventoryText.kinds` when a translation exists. */
  kinds?: string[];
  /** The name says what the item is (the category alone does not). */
  nameRequired?: boolean;
  /** Cables carry a flag label on each end; other gear a single label. */
  cable: boolean;
}

export const INVENTORY_CATEGORIES: readonly InventoryCategoryDef[] = [
  { id: 'xlr', group: 'cables', prefix: 'XL', emoji: '🎤', attrs: ['lengthM'], cable: true },
  { id: 'jack', group: 'cables', prefix: 'JK', emoji: '🎸', attrs: ['lengthM', 'kind'], kinds: ['straight', 'angled', 'angledBoth'], cable: true },
  { id: 'power', group: 'cables', prefix: 'PW', emoji: '⚡', attrs: ['lengthM', 'kind'], kinds: ['C13', 'C7', 'C5', 'powerCON'], cable: true },
  { id: 'extension', group: 'cables', prefix: 'EX', emoji: '🔌', attrs: ['lengthM', 'sockets'], cable: true },
  { id: 'usb', group: 'cables', prefix: 'US', emoji: '🔗', attrs: ['lengthM', 'kind'], kinds: ['A–C', 'C–C', 'A–B', 'A–micro', 'A–mini', 'C–Lightning'], cable: true },
  { id: 'ethernet', group: 'cables', prefix: 'LN', emoji: '🌐', attrs: ['lengthM'], cable: true },
  { id: 'mic', group: 'mic', prefix: 'MC', emoji: '🎙️', attrs: [], cable: false },
  { id: 'stand', group: 'stand', prefix: 'ST', emoji: '🔩', attrs: ['kind'], kinds: ['mic', 'speaker', 'guitar', 'keys', 'music'], cable: false },
  { id: 'charger', group: 'charger', prefix: 'CH', emoji: '🔋', attrs: [], cable: false },
  // One-of-a-kind gear (mixer, router, guitars, speakers, drums, a percussion bag…) shares one prefix; the name says what it is.
  { id: 'gear', group: 'gear', prefix: 'GR', emoji: '🎛️', attrs: [], cable: false, nameRequired: true },
]

export const INVENTORY_STATUSES: readonly InventoryStatus[] = ['ok', 'faulty', 'lost', 'retired'];
export const INVENTORY_MAX_BATCH = 50;
/** Printed before the code on every label: marks the item as the band's. */
export const LABEL_MARK = '🐱';

const byId = new Map(INVENTORY_CATEGORIES.map(c => [c.id, c]));
export const categoryDef = (id: InventoryCategory): InventoryCategoryDef => byId.get(id) ?? byId.get('gear')!;

export function inventoryCode(category: InventoryCategory, number: number): string {
  return `${categoryDef(category).prefix}-${String(number).padStart(3, '0')}`;
}

/** The text to type into the label printer app. */
export const labelText = (item: Pick<InventoryItem, 'id'>): string => `${LABEL_MARK} ${item.id}`;

/** Codes the next `count` items of a category will most likely get (the server assigns the real ones). */
export function nextCodes(items: Pick<InventoryItem, 'category' | 'number'>[], category: InventoryCategory, count: number): string[] {
  const max = items.reduce((m, i) => (i.category === category && i.number > m ? i.number : m), 0);
  return Array.from({ length: Math.max(0, count) }, (_, k) => inventoryCode(category, max + 1 + k));
}

const categoryOrder = new Map(INVENTORY_CATEGORIES.map((c, i) => [c.id, i]));
/** Category order of INVENTORY_CATEGORIES, then number. */
export function compareInventory(a: Pick<InventoryItem, 'category' | 'number'>, b: Pick<InventoryItem, 'category' | 'number'>): number {
  return (categoryOrder.get(a.category) ?? 99) - (categoryOrder.get(b.category) ?? 99) || a.number - b.number;
}

export type InventorySort = 'code' | 'recent';

/** The list order: by code (category, then number) or newest first, by when the item was added. */
export function sortInventory<T extends Pick<InventoryItem, 'category' | 'number' | 'createdAt'>>(items: T[], sort: InventorySort): T[] {
  return [...items].sort(sort === 'recent' ? (a, b) => b.createdAt.localeCompare(a.createdAt) || compareInventory(b, a) : compareInventory);
}

/**
 * Whether an item matches a search. A code-like query matches by code, however it is typed:
 * "xl14", "XL-014", "xl 14" → XL-014; a bare number "14" → item 14 of every category; letters alone "xl" → that prefix.
 * Anything else searches the name and the note.
 */
export function matchesInventoryQuery(item: Pick<InventoryItem, 'category' | 'number' | 'name' | 'note' | 'kind'>, query: string): boolean {
  const q = query.trim();
  if (!q) return true;
  const code = /^([a-zа-яё]{1,2})?[\s-]*(\d+)?$/i.exec(q);
  if (code && (code[1] || code[2])) {
    const prefix = code[1] ? toLatin(code[1].toUpperCase()) : '';
    // Letters that start no prefix are ordinary text ("ко" is not a code).
    if (!prefix || INVENTORY_CATEGORIES.some(c => c.prefix.startsWith(prefix))) {
      const prefixOk = !prefix || categoryDef(item.category).prefix.startsWith(prefix);
      const numberOk = !code[2] || item.number === Number(code[2]);
      if (prefixOk && numberOk) return true;
      if (code[2] || prefix.length === 2) return false; // a number or a full prefix is a code search: no text fallback
    }
  }
  const text = q.toLocaleLowerCase();
  return [item.name, item.note, item.kind].some(v => v?.toLocaleLowerCase().includes(text));
}

// A phone keyboard left on Russian types "ЧД" for "XL": map the keys back.
const RU_KEYS = 'ЙЦУКЕНГШЩЗФЫВАПРОЛДЯЧСМИТЬ', EN_KEYS = 'QWERTYUIOPASDFGHJKLZXCVBNM';
function toLatin(s: string): string {
  return [...s].map(ch => { const i = RU_KEYS.indexOf(ch); return i === -1 ? ch : EN_KEYS[i]; }).join('');
}

/** "1.5" → "1,5 м" in Russian. */
export function formatLength(m: number, lang: 'ru' | 'en'): string {
  return `${new Intl.NumberFormat(lang === 'ru' ? 'ru-RU' : 'en-GB', { maximumFractionDigits: 2 }).format(m)} ${lang === 'ru' ? 'м' : 'm'}`;
}

/** Parses a length typed with a comma or a dot; NaN when it is not a positive number. */
export function parseLength(input: string): number {
  const s = input.trim().replace(',', '.');
  if (!s) return NaN;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : NaN;
}

/** What the dialog's inputs hold. */
export interface InventoryInput {
  category: InventoryCategory;
  status: InventoryStatus;
  name: string;
  lengthInput: string;
  kind: string;
  socketsInput: string;
  note: string;
}

/** Fields to save, keeping only the attributes of the chosen category; or which input is invalid. */
export function inputToFields(d: InventoryInput): InventoryFields | 'nameRequired' | 'invalidLength' | 'invalidSockets' {
  const def = categoryDef(d.category), attrs = def.attrs;
  if (def.nameRequired && !d.name.trim()) return 'nameRequired';
  const fields: InventoryFields = { status: d.status };
  if (d.name.trim()) fields.name = d.name.trim();
  if (d.note.trim()) fields.note = d.note.trim();
  if (attrs.includes('lengthM') && d.lengthInput.trim()) {
    const m = parseLength(d.lengthInput);
    if (Number.isNaN(m) || m > 1000) return 'invalidLength';
    fields.lengthM = Math.round(m * 100) / 100;
  }
  if (attrs.includes('sockets') && d.socketsInput.trim()) {
    const n = Number(d.socketsInput.trim());
    if (!Number.isInteger(n) || n < 1 || n > 50) return 'invalidSockets';
    fields.sockets = n;
  }
  if (attrs.includes('kind') && d.kind && def.kinds?.includes(d.kind)) fields.kind = d.kind;
  return fields;
}

/** The item's dialog inputs. */
export function itemToInput(item: InventoryItem): InventoryInput {
  return {
    category: item.category, status: item.status, name: item.name ?? '', note: item.note ?? '', kind: item.kind ?? '',
    lengthInput: item.lengthM !== undefined ? String(item.lengthM).replace('.', ',') : '',
    socketsInput: item.sockets !== undefined ? String(item.sockets) : '',
  };
}

// ─── Faceted filter ─────────────────────────────────────────────────────────────
// Marketplace-style: pick a group, then only the properties that make sense for it. Within a facet the chosen values
// are alternatives (OR); facets combine (AND). Each value's count says how many items ticking it would show.

export const INVENTORY_GROUPS: readonly { id: InventoryGroup; emoji: string }[] = [
  { id: 'cables', emoji: '🔌' }, { id: 'mic', emoji: '🎙️' }, { id: 'stand', emoji: '🔩' }, { id: 'charger', emoji: '🔋' }, { id: 'gear', emoji: '🎛️' },
];

export interface InventoryFilter {
  query: string;
  group: InventoryGroup | null;
  categories: InventoryCategory[];
  lengths: number[];
  kinds: string[];
  statuses: InventoryStatus[];
}

export const emptyInventoryFilter = (): InventoryFilter => ({ query: '', group: null, categories: [], lengths: [], kinds: [], statuses: [] });

/** The one category whose `kind` values can be offered: the only chosen type, or a group that is a single category. */
export function kindCategory(f: Pick<InventoryFilter, 'group' | 'categories'>): InventoryCategoryDef | null {
  const scope = f.categories.length ? f.categories : f.group ? INVENTORY_CATEGORIES.filter(c => c.group === f.group).map(c => c.id) : [];
  const def = scope.length === 1 ? categoryDef(scope[0]) : null;
  return def?.kinds ? def : null;
}

type Facet = 'group' | 'categories' | 'lengths' | 'kinds' | 'statuses';
type Filterable = Pick<InventoryItem, 'category' | 'number' | 'name' | 'note' | 'kind' | 'lengthM' | 'status'>;

/** Whether an item passes the filter, ignoring the facets in `skip`. */
function passes(i: Filterable, f: InventoryFilter, skip: Facet[] = []): boolean {
  const on = (facet: Facet) => !skip.includes(facet);
  return matchesInventoryQuery(i, f.query)
    && (!on('group') || !f.group || categoryDef(i.category).group === f.group)
    && (!on('categories') || !f.categories.length || f.categories.includes(i.category))
    && (!on('lengths') || !f.lengths.length || (i.lengthM !== undefined && f.lengths.includes(i.lengthM)))
    && (!on('kinds') || !f.kinds.length || (i.kind !== undefined && f.kinds.includes(i.kind)))
    && (!on('statuses') || !f.statuses.length || f.statuses.includes(i.status));
}

export function filterInventory<T extends Filterable>(items: T[], f: InventoryFilter): T[] {
  return items.filter(i => passes(i, f));
}

export interface FacetValue<V> { value: V; count: number }
export interface InventoryFacets {
  groups: FacetValue<InventoryGroup>[];
  /** Cable types; empty when the group has a single category. */
  categories: FacetValue<InventoryCategory>[];
  lengths: FacetValue<number>[];
  /** Plug or stand types of the single category in scope (see `kindCategory`). */
  kinds: FacetValue<string>[];
  statuses: FacetValue<InventoryStatus>[];
}

/** Values to offer in each facet with their counts. Values nothing has are left out, unless chosen. */
export function inventoryFacets(items: Filterable[], f: InventoryFilter): InventoryFacets {
  const count = <V>(skip: Facet[], valueOf: (i: Filterable) => V | undefined, order: readonly V[] | null, chosen: readonly V[]): FacetValue<V>[] => {
    const counts = new Map<V, number>();
    for (const i of items) {
      if (!passes(i, f, skip)) continue;
      const v = valueOf(i);
      if (v !== undefined) counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    for (const v of chosen) if (!counts.has(v)) counts.set(v, 0);
    const values = order ? order.filter(v => counts.has(v)) : [...counts.keys()];
    return values.map(value => ({ value, count: counts.get(value)! }));
  };
  // Choosing a group starts its properties afresh, so group counts ignore them.
  const groups = count(['group', 'categories', 'lengths', 'kinds'], i => categoryDef(i.category).group, INVENTORY_GROUPS.map(g => g.id), f.group ? [f.group] : []);
  const groupCategories = f.group ? INVENTORY_CATEGORIES.filter(c => c.group === f.group).map(c => c.id) : [];
  const categories = groupCategories.length > 1 ? count(['categories', 'kinds'], i => i.category, groupCategories, f.categories) : [];
  // Length is a property of a kind of thing: offered once a group is chosen.
  const lengths = f.group ? count(['lengths'], i => i.lengthM, null, f.lengths).sort((a, b) => a.value - b.value) : [];
  const kindDef = kindCategory(f);
  const kinds = kindDef ? count(['kinds'], i => (i.category === kindDef.id ? i.kind : undefined), kindDef.kinds!, f.kinds) : [];
  const statuses = count(['statuses'], i => i.status, INVENTORY_STATUSES, f.statuses);
  return { groups, categories, lengths, kinds, statuses };
}

/** Number of chosen filter values (the search not included). */
export const activeFilterCount = (f: InventoryFilter): number =>
  (f.group ? 1 : 0) + f.categories.length + f.lengths.length + f.kinds.length + f.statuses.length;
