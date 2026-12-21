/**
 * Label printing. Admins create jobs from inventory items, preview the exact raster and confirm; a local print agent on the
 * Mac next to the Brother PT-P300BT polls for confirmed jobs, prints them and reports back. The agent starts every
 * request (no inbound connection to the Mac) and authenticates with its own token, approved once by an admin.
 */
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { DeleteCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { db, dbGet, dbQueryPartition, dbScan } from '../lib/dynamo.js';
import { err, ok } from '../lib/response.js';
import type { InventoryItem, User } from '../lib/types.js';
import {
  DRAFT_TTL_S, ItemTooLargeError, MAX_COPIES, MAX_LABELS, PAIRING_MS, PRINT_ERROR_CODES, assertItemFits, canDelete, claimJob, epochS,
  extendLease, finishJob, labelKind, nextPending, normalizeCode, pairingCode, queueJob, recoverExpired, reportStrip, stripKey,
  type PrintAgent, type PrintErrorCode, type PrintJob, type PrintStripItem, type PrintStripStatus,
} from '../lib/print-jobs.js';
import { CENTER_MM, LabelTooLongError, cleanName } from '../print/layout.js';
import { rasterToPng } from '../print/raster.js';
import { renderLabels, type PrintAssets } from '../print/render.js';

const JOBS = process.env.PRINT_JOBS_TABLE ?? 'kittens-print-jobs';
const STRIPS = process.env.PRINT_STRIPS_TABLE ?? 'kittens-print-strips';
const AGENTS = process.env.PRINT_AGENTS_TABLE ?? 'kittens-print-agents';
const INVENTORY = process.env.INVENTORY_TABLE ?? 'kittens-inventory';

/** The bundled font, wasm and cat (loaded on first use; tests provide them from disk). */
let loadAssets: () => Promise<PrintAssets> = async () => (await import('../print/assets.js')).assets;
export function setPrintAssets(assets: PrintAssets) { loadAssets = async () => assets; }

/** Clock, replaceable in tests. */
let clock = () => Date.now();
export function setPrintClock(now: () => number) { clock = now; }

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
/** Agents are known to the UI by a prefix of their token hash. */
const agentRef = (agent: PrintAgent) => agent.id.slice(0, 16);

function parseBody(event: APIGatewayProxyEventV2): Record<string, unknown> | null {
  try {
    const body = JSON.parse(event.body ?? '{}') as unknown;
    return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : null;
  } catch { return null; }
}

const isConditionFailure = (e: unknown) => (e as { name?: string }).name === 'ConditionalCheckFailedException';

// ─── Storage ─────────────────────────────────────────────────────────────────

/** Writes the job if nobody else changed it since `version` (0 = a new job). */
async function saveJob(job: PrintJob, version: number): Promise<PrintJob> {
  const item = { ...job, version: version + 1 };
  assertItemFits(`job ${job.id}`, item as unknown as Record<string, unknown>);
  await db.send(new PutCommand({
    TableName: JOBS,
    Item: item,
    ...(version === 0
      ? { ConditionExpression: 'attribute_not_exists(id)' }
      : { ConditionExpression: 'version = :v', ExpressionAttributeValues: { ':v': version } }),
  }));
  return item;
}

/** Read-modify-write with retries on a concurrent change. `change` returns the new job, the same job (no-op) or an error. */
async function updateJob(id: string, change: (job: PrintJob) => PrintJob | string | null): Promise<PrintJob | { fail: string; status: number }> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const job = await dbGet<PrintJob>(JOBS, id);
    if (!job) return { fail: 'Not found', status: 404 };
    const next = change(job);
    if (typeof next === 'string') return { fail: next, status: 409 };
    if (next === null || next === job) return job;
    try { return await saveJob(next, job.version); } catch (e) { if (!isConditionFailure(e)) throw e; }
  }
  return { fail: 'Busy, try again', status: 409 };
}

/** Jobs whose agent went silent are recovered whenever jobs are listed or claimed. */
async function listJobs(): Promise<PrintJob[]> {
  const now = clock();
  const jobs = await dbScan<PrintJob>(JOBS);
  return Promise.all(jobs.map(async job => {
    const recovered = recoverExpired(job, now);
    if (!recovered) return job;
    try { return await saveJob(recovered, job.version); } catch (e) { if (isConditionFailure(e)) return job; throw e; }
  }));
}

async function getJob(id: string): Promise<PrintJob | undefined> {
  const job = await dbGet<PrintJob>(JOBS, id);
  const recovered = job && recoverExpired(job, clock());
  if (!job || !recovered) return job;
  try { return await saveJob(recovered, job.version); } catch (e) { if (isConditionFailure(e)) return dbGet<PrintJob>(JOBS, id); throw e; }
}

async function stripsOf(jobId: string): Promise<PrintStripItem[]> {
  const items = await dbQueryPartition<PrintStripItem>(STRIPS, 'jobId', jobId, true);
  return items.sort((a, b) => a.strip.localeCompare(b.strip));
}

async function deleteJob(job: PrintJob) {
  await db.send(new DeleteCommand({ TableName: JOBS, Key: { id: job.id } }));
  await Promise.all(job.strips.map(s => db.send(new DeleteCommand({ TableName: STRIPS, Key: { jobId: job.id, strip: stripKey(s.index) } }))));
}

/** What the UI sees of a job: no agent token hash. */
function publicJob(job: PrintJob) {
  const { agentId: _agentId, ...rest } = job;
  return rest;
}

async function jobWithPreviews(job: PrintJob) {
  const strips = await stripsOf(job.id);
  return {
    job: publicJob(job),
    previews: strips.map(s => ({ index: Number(s.strip), lines: s.lines, png: Buffer.from(rasterToPng(toBytes(s.raster))).toString('base64') })),
  };
}

/** DynamoDB binary comes back as Uint8Array (or Buffer); both are fine. */
const toBytes = (raster: unknown) => (raster instanceof Uint8Array ? raster : new Uint8Array(raster as ArrayBuffer));

// ─── Admin routes: /print/jobs, /print/agents ────────────────────────────────

async function createJob(body: Record<string, unknown>, user: User) {
  const ids = Array.isArray(body.itemIds) ? body.itemIds.filter((v): v is string => typeof v === 'string') : [];
  if (!ids.length || ids.length !== (body.itemIds as unknown[]).length) return err('itemIds required');
  if (new Set(ids).size !== ids.length) return err('Duplicate items');
  // copies: { [itemId]: n } — identical labels printed one after another.
  const copiesIn = body.copies && typeof body.copies === 'object' && !Array.isArray(body.copies) ? body.copies as Record<string, unknown> : {};
  const copies = new Map<string, number>();
  for (const id of ids) {
    const n = copiesIn[id] === undefined ? 1 : Number(copiesIn[id]);
    if (!Number.isInteger(n) || n < 1 || n > MAX_COPIES) return err('Invalid copies');
    copies.set(id, n);
  }
  if ([...copies.values()].reduce((a, b) => a + b, 0) > MAX_LABELS) return err(`At most ${MAX_LABELS} labels per job`);
  const centerMm = body.centerMm === undefined ? CENTER_MM.default : Number(body.centerMm);
  if (!Number.isFinite(centerMm) || centerMm < CENTER_MM.min || centerMm > CENTER_MM.max) return err('Invalid centerMm');
  const printName = body.printName === true;

  const inventory = new Map((await dbScan<InventoryItem>(INVENTORY)).map(i => [i.id, i]));
  const missing = ids.filter(id => !inventory.has(id));
  if (missing.length) return err(`Unknown items: ${missing.join(', ')}`, 404);
  const items = ids.map(id => ({ id, kind: labelKind(inventory.get(id)!.category), ...(copies.get(id)! > 1 ? { copies: copies.get(id)! } : {}) }));

  let strips;
  try {
    const labels = items.flatMap(i => Array.from({ length: i.copies ?? 1 }, () => ({ code: i.id, kind: i.kind, name: cleanName(inventory.get(i.id)!.name) })));
    strips = await renderLabels(labels, { centerMm, printName }, await loadAssets());
  } catch (e) {
    if (e instanceof LabelTooLongError) return err(`Label ${e.code} is too long to print`);
    throw e;
  }

  const now = clock(), at = new Date(now).toISOString(), id = randomUUID();
  const expiresAt = epochS(now) + DRAFT_TTL_S;
  const job: PrintJob = {
    id, status: 'DRAFT', version: 0, createdAt: at, createdBy: user.telegramId ?? user.id, updatedAt: at,
    options: { centerMm, printName }, items, attempts: 0, expiresAt,
    strips: strips.map((s, index) => ({ index, codes: s.codes, lines: s.lines, status: 'PENDING' })),
  };
  const stripItems: PrintStripItem[] = strips.map((s, index) => ({ jobId: id, strip: stripKey(index), lines: s.lines, raster: s.raster, expiresAt }));
  try {
    // Every item is measured before anything is written: a batch is stored whole or not at all.
    for (const s of stripItems) assertItemFits(`strip ${s.strip}`, s as unknown as Record<string, unknown>);
    assertItemFits('job', { ...job, version: 1 } as unknown as Record<string, unknown>);
  } catch (e) {
    if (e instanceof ItemTooLargeError) return err(`Print job too large (${e.what}: ${e.bytes} bytes)`, 413);
    throw e;
  }
  // Strips first: a job never points at strips that are not there yet.
  for (const s of stripItems) await db.send(new PutCommand({ TableName: STRIPS, Item: s }));
  const saved = await saveJob(job, 0);
  return ok(await jobWithPreviews(saved), 201);
}

function agentView(agent: PrintAgent) {
  return {
    id: agentRef(agent), name: agent.name, status: agent.status, code: agent.status === 'pending' ? agent.code : undefined,
    createdAt: agent.createdAt, approvedAt: agent.approvedAt, lastSeenAt: agent.lastSeenAt, state: agent.state, message: agent.message,
  };
}

const livePairing = (agent: PrintAgent, now: number) => agent.status === 'approved' || (agent.expiresAt ?? 0) > epochS(now);

export async function printHandler(event: APIGatewayProxyEventV2, path: string, user: User) {
  const method = event.requestContext.http.method;
  const parts = path.split('/').filter(Boolean); // ['print', 'jobs' | 'agents', id?, action?]
  const [, collection, rawId, action] = parts;
  const id = rawId ? decodeURIComponent(rawId) : null;

  if (collection === 'jobs') {
    if (!id) {
      if (method === 'GET') {
        const jobs = (await listJobs()).filter(j => j.expiresAt > epochS(clock()));
        jobs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        return ok(jobs.slice(0, 50).map(publicJob));
      }
      if (method === 'POST') {
        const body = parseBody(event);
        return body ? createJob(body, user) : err('Invalid body');
      }
      return err('Method not allowed', 405);
    }
    if (!action && method === 'GET') {
      const job = await getJob(id);
      return job ? ok(await jobWithPreviews(job)) : err('Not found', 404);
    }
    if (action === 'confirm' && method === 'POST') {
      const result = await updateJob(id, job => queueJob(job, clock()));
      return 'fail' in result ? err(result.fail, result.status) : ok(publicJob(result));
    }
    if (!action && method === 'DELETE') {
      const job = await dbGet<PrintJob>(JOBS, id);
      if (!job) return ok({ ok: true });
      if (!canDelete(job, clock())) return err('The job is being printed', 409);
      await deleteJob(job);
      return ok({ ok: true });
    }
    return err('Not found', 404);
  }

  if (collection === 'agents') {
    const now = clock();
    if (!id && method === 'GET') {
      const agents = (await dbScan<PrintAgent>(AGENTS)).filter(a => livePairing(a, now));
      return ok(agents.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(agentView));
    }
    if (id === 'approve' && method === 'POST') {
      const code = normalizeCode(parseBody(event)?.code);
      if (!code) return err('Code required');
      const agent = (await dbScan<PrintAgent>(AGENTS)).find(a => a.status === 'pending' && a.code === code && livePairing(a, now));
      if (!agent) return err('Unknown or expired code', 404);
      const approved: PrintAgent = { ...agent, status: 'approved', code: undefined, expiresAt: undefined, approvedAt: new Date(now).toISOString(), approvedBy: user.telegramId ?? user.id };
      await db.send(new PutCommand({ TableName: AGENTS, Item: approved }));
      return ok(agentView(approved));
    }
    if (id && method === 'DELETE') {
      const agent = (await dbScan<PrintAgent>(AGENTS)).find(a => agentRef(a) === id);
      if (agent) await db.send(new DeleteCommand({ TableName: AGENTS, Key: { id: agent.id } }));
      return ok({ ok: true });
    }
    return err('Not found', 404);
  }

  return err('Not found', 404);
}

// ─── Agent routes: /print/agent/… ────────────────────────────────────────────

async function agentFromEvent(event: APIGatewayProxyEventV2): Promise<PrintAgent | null> {
  const header = event.headers?.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (token.length < 32) return null;
  const agent = await dbGet<PrintAgent>(AGENTS, hashToken(token));
  return agent && livePairing(agent, clock()) ? agent : null;
}

async function touchAgent(agent: PrintAgent, state: PrintAgent['state'], message: string | undefined) {
  const next: PrintAgent = { ...agent, lastSeenAt: new Date(clock()).toISOString(), state, message: message?.slice(0, 300) || undefined };
  await db.send(new PutCommand({ TableName: AGENTS, Item: next }));
}

const STRIP_STATUSES: readonly PrintStripStatus[] = ['PRINTING', 'COMPLETED', 'FAILED', 'UNKNOWN'];
const MAX_PENDING_PAIRINGS = 10;

export async function printAgentHandler(event: APIGatewayProxyEventV2, path: string) {
  const method = event.requestContext.http.method;
  const parts = path.split('/').filter(Boolean); // ['print', 'agent', action, …]
  const action = parts[2];
  const now = clock();

  // Pairing: the agent made a random token and sends only its hash; an admin approves the code it shows.
  if (action === 'pair' && method === 'POST') {
    const body = parseBody(event);
    const tokenHash = typeof body?.tokenHash === 'string' ? body.tokenHash.toLowerCase() : '';
    if (!/^[0-9a-f]{64}$/.test(tokenHash)) return err('tokenHash required');
    const name = typeof body?.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 60) : 'Print agent';
    const all = await dbScan<PrintAgent>(AGENTS);
    if (all.filter(a => a.status === 'pending' && livePairing(a, now)).length >= MAX_PENDING_PAIRINGS) return err('Too many pending pairings', 429);
    const agent: PrintAgent = {
      id: tokenHash, name, status: 'pending', code: pairingCode(n => randomBytes(n)),
      createdAt: new Date(now).toISOString(), expiresAt: epochS(now + PAIRING_MS),
    };
    try {
      await db.send(new PutCommand({ TableName: AGENTS, Item: agent, ConditionExpression: 'attribute_not_exists(id)' }));
    } catch (e) {
      if (isConditionFailure(e)) return err('Already paired', 409);
      throw e;
    }
    return ok({ code: agent.code, expiresAt: new Date(now + PAIRING_MS).toISOString() }, 201);
  }

  const agent = await agentFromEvent(event);
  if (!agent) return err('Unknown agent', 401);
  if (action === 'me' && method === 'GET') return ok({ name: agent.name, status: agent.status, code: agent.code });
  if (agent.status !== 'approved') return err('Waiting for approval', 403);
  const body = parseBody(event) ?? {};

  if (action === 'heartbeat' && method === 'POST') {
    const state = body.state === 'printing' || body.state === 'error' ? body.state : 'idle';
    await touchAgent(agent, state, typeof body.message === 'string' ? body.message : undefined);
    if (typeof body.jobId === 'string') {
      const result = await updateJob(body.jobId, job => extendLease(job, agent.id, clock()));
      if ('fail' in result) return err(result.fail, result.status);
    }
    return ok({ ok: true });
  }

  if (action === 'claim' && method === 'POST') {
    await touchAgent(agent, 'idle', undefined);
    // Several agents may poll at once: the conditional write decides, the loser tries the next job.
    for (let attempt = 0; attempt < 4; attempt++) {
      const job = nextPending(await listJobs());
      if (!job) return ok({ job: null });
      let claimed: PrintJob;
      try { claimed = await saveJob(claimJob(job, agent, clock()), job.version); } catch (e) { if (isConditionFailure(e)) continue; throw e; }
      const strips = await stripsOf(job.id);
      const pending = new Set(claimed.strips.filter(s => s.status === 'PENDING').map(s => s.index));
      return ok({
        job: publicJob(claimed),
        strips: strips
          .filter(s => pending.has(Number(s.strip)))
          .map(s => ({ index: Number(s.strip), lines: s.lines, codes: claimed.strips.find(x => x.index === Number(s.strip))?.codes ?? [], raster: Buffer.from(toBytes(s.raster)).toString('base64') })),
      });
    }
    return ok({ job: null });
  }

  // /print/agent/jobs/:id/strips/:n  and  /print/agent/jobs/:id/finish
  if (action === 'jobs' && parts[3] && method === 'POST') {
    const jobId = decodeURIComponent(parts[3]);
    if (parts[4] === 'strips' && parts[5] !== undefined) {
      const index = Number(parts[5]);
      const status = body.status as PrintStripStatus;
      if (!Number.isInteger(index) || !STRIP_STATUSES.includes(status)) return err('Invalid strip report');
      const result = await updateJob(jobId, job => reportStrip(job, agent.id, index, status, clock()));
      return 'fail' in result ? err(result.fail, result.status) : ok(publicJob(result));
    }
    if (parts[4] === 'finish') {
      const error = body.error === undefined ? undefined : body.error as PrintErrorCode;
      if (error !== undefined && !PRINT_ERROR_CODES.includes(error)) return err('Invalid error code');
      const detail = typeof body.detail === 'string' ? body.detail.slice(0, 500) : undefined;
      const result = await updateJob(jobId, job => finishJob(job, agent.id, error, detail, clock()));
      return 'fail' in result ? err(result.fail, result.status) : ok(publicJob(result));
    }
  }
  return err('Not found', 404);
}
