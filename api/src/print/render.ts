/**
 * The label renderer: inventory labels → printer raster strips. Independent of the printer connection.
 * Text and marks are drawn by resvg (WebAssembly, no native libraries in the Lambda) with the bundled JetBrains Mono Bold;
 * the cat is a ready printer bitmap (cat-bitmap.ts, made by api/scripts/convert-cat.mjs) stamped in afterwards.
 */
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import { CAT_BITMAP } from './cat-bitmap';
import { FONT_FAMILY, PRINT_DOTS, PRINT_DOTS as TAPE, catPositions, layoutLabel, packStrips, stripSvg, type LabelSpec, type LayoutOptions } from './layout';
import { rgbaToRaster, stampBitmap } from './raster';

export interface PrintAssets {
  wasm: Uint8Array;
  font: Uint8Array;
}

export interface RenderedStrip {
  /** Label codes on this strip, in print order. */
  codes: string[];
  /** Raster lines (one per dot along the tape), see raster.ts. */
  raster: Uint8Array;
  lines: number;
}

let wasmReady: Promise<void> | undefined;

export async function renderLabels(specs: LabelSpec[], opts: LayoutOptions, assets: PrintAssets): Promise<RenderedStrip[]> {
  wasmReady ??= initWasm(assets.wasm).catch(err => { wasmReady = undefined; throw err; });
  await wasmReady;
  if (CAT_BITMAP.length > TAPE) throw new Error('The cat bitmap is taller than the printable band');
  const catWidth = CAT_BITMAP[0].length;
  const strips = packStrips(specs.map(s => layoutLabel(s, opts, catWidth)));
  return strips.map(strip => {
    const resvg = new Resvg(stripSvg(strip), {
      fitTo: { mode: 'original' },
      font: { fontBuffers: [assets.font], defaultFontFamily: FONT_FAMILY, monospaceFamily: FONT_FAMILY },
      textRendering: 2,
    });
    try {
      const image = resvg.render();
      try {
        if (image.width !== strip.width || image.height !== PRINT_DOTS) throw new Error(`Rendered ${image.width}×${image.height}, expected ${strip.width}×${PRINT_DOTS}`);
        const raster = rgbaToRaster(image.pixels, image.width);
        for (const x of catPositions(strip)) stampBitmap(raster, x, CAT_BITMAP);
        return { codes: strip.labels.map(l => l.code), raster, lines: image.width };
      } finally { image.free(); }
    } finally { resvg.free(); }
  });
}
