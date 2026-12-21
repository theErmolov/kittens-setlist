/** Label printing helpers shared by the print dialog and the admin print page. Mirrors api/src/print/layout.ts and lib/print-jobs.ts. */
import type { PrintAgentInfo, PrintJob, PrintJobStatus } from '$lib/types';
import { formatDate } from '$lib/utils';

export const CENTER_MM = { default: 25, min: 10, max: 50 } as const;
export const MAX_PRINT_LABELS = 100;
export const COPY_CHOICES = [1, 2, 3] as const;
/** The agent heartbeats every 15 s while it runs. */
export const AGENT_ONLINE_MS = 45_000;

export const dotsToMm = (dots: number) => Math.round((dots * 25.4) / 180);

/** Waiting for, or in the hands of, the agent: worth polling. */
export const isActive = (status: PrintJobStatus) => status === 'PENDING' || status === 'CLAIMED' || status === 'PRINTING';
export const needsAttention = (status: PrintJobStatus) => status === 'FAILED' || status === 'UNKNOWN';
/** A finished job a person may send again (a completed one prints whole, a failed one only what is missing). */
export const canReprint = (status: PrintJobStatus) => needsAttention(status) || status === 'COMPLETED';

export const agentOnline = (agent: PrintAgentInfo, now: number) =>
  agent.status === 'approved' && !!agent.lastSeenAt && now - Date.parse(agent.lastSeenAt) < AGENT_ONLINE_MS;

/** Labels a job printed for sure. */
export const printedCodes = (job: PrintJob) => job.strips.filter(s => s.status === 'COMPLETED').flatMap(s => s.codes);

/** The job's items as codes, "XL-001 ×2" for copies. */
export const jobCodes = (job: PrintJob) => job.items.map(i => (i.copies && i.copies > 1 ? `${i.id} ×${i.copies}` : i.id));

/** "XL-001, XL-002, GR-001 +4" */
export function codesSummary(codes: string[], shown = 3): string {
  return codes.length > shown ? `${codes.slice(0, shown).join(', ')} +${codes.length - shown}` : codes.join(', ');
}

export function parseCenterMm(input: string): number | null {
  const n = Number(input.replace(',', '.'));
  return Number.isFinite(n) && n >= CENTER_MM.min && n <= CENTER_MM.max ? n : null;
}

/** "18 декабря 2026, 19:53" in the viewer's time zone, through the app's date helper. */
export function formatWhen(iso: string, lang: 'ru' | 'en'): string {
  const d = new Date(iso);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${formatDate(day, lang)}, ${time}`;
}
