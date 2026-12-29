export type Category = 'top' | 'mid' | 'low';
export type Instrument = 'guitar' | 'bass' | 'drums' | 'keys' | 'cajon' | 'violin' | 'saxophone' | 'trumpet' | 'percussion' | 'vocals';
export type LearningStage = 'queue' | 'structure' | 'mastering' | 'ready';

export interface MusicianRole {
  instruments: Instrument[];  // empty = present but "free" (no specific instrument)
}

export interface BandMusician {
  id: string;
  name: string;
  defaultInstruments?: Instrument[];  // pre-selected when adding a song
  sortOrder?: number;
  guest?: boolean;  // true = guest musician; not shown as table columns
}

export interface Song {
  id: string;
  artist: string;
  title: string;
  category: Category;
  personalComment?: string; // response-only: current author’s private note
  comment?: string;  // general note, copied to setlist entry on add
  musicians: Record<string, MusicianRole>;
  sortOrder?: number;
  lengthMinutes?: number;
  progress?: Record<string, LearningStage>;  // keyed by musician name
  lyrics?: string;
  transpose?: number;
  archived?: boolean;  // moved out of active backlog; setlist snapshots are unaffected
}

export interface SetlistEntry {
  personalComment?: string; // response-only, stored separately from shared entries
  songId?: string;        // absent for breaks
  song?: Song;            // embedded snapshot (present for all song entries)
  breakMinutes?: number;  // present for breaks
  order: number;
  played: boolean;
  playedAt?: string;      // ISO 8601, set when marked played
  comment?: string;       // per-setlist note on this song
  progress?: Record<string, LearningStage>;  // per-entry progress (all musicians incl. guests)
  subsetId?: string;      // groups a song into a contiguous subset block
  setlistOnly?: boolean;  // created directly in this setlist (no backlog record)
}

export interface SetlistSubset {
  id: string;
  name: string;
  order?: number;         // header position in the same visual sequence as entry.order
  manualSort?: boolean;  // true once user drag-sorts inside → auto-sort disabled
}

export interface Setlist {
  comment?: string;
  id: string;
  name: string;
  date?: string;
  startTime?: string;  // HH:MM, 24h
  vibe?: boolean;
  entries: SetlistEntry[];
  subsets?: SetlistSubset[];
}

/** A `GET /setlists` list item: the setlist without its entries (which hold full song copies); `getSetlist(id)` returns those. */
/** A setlist's own fields (a `Setlist` or a `SetlistSummary`): all that date/name logic needs. */
export type SetlistMeta = Omit<Setlist, 'entries' | 'subsets'>;
export type SetlistSummary = SetlistMeta & { songIds: string[]; songCount: number; totalMinutes: number };

/** One daily total of links.kittens.band; `target` is 'open' for a page view, otherwise the clicked button. */
export interface LinkHit {
  day: string;
  source: string;
  target: string;
  count: number;
}

/** One page view or click with its exact time; anonymous. */
export interface LinkClick {
  at: string;
  source: string;
  target: string;
}

/** `recent` holds the latest clicks only, newest first; `totals` covers the whole period. */
export interface LinkStats {
  totals: LinkHit[];
  recent: LinkClick[];
}

export interface AuditLogEntry {
  sk: string;
  timestamp: string;
  action: string;
  actorTelegramId: string;
  actorName: string;
  entityType: 'song' | 'setlist' | 'musician' | 'setlist_entry' | 'user' | 'budget' | 'rehearsal' | 'inventory';
  entityId: string;
  entityName: string;
  summary: string;
}

export type UserStatus = 'pending' | 'approved' | 'rejected';
export type UserRole = 'writer' | 'reader';

export interface User {
  id: string;
  telegramId?: string;
  firstName?: string;
  lastName?: string;
  username?: string;
  photoUrl?: string;
  status?: UserStatus;
  role?: UserRole;
  isAdmin?: boolean;
  createdAt?: string;
  approvedAt?: string;
  musicianName?: string;
  defaultInstruments?: Instrument[];
  sortOrder?: number;
  guest?: boolean;
}

// ─── Budget ───────────────────────────────────────────────────────────────────
// Mirrors api/src/lib/types.ts — keep in sync.

export type BudgetKind = 'income' | 'expense' | 'debt';
export type PaymentMethod = 'cash' | 'transfer';

export interface BudgetBase {
  id: string;
  kind: BudgetKind;
  amount: number;      // EUR cents, integer
  date: string;        // ISO 8601 datetime
  comment?: string;
  setlistId?: string;  // assigned event (optional)
  createdAt: string;   // ISO 8601, server-set
  createdBy: string;   // actor telegramId, server-set
}

export interface IncomeEntry extends BudgetBase {
  kind: 'income';
  method: PaymentMethod;
  person?: string;     // who donated
}

export interface ExpenseEntry extends BudgetBase {
  kind: 'expense';
  method: PaymentMethod;
  spentBy?: string;    // who made the expense
  description?: string;
  receiptKey?: string; // S3 object key
}

export interface DebtEntry extends BudgetBase {
  kind: 'debt';
  creditor?: string;   // to whom we owe (e.g. "город")
  description?: string;
  paid?: boolean;
  paidAt?: string;     // ISO 8601, set when marked paid
}

export type BudgetEntry = IncomeEntry | ExpenseEntry | DebtEntry;

// ─── Inventory ────────────────────────────────────────────────────────────────
// Mirrors api/src/lib/types.ts — keep in sync.

export type InventoryCategory = 'xlr' | 'jack' | 'power' | 'extension' | 'usb' | 'ethernet' | 'mic' | 'stand' | 'charger' | 'gear';
export type InventoryStatus = 'ok' | 'faulty' | 'lost' | 'retired';

export interface InventoryItem {
  /** The label code, e.g. "XL-014": category prefix + per-category number. Immutable once printed. */
  id: string;
  category: InventoryCategory;
  number: number;
  status: InventoryStatus;
  name?: string;
  lengthM?: number;
  kind?: string;
  sockets?: number;
  note?: string;
  createdAt: string;
  createdBy: string;
  updatedAt?: string;
}

/** Fields an admin edits; the server assigns the code and number. */
export type InventoryFields = Pick<InventoryItem, 'status' | 'name' | 'lengthM' | 'kind' | 'sockets' | 'note'>;

// ─── Presence ─────────────────────────────────────────────────────────────────
// Mirrors api/src/lib/types.ts — keep in sync.

export interface PresenceEntry {
  room: string;           // shared resource id: 'backlog' or `setlist:<id>`
  clientId: string;       // per-tab id (sessionStorage on the client)
  userId?: string;        // resolved user id, if authenticated
  name: string;           // display name; 'гость' for anonymous
  canMark: boolean;       // true for admins/writers — only they can mutate
  lastSeen: string;       // ISO 8601
  expiresAt: number;      // Unix seconds
}

// Rehearsals have an independent song selection; learning progress stays live.
export interface RehearsalSong {
  played?: boolean; // completion within this rehearsal only
  songId: string;
  sourceSetlistId?: string;
  song: Song; // arrangement snapshot; API overlays current learning progress
  note?: string;
  refreshFor?: string[]; // musicians explicitly refreshing this song for this rehearsal
  sourceMissing?: boolean; // response-only: original song/entry was removed
}

export interface Rehearsal {
  id: string;
  date: string; // YYYY-MM-DD, in timeZone
  startTime: string;
  endTime?: string; // same day
  timeZone: string;
  location?: string;
  note?: string;
  setlistId?: string;
  attendees: string[]; // includes named guests without registered accounts
  songs: RehearsalSong[];
  cancelled: boolean;
  version: number;
  createdAt: string;
  createdBy: string;
}
export type RehearsalDraft = Pick<Rehearsal, 'date' | 'startTime' | 'endTime' | 'timeZone' | 'location' | 'note' | 'setlistId' | 'attendees' | 'songs' | 'cancelled'>;

// ─── Label printing (admin) — mirrors api/src/lib/print-jobs.ts ──────────────

export type PrintJobStatus = 'DRAFT' | 'PENDING' | 'CLAIMED' | 'PRINTING' | 'COMPLETED' | 'FAILED' | 'UNKNOWN';
export type PrintStripStatus = 'PENDING' | 'PRINTING' | 'COMPLETED' | 'FAILED' | 'UNKNOWN';
export type PrintErrorCode = 'agent_lost' | 'printer_unreachable' | 'printer_not_ready' | 'print_failed' | 'interrupted';

export interface PrintStrip {
  index: number;
  codes: string[];
  /** Printer dots along the tape (180 per inch). */
  lines: number;
  status: PrintStripStatus;
}

export interface PrintJob {
  id: string;
  status: PrintJobStatus;
  createdAt: string;
  updatedAt: string;
  options: { centerMm: number; printName: boolean };
  items: { id: string; kind: 'flag' | 'tag'; copies?: number }[];
  strips: PrintStrip[];
  attempts: number;
  confirmedAt?: string;
  agentName?: string;
  error?: PrintErrorCode;
  detail?: string;
  finishedAt?: string;
}

/** A strip exactly as the printer gets it, decoded to a 1-bit PNG (base64), one pixel per printer dot. */
export interface PrintPreview { index: number; lines: number; png: string }

export interface PrintJobDetail { job: PrintJob; previews: PrintPreview[] }

export interface PrintAgentInfo {
  id: string;
  name: string;
  status: 'pending' | 'approved';
  code?: string;
  createdAt: string;
  approvedAt?: string;
  lastSeenAt?: string;
  state?: 'idle' | 'printing' | 'error';
  message?: string;
}
