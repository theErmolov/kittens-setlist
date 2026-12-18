/**
 * Label layout for the Brother PT-P300BT: physical sizes in millimetres → an SVG drawing in printer dots.
 *
 * The printer prints at 180 DPI with a 128-dot head; on 12 mm tape the printable band is the middle 64 dots (≈ 9 mm).
 * A drawing is `width` dots along the tape × 64 dots across it. Labels are packed into strips, one strip per print:
 * the printer refuses prints longer than ~0.5 m and wastes ~25 mm of tape before each print, so a batch goes out as a
 * few long strips with scissor marks between the labels rather than one print per label.
 */

export const DPI = 180;
export const HEAD_DOTS = 128;
export const PRINT_DOTS = 64;
/** The printable band sits in the middle of the head: dots 32…95. */
export const PRINT_OFFSET = (HEAD_DOTS - PRINT_DOTS) / 2;
/** Upstream measured 0.499 m as the longest printable area; leave room for the printer's own margins. */
export const MAX_STRIP_MM = 450;

export const CENTER_MM = { default: 25, min: 20, max: 50 } as const;

export const mmToDots = (mm: number) => Math.round((mm * DPI) / 25.4);
export const dotsToMm = (dots: number) => Math.round(((dots * 25.4) / DPI) * 10) / 10;

/** JetBrains Mono Bold: every glyph is 600/1000 em wide, capitals are 730/1000 em tall. */
export const FONT_FAMILY = 'JetBrains Mono';
const ADVANCE_EM = 0.6;
const CAP_EM = 0.73;
const CODE_SIZE = 50;
const NAME_SIZE = 40;
/** One baseline for the code and the name, capitals of the code centred on the tape. */
const BASELINE = Math.round((PRINT_DOTS + CODE_SIZE * CAP_EM) / 2);

const END_PAD = mmToDots(2);
const GAP = 8;
const INNER_PAD = mmToDots(1.5);
const CUT_WIDTH = 2;

export type LabelKind = 'flag' | 'tag';

export interface LabelSpec {
  /** The inventory code, e.g. XL-014. */
  code: string;
  kind: LabelKind;
  /** Printed after the code on a tag when the batch asks for names. */
  name?: string;
}

export interface LayoutOptions {
  /** Blank centre of a cable flag, wrapped around the cable. */
  centerMm: number;
  /** Tags carry the equipment name. */
  printName: boolean;
}

type Part =
  | { type: 'cat'; x: number }
  | { type: 'text'; x: number; text: string; size: number }
  | { type: 'guide'; x: number };

export interface LabelLayout { code: string; width: number; parts: Part[] }

export interface StripLayout {
  width: number;
  /** Where each label starts and ends along the strip (dots), in print order. */
  labels: { code: string; x: number; width: number }[];
  cuts: number[];
  parts: Part[];
}

const textWidth = (text: string, size: number) => Math.ceil([...text].length * size * ADVANCE_EM);

export function cleanName(name: string | undefined): string {
  return (name ?? '').replace(/\s+/g, ' ').trim();
}

/** One label, from its left end: `cat code` for a tag (plus the name when asked), `cat code | centre | code cat` for a flag. */
export function layoutLabel(spec: LabelSpec, opts: LayoutOptions, catWidth: number): LabelLayout {
  const cat = catWidth;
  const codeW = textWidth(spec.code, CODE_SIZE);
  const parts: Part[] = [];
  let x = END_PAD;
  parts.push({ type: 'cat', x });
  x += cat + GAP;
  parts.push({ type: 'text', x, text: spec.code, size: CODE_SIZE });
  x += codeW;

  if (spec.kind === 'flag') {
    // Folded around the cable, both halves face out and read the same way: no rotation, just a mirrored layout.
    x += INNER_PAD;
    const center = mmToDots(opts.centerMm);
    parts.push({ type: 'guide', x: x + Math.floor(center / 2) });
    x += center + INNER_PAD;
    parts.push({ type: 'text', x, text: spec.code, size: CODE_SIZE });
    x += codeW + GAP;
    parts.push({ type: 'cat', x });
    x += cat;
  } else {
    const name = opts.printName ? cleanName(spec.name) : '';
    if (name) {
      x += GAP * 2;
      parts.push({ type: 'text', x, text: name, size: NAME_SIZE });
      x += textWidth(name, NAME_SIZE);
    }
  }
  return { code: spec.code, width: x + END_PAD, parts };
}

export class LabelTooLongError extends Error {
  constructor(public code: string) { super(`Label ${code} is longer than one print`); }
}

/**
 * Packs labels into strips in the requested order, each strip at most MAX_STRIP_MM long.
 * A scissor mark goes before every label: it ends the tape the printer feeds before the strip, or the previous label
 * (or the previous strip, when strips are chained). Nothing follows the last label: the printer's own cutter ends the strip.
 */
export function packStrips(labels: LabelLayout[], maxDots = mmToDots(MAX_STRIP_MM)): StripLayout[] {
  const strips: StripLayout[] = [];
  let current: StripLayout | null = null;
  for (const label of labels) {
    if (label.width + CUT_WIDTH > maxDots) throw new LabelTooLongError(label.code);
    if (!current || current.width + CUT_WIDTH + label.width > maxDots) {
      current = { width: 0, labels: [], cuts: [], parts: [] };
      strips.push(current);
    }
    current.cuts.push(current.width);
    const x = current.width + CUT_WIDTH;
    current.labels.push({ code: label.code, x, width: label.width });
    for (const p of label.parts) current.parts.push({ ...p, x: p.x + x });
    current.width = x + label.width;
  }
  return strips;
}

const escapeXml = (s: string) => s.replace(/[<>&"']/g, c => `&#${c.charCodeAt(0)};`);

/**
 * The strip as SVG: black ink on white, exactly PRINT_DOTS tall and `width` dots long. The cats are not in it: they are
 * a ready 1-bit bitmap (cat-bitmap.ts), stamped into the raster at `catPositions()`.
 */
export function stripSvg(strip: StripLayout): string {
  const body: string[] = [`<rect width="${strip.width}" height="${PRINT_DOTS}" fill="white"/>`];
  for (const p of strip.parts) {
    if (p.type === 'cat') continue;
    if (p.type === 'text') {
      body.push(`<text x="${p.x}" y="${BASELINE}" font-family="${FONT_FAMILY}" font-weight="700" font-size="${p.size}" fill="black">${escapeXml(p.text)}</text>`);
    } else {
      // Cable alignment guide: short dashes at the tape edges only, so the middle stays clean for the adhesive.
      for (const [y, h] of [[0, 4], [7, 4], [PRINT_DOTS - 11, 4], [PRINT_DOTS - 4, 4]]) {
        body.push(`<rect x="${p.x - 1}" y="${y}" width="2" height="${h}" fill="black"/>`);
      }
    }
  }
  // Scissor marks: a dashed line across the whole tape before each label (the last one ends at the printer's cutter).
  for (const x of strip.cuts) {
    for (let y = 0; y < PRINT_DOTS; y += 8) body.push(`<rect x="${x}" y="${y}" width="${CUT_WIDTH}" height="5" fill="black"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${strip.width}" height="${PRINT_DOTS}" viewBox="0 0 ${strip.width} ${PRINT_DOTS}" shape-rendering="crispEdges">${body.join('')}</svg>`;
}

export const catPositions = (strip: StripLayout) => strip.parts.filter(p => p.type === 'cat').map(p => p.x);
