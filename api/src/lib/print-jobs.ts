/**
 * Print jobs: the state machine shared by the admin UI and the local print agent. Pure functions, no I/O.
 *
 *   DRAFT ──confirm──▶ PENDING ──claim──▶ CLAIMED ──strip started──▶ PRINTING ──finish──▶ COMPLETED | FAILED | UNKNOWN
 *                        ▲                  │ lease expired                │ lease expired
 *                        └──────────────────┘                              ▼
 *   FAILED / UNKNOWN ──retry (explicit)──▶ PENDING                       UNKNOWN
 *
 * A job is printed as strips (see print/layout.ts). A strip that was being sent when the agent went silent may or may not
 * be on the tape, so it becomes UNKNOWN and is never printed again without a person asking for it.
 */
import type { InventoryCategory } from './types.js';

export type PrintJobStatus = 'DRAFT' | 'PENDING' | 'CLAIMED' | 'PRINTING' | 'COMPLETED' | 'FAILED' | 'UNKNOWN';
export type PrintStripStatus = 'PENDING' | 'PRINTING' | 'COMPLETED' | 'FAILED' | 'UNKNOWN';

/** Machine-readable reasons; the UI translates them, `detail` keeps the agent's own message. */
export type PrintErrorCode = 'agent_lost' | 'printer_unreachable' | 'printer_not_ready' | 'print_failed' | 'interrupted';
export const PRINT_ERROR_CODES: readonly PrintErrorCode[] = ['agent_lost', 'printer_unreachable', 'printer_not_ready', 'print_failed', 'interrupted'];

export interface PrintStrip {
  index: number;
  /** Inventory codes on the strip, in print order. */
  codes: string[];
  /** Raster lines = dots along the tape. */
  lines: number;
  status: PrintStripStatus;
}

export interface PrintJobOptions { centerMm: number; printName: boolean }

export interface PrintJob {
  id: string;
  status: PrintJobStatus;
  /** Optimistic lock: every write is conditional on the version it read. */
  version: number;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  options: PrintJobOptions;
  /** Inventory items in the requested order, with the label they get. */
  /** `copies` > 1: that many identical labels in a row (e.g. a flag for each end of a long cable). */
  items: { id: string; kind: 'flag' | 'tag'; copies?: number }[];
  strips: PrintStrip[];
  /** Times the job was sent to the queue (confirm + explicit retries). */
  attempts: number;
  confirmedAt?: string;
  agentId?: string;
  agentName?: string;
  leaseUntil?: string;
  error?: PrintErrorCode;
  detail?: string;
  finishedAt?: string;
  /** DynamoDB TTL (epoch seconds): drafts go after a day, everything else after a month. */
  expiresAt: number;
}

/** One strip's printer raster, a separate item so no job comes near the 400 KB item limit. */
export interface PrintStripItem {
  jobId: string;
  /** Zero-padded strip index: the sort key. */
  strip: string;
  lines: number;
  raster: Uint8Array;
  expiresAt: number;
}

export interface PrintAgent {
  /** SHA-256 (hex) of the agent's bearer token; the token itself is only on the Mac. */
  id: string;
  name: string;
  status: 'pending' | 'approved';
  /** Shown by the agent while pairing; an admin types it to approve. */
  code?: string;
  createdAt: string;
  approvedAt?: string;
  approvedBy?: string;
  lastSeenAt?: string;
  state?: 'idle' | 'printing' | 'error';
  message?: string;
  /** Pending pairings expire (TTL, epoch seconds). */
  expiresAt?: number;
}

export const MAX_LABELS = 100;
export const MAX_COPIES = 5;
/** The agent heartbeats every 15 s; a job whose lease runs out is recovered. */
export const LEASE_MS = 60_000;
export const PAIRING_MS = 15 * 60_000;
export const DRAFT_TTL_S = 24 * 3600;
export const JOB_TTL_S = 30 * 24 * 3600;
/** DynamoDB's item limit is 400 KB; refuse well before it. */
export const ITEM_LIMIT_BYTES = 400 * 1024;
export const ITEM_SAFE_BYTES = 380 * 1024;

export const CABLE_CATEGORIES: readonly InventoryCategory[] = ['xlr', 'jack', 'power', 'extension', 'usb', 'ethernet'];
export const labelKind = (category: InventoryCategory): 'flag' | 'tag' => (CABLE_CATEGORIES.includes(category) ? 'flag' : 'tag');

export const stripKey = (index: number) => String(index).padStart(3, '0');
export const epochS = (now: number) => Math.floor(now / 1000);

/**
 * DynamoDB's size of an item (attribute names + values, per the documented rules), rounded up where AWS is vague,
 * so an item that passes here also passes there.
 */
export function dynamoItemSize(item: Record<string, unknown>): number {
  let size = 0;
  for (const [name, value] of Object.entries(item)) {
    if (value === undefined) continue;
    size += Buffer.byteLength(name) + valueSize(value);
  }
  return size;
}

function valueSize(value: unknown): number {
  if (value === null || typeof value === 'boolean') return 1;
  if (typeof value === 'string') return Buffer.byteLength(value);
  if (typeof value === 'number') return 21; // a number takes at most 21 bytes
  if (value instanceof Uint8Array) return value.length;
  if (Array.isArray(value)) return 3 + value.reduce((n: number, v) => n + 1 + valueSize(v), 0);
  if (typeof value === 'object') {
    return 3 + Object.entries(value as Record<string, unknown>)
      .reduce((n, [k, v]) => (v === undefined ? n : n + 1 + Buffer.byteLength(k) + valueSize(v)), 0);
  }
  return 0;
}

export class ItemTooLargeError extends Error {
  constructor(public what: string, public bytes: number) { super(`${what} is ${bytes} bytes, over the DynamoDB item limit`); }
}

export function assertItemFits(what: string, item: Record<string, unknown>) {
  const bytes = dynamoItemSize(item);
  if (bytes > ITEM_SAFE_BYTES) throw new ItemTooLargeError(what, bytes);
}

const isLive = (job: PrintJob, now: number) => job.leaseUntil !== undefined && Date.parse(job.leaseUntil) > now;

/** The job after an expired lease, or null when nothing changes. */
export function recoverExpired(job: PrintJob, now: number): PrintJob | null {
  if ((job.status !== 'CLAIMED' && job.status !== 'PRINTING') || isLive(job, now)) return null;
  const at = new Date(now).toISOString();
  if (job.status === 'CLAIMED' && !job.strips.some(s => s.status === 'PRINTING')) {
    // Nothing reached the printer: back to the queue for any agent.
    return { ...job, status: 'PENDING', agentId: undefined, agentName: undefined, leaseUntil: undefined, updatedAt: at };
  }
  return {
    ...job,
    status: 'UNKNOWN',
    strips: job.strips.map(s => (s.status === 'PRINTING' ? { ...s, status: 'UNKNOWN' } : s)),
    leaseUntil: undefined,
    error: 'agent_lost',
    detail: undefined,
    finishedAt: at,
    updatedAt: at,
  };
}

/**
 * Confirm a draft, or print a finished job again (always a person's explicit request). A failed or unknown job resends only
 * the strips not known to be printed; a completed one (labels lost or spoiled) prints whole again.
 */
export function queueJob(job: PrintJob, now: number): PrintJob | string {
  if (job.status !== 'DRAFT' && job.status !== 'FAILED' && job.status !== 'UNKNOWN' && job.status !== 'COMPLETED') return 'Job is being printed';
  const at = new Date(now).toISOString();
  const all = job.status === 'COMPLETED';
  return {
    ...job,
    status: 'PENDING',
    strips: job.strips.map(s => (s.status === 'COMPLETED' && !all ? s : { ...s, status: 'PENDING' })),
    attempts: job.attempts + 1,
    confirmedAt: at,
    agentId: undefined,
    agentName: undefined,
    leaseUntil: undefined,
    error: undefined,
    detail: undefined,
    finishedAt: undefined,
    expiresAt: epochS(now) + JOB_TTL_S,
    updatedAt: at,
  };
}

export function claimJob(job: PrintJob, agent: Pick<PrintAgent, 'id' | 'name'>, now: number): PrintJob {
  return {
    ...job,
    status: 'CLAIMED',
    agentId: agent.id,
    agentName: agent.name,
    leaseUntil: new Date(now + LEASE_MS).toISOString(),
    updatedAt: new Date(now).toISOString(),
  };
}

/** The oldest confirmed job waiting for an agent. */
export function nextPending(jobs: PrintJob[]): PrintJob | undefined {
  return jobs
    .filter(j => j.status === 'PENDING')
    .sort((a, b) => (a.confirmedAt ?? a.createdAt).localeCompare(b.confirmedAt ?? b.createdAt))[0];
}

export function extendLease(job: PrintJob, agentId: string, now: number): PrintJob | string {
  if (job.agentId !== agentId) return 'Not your job';
  if (job.status !== 'CLAIMED' && job.status !== 'PRINTING') return 'Job is not being printed';
  return { ...job, leaseUntil: new Date(now + LEASE_MS).toISOString(), updatedAt: new Date(now).toISOString() };
}

/**
 * The agent's report on one strip. Repeating a report is harmless; a late report from the same agent may settle a strip the
 * lease expiry marked UNKNOWN (it knows better than the timeout). A strip that is COMPLETED stays COMPLETED.
 */
export function reportStrip(job: PrintJob, agentId: string, index: number, status: PrintStripStatus, now: number): PrintJob | string {
  if (job.agentId !== agentId) return 'Not your job';
  const strip = job.strips.find(s => s.index === index);
  if (!strip) return 'No such strip';
  if (strip.status === status) return job;
  if (strip.status === 'COMPLETED') return 'Strip already printed';
  const late = job.status === 'UNKNOWN' || job.status === 'FAILED';
  if (!late && job.status !== 'CLAIMED' && job.status !== 'PRINTING') return 'Job is not being printed';
  if (status === 'PRINTING' && (late || strip.status !== 'PENDING')) return 'Strip cannot start';
  if (status === 'PENDING') return 'Invalid status';
  const at = new Date(now).toISOString();
  const strips = job.strips.map(s => (s.index === index ? { ...s, status } : s));
  if (late) {
    const settled = settle(strips, job.status);
    return settled === 'COMPLETED'
      ? { ...job, strips, status: settled, error: undefined, detail: undefined, updatedAt: at }
      : { ...job, strips, status: settled, updatedAt: at };
  }
  return {
    ...job,
    strips,
    status: status === 'PRINTING' ? 'PRINTING' : job.status,
    leaseUntil: new Date(now + LEASE_MS).toISOString(),
    updatedAt: at,
  };
}

/** A finished job's status from its strips: any UNKNOWN wins (a person must look), then FAILED, then COMPLETED. */
function settle(strips: PrintStrip[], fallback: PrintJobStatus): PrintJobStatus {
  if (strips.some(s => s.status === 'UNKNOWN' || s.status === 'PRINTING')) return 'UNKNOWN';
  if (strips.every(s => s.status === 'COMPLETED')) return 'COMPLETED';
  if (strips.some(s => s.status === 'FAILED') || fallback === 'FAILED') return 'FAILED';
  return fallback;
}

/** The agent is done with the job (all strips, or it stopped at an error). Idempotent. */
export function finishJob(job: PrintJob, agentId: string, error: PrintErrorCode | undefined, detail: string | undefined, now: number): PrintJob | string {
  if (job.agentId !== agentId) return 'Not your job';
  if (job.status === 'COMPLETED' || job.status === 'FAILED' || job.status === 'UNKNOWN') return job;
  if (job.status !== 'CLAIMED' && job.status !== 'PRINTING') return 'Job is not being printed';
  const at = new Date(now).toISOString();
  // A strip still marked PRINTING was interrupted mid-way: it may be on the tape.
  const strips = job.strips.map(s => (s.status === 'PRINTING' ? { ...s, status: 'UNKNOWN' as const } : s));
  let status = settle(strips, error ? 'FAILED' : 'COMPLETED');
  if (status === 'COMPLETED' && strips.some(s => s.status !== 'COMPLETED')) status = 'FAILED';
  return {
    ...job,
    strips,
    status,
    leaseUntil: undefined,
    error: status === 'COMPLETED' ? undefined : (error ?? 'interrupted'),
    detail: status === 'COMPLETED' ? undefined : detail,
    finishedAt: at,
    updatedAt: at,
  };
}

/** A job can be deleted unless an agent is printing it right now. */
export function canDelete(job: PrintJob, now: number): boolean {
  return !((job.status === 'CLAIMED' || job.status === 'PRINTING') && isLive(job, now));
}

const PAIR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function pairingCode(random: (n: number) => Uint8Array): string {
  return [...random(6)].map(b => PAIR_ALPHABET[b % PAIR_ALPHABET.length]).join('');
}
export const normalizeCode = (code: unknown) => (typeof code === 'string' ? code.toUpperCase().replace(/[^A-Z0-9]/g, '') : '');
