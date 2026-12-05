import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const assets = new Map([
  ['worker.min.js', ['tesseract.js/dist/worker.min.js', 'text/javascript']],
  ['tesseract-core-lstm.wasm.js', ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'text/javascript']],
  ['tesseract-core-simd-lstm.wasm.js', ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'text/javascript']],
  ['tesseract-core-relaxedsimd-lstm.wasm.js', ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'text/javascript']],
  ['eng.traineddata.gz', ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'application/gzip']],
]);

export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return Array.from(assets.keys(), (asset) => ({ asset }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ asset: string }> }) {
  const { asset } = await params;
  const entry = assets.get(asset);
  if (!entry) return new Response(null, { status: 404 });

  const [path, contentType] = entry;
  const bytes = await readFile(join(process.cwd(), 'node_modules', path));
  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=300',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
