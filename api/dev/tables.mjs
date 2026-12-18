// @ts-nocheck — plain Node script (not part of the app's type-checked code)
// The DynamoDB tables of template.yaml (keys and indexes only), created in the local emulator.
const S = 'S';
const table = (TableName, hash, range, gsi) => ({
  TableName,
  BillingMode: 'PAY_PER_REQUEST',
  AttributeDefinitions: [...new Set([hash, range, gsi?.key].filter(Boolean))].map(AttributeName => ({ AttributeName, AttributeType: S })),
  KeySchema: [{ AttributeName: hash, KeyType: 'HASH' }, ...(range ? [{ AttributeName: range, KeyType: 'RANGE' }] : [])],
  ...(gsi ? { GlobalSecondaryIndexes: [{ IndexName: gsi.name, KeySchema: [{ AttributeName: gsi.key, KeyType: 'HASH' }], Projection: { ProjectionType: 'ALL' } }] } : {}),
});

export const TABLES = [
  table('kittens-notifications', 'id'),
  table('kittens-songs', 'id'),
  table('kittens-setlists', 'id'),
  table('kittens-musicians', 'id'),
  table('kittens-users', 'telegramId'),
  table('kittens-people', 'id', undefined, { name: 'telegramId-index', key: 'telegramId' }),
  table('kittens-sessions', 'token'),
  table('kittens-audit-log', 'pk', 'sk'),
  table('kittens-rehearsals', 'id'),
  table('kittens-budget', 'id'),
  table('kittens-inventory', 'id'),
  table('kittens-print-jobs', 'id'),
  table('kittens-print-strips', 'jobId', 'strip'),
  table('kittens-print-agents', 'id'),
  table('kittens-presence-v2', 'room', 'clientId'),
  table('kittens-personal-comments', 'scope', 'key'),
];
