import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { db, dbGet, dbPut, dbDelete, dbScan } from '../lib/dynamo.js';
import { ok, err } from '../lib/response.js';
import type { InventoryItem, User } from '../lib/types.js';
import { logAudit, diffSummary } from '../lib/audit.js';
import {
  MAX_BATCH, cleanInventoryFields, inventoryCode, inventoryEntityName, isInventoryCategory, nextInventoryNumbers,
} from '../lib/inventory.js';

const TABLE = process.env.INVENTORY_TABLE ?? 'kittens-inventory';
const AUDITED_FIELDS = ['status', 'name', 'lengthM', 'kind', 'sockets', 'note'];

/** Put that fails instead of overwriting: the code is the key, so two concurrent adds cannot take the same number. */
async function putNew(item: InventoryItem): Promise<boolean> {
  try {
    await db.send(new PutCommand({ TableName: TABLE, Item: item as unknown as Record<string, unknown>, ConditionExpression: 'attribute_not_exists(id)' }));
    return true;
  } catch (e) {
    if ((e as { name?: string }).name === 'ConditionalCheckFailedException') return false;
    throw e;
  }
}

function parseBody(event: APIGatewayProxyEventV2): Record<string, unknown> | null {
  try {
    const body = JSON.parse(event.body ?? '{}') as unknown;
    return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : null;
  } catch { return null; }
}

export async function inventoryHandler(event: APIGatewayProxyEventV2, path: string, user: User) {
  const method = event.requestContext.http.method;
  const parts = path.split('/').filter(Boolean); // ['inventory'] | ['inventory', id]
  const id = parts[1] ? decodeURIComponent(parts[1]) : null;

  // ─── Collection: /inventory ───────────────────────────────────────────────
  if (!id) {
    if (method === 'GET') return ok(await dbScan<InventoryItem>(TABLE));
    if (method === 'POST') {
      // { category, count?, ...fields } → `count` items with consecutive numbers and the same fields.
      const body = parseBody(event);
      if (!body) return err('Invalid body');
      if (!isInventoryCategory(body.category)) return err('Invalid category');
      const category = body.category;
      const count = body.count === undefined ? 1 : Number(body.count);
      if (!Number.isInteger(count) || count < 1 || count > MAX_BATCH) return err('Invalid count');
      const fields = cleanInventoryFields(body, category);
      if (typeof fields === 'string') return err(fields);

      const actor = user.telegramId ?? user.id;
      const created: InventoryItem[] = [];
      // Retry on a lost race: re-read and continue after the new highest number.
      for (let attempt = 0; attempt < 5 && created.length < count; attempt++) {
        const existing = await dbScan<InventoryItem>(TABLE);
        for (const number of nextInventoryNumbers([...existing, ...created], category, count - created.length)) {
          const now = new Date().toISOString();
          const item: InventoryItem = { ...fields, id: inventoryCode(category, number), category, number, createdAt: now, createdBy: actor };
          if (!(await putNew(item))) break;
          created.push(item);
        }
      }
      if (created.length === 0) return err('Could not assign a number, try again', 409);
      const first = created[0], last = created[created.length - 1];
      await logAudit({
        action: 'inventory.create', actor: user, entityType: 'inventory', entityId: first.id,
        entityName: created.length > 1 ? `${first.id}…${last.id}` : inventoryEntityName(first),
        summary: created.length > 1 ? `добавлено ${created.length}: ${created.map(i => i.id).join(', ')}` : `добавлено ${first.id}`,
      });
      return ok(created, 201);
    }
    return err('Method not allowed', 405);
  }

  // ─── Item: /inventory/:id ─────────────────────────────────────────────────
  if (method === 'GET') {
    const item = await dbGet<InventoryItem>(TABLE, id);
    return item ? ok(item) : err('Not found', 404);
  }

  if (method === 'PUT') {
    const body = parseBody(event);
    if (!body) return err('Invalid body');
    const before = await dbGet<InventoryItem>(TABLE, id);
    if (!before) return err('Not found', 404);
    const fields = cleanInventoryFields(body, before.category);
    if (typeof fields === 'string') return err(fields);
    // The code, category and number are printed on the label: they never change.
    const item: InventoryItem = {
      ...fields, id, category: before.category, number: before.number,
      createdAt: before.createdAt, createdBy: before.createdBy, updatedAt: new Date().toISOString(),
    };
    await dbPut(TABLE, item as unknown as Record<string, unknown>);
    const summary = diffSummary(before as unknown as Record<string, unknown>, item as unknown as Record<string, unknown>, AUDITED_FIELDS);
    await logAudit({ action: 'inventory.update', actor: user, entityType: 'inventory', entityId: id, entityName: inventoryEntityName(item), summary });
    return ok(item);
  }

  if (method === 'DELETE') {
    const before = await dbGet<InventoryItem>(TABLE, id);
    await dbDelete(TABLE, id);
    await logAudit({ action: 'inventory.delete', actor: user, entityType: 'inventory', entityId: id, entityName: before ? inventoryEntityName(before) : id, summary: 'удалено' });
    return ok({ deleted: id });
  }

  return err('Method not allowed', 405);
}
