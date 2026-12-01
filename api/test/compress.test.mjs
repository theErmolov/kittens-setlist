import assert from 'node:assert/strict';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { compressResponse } from '../dist/lib/compress.js';

const big = { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Array(500).fill({ title: 'Song', artist: 'Artist' })) };

test('large JSON is gzipped for clients that accept it', () => {
  const res = compressResponse(big, { headers: { 'accept-encoding': 'gzip, deflate, br' } });
  assert.equal(res.isBase64Encoded, true);
  assert.equal(res.headers['Content-Encoding'], 'gzip');
  assert.equal(res.headers['Content-Type'], 'application/json');
  assert.equal(gunzipSync(Buffer.from(res.body, 'base64')).toString(), big.body);
  assert.ok(res.body.length < big.body.length / 5);
});

test('small bodies and clients without gzip are untouched', () => {
  assert.equal(compressResponse(big, { headers: {} }), big);
  const small = { statusCode: 200, body: '{"ok":true}' };
  assert.equal(compressResponse(small, { headers: { 'accept-encoding': 'gzip' } }), small);
});
