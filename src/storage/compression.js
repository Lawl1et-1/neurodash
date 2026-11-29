/**
 * gzip helpers that work in both the browser (CompressionStream) and Node
 * (zlib). Archive blobs and the training state are stored gzipped.
 */
const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof window === 'undefined';
let zlib = null;
async function nodeZlib() {
  if (!zlib) zlib = await import('node:zlib');
  return zlib;
}

async function streamThrough(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

export async function gzip(bytes) {
  if (isNode) return new Uint8Array((await nodeZlib()).gzipSync(bytes, { level: 6 }));
  return streamThrough(bytes, new CompressionStream('gzip'));
}

export async function gunzip(bytes) {
  if (isNode) return new Uint8Array((await nodeZlib()).gunzipSync(bytes));
  return streamThrough(bytes, new DecompressionStream('gzip'));
}

export async function gzipJSON(obj) { return gzip(new TextEncoder().encode(JSON.stringify(obj))); }
export async function gunzipJSON(bytes) { return JSON.parse(new TextDecoder().decode(await gunzip(bytes))); }
