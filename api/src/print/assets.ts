// The renderer's binary assets, embedded in the bundle by esbuild's binary loader (.wasm, .ttf):
// see the API build script, template.yaml and api/dev/local-server.mjs. Tests read the same files from disk instead.
import wasm from '@resvg/resvg-wasm/index_bg.wasm';
import font from './assets/JetBrainsMono-Bold.ttf';
import type { PrintAssets } from './render';

export const assets: PrintAssets = { wasm, font };
