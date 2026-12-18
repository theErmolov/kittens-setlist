/**
 * The printer's raster format, and the preview decoded from it.
 *
 * A strip is stored exactly as the printer receives it: one 16-byte raster line (128 head dots, 1 bit each,
 * most significant bit first, 1 = ink) per dot along the tape. This is the layout upstream's `read_png()` produces
 * (rotate −90°, mirror, centre on the head), so the agent sends the bytes untouched. The preview PNG is decoded from
 * these same bytes, which is what makes it the exact print.
 */
import { crc32, deflateSync } from 'node:zlib';
import { HEAD_DOTS, PRINT_DOTS, PRINT_OFFSET } from './layout';

export const LINE_BYTES = HEAD_DOTS / 8;

/** RGBA pixels (width × PRINT_DOTS, row-major) → raster lines. Dark, opaque pixels are ink. */
export function rgbaToRaster(rgba: Uint8Array, width: number): Uint8Array {
  if (rgba.length !== width * PRINT_DOTS * 4) throw new Error(`Expected ${width}×${PRINT_DOTS} RGBA pixels`);
  const out = new Uint8Array(width * LINE_BYTES);
  for (let y = 0; y < PRINT_DOTS; y++) {
    const dot = PRINT_OFFSET + y, byte = dot >> 3, bit = 0x80 >> (dot & 7);
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const luma = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
      if (rgba[i + 3] >= 128 && luma < 128) out[x * LINE_BYTES + byte] |= bit;
    }
  }
  return out;
}

export function isInk(raster: Uint8Array, x: number, y: number): boolean {
  const dot = PRINT_OFFSET + y;
  return (raster[x * LINE_BYTES + (dot >> 3)] & (0x80 >> (dot & 7))) !== 0;
}

/** The printable band of a raster as a 1-bit greyscale PNG, one pixel per printer dot (black = ink). */
export function rasterToPng(raster: Uint8Array): Uint8Array {
  const width = raster.length / LINE_BYTES;
  if (!Number.isInteger(width) || width === 0) throw new Error('Not a raster');
  const rowBytes = Math.ceil(width / 8);
  const rows = new Uint8Array(PRINT_DOTS * (rowBytes + 1));
  for (let y = 0; y < PRINT_DOTS; y++) {
    const start = y * (rowBytes + 1) + 1; // the leading 0 is the "no filter" byte
    for (let x = 0; x < width; x++) {
      if (!isInk(raster, x, y)) rows[start + (x >> 3)] |= 0x80 >> (x & 7); // greyscale bit 1 = white
    }
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, PRINT_DOTS);
  header.set([1, 0, 0, 0, 0], 8); // bit depth 1, greyscale, deflate, adaptive filtering, no interlace
  return concat([
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** ORs a bitmap ('#' = ink, one string per row from the top) into the raster at `x`, vertically centred on the tape. */
export function stampBitmap(raster: Uint8Array, x: number, rows: readonly string[]) {
  const top = Math.floor((PRINT_DOTS - rows.length) / 2);
  rows.forEach((row, r) => {
    const dot = PRINT_OFFSET + top + r, byte = dot >> 3, bit = 0x80 >> (dot & 7);
    for (let c = 0; c < row.length; c++) if (row[c] === '#') raster[(x + c) * LINE_BYTES + byte] |= bit;
  });
}
