import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const models = ['tiny_face_detector', 'face_landmark_68_tiny', 'face_recognition'];
const assets = new Set(models.flatMap((model) => [
  model + '_model-weights_manifest.json',
  model + '_model.bin',
]));

export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return Array.from(assets, (asset) => ({ asset }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ asset: string }> }) {
  const { asset } = await params;
  if (!assets.has(asset)) return new Response(null, { status: 404 });
  const bytes = await readFile(join(process.cwd(), 'node_modules', '@vladmandic/face-api/model', asset));
  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': asset.endsWith('.json') ? 'application/json' : 'application/octet-stream',
      'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=300',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
