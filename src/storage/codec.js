/**
 * Compact binary codec for the generation archive.
 *
 * One generation = one blob (then gzip-compressed by the store):
 *
 *   magic "NDGA" | version u8 | gen u32 | count u32 | levelChecksum u32
 *   per individual:
 *     id u32 | origin u8 | nParents u8 | parents u32[]
 *     nMutations u16 | per mutation: op u8, nArgs u8, args i16[]
 *     nNetworks u8 | per network: nNeurons u8 | per neuron: type u8, dx i8, dy i8
 *     fitness f64
 *     distance f64 | obstacles u16 | progression f64 | survival u32 | completion u8 | jumps u16
 *     deathCause u8 | deathX f64 | deathY f64 | ticks u32
 *     nJumps u16 | jump ticks as varint deltas | firing network u8 per jump
 *
 * Doubles are stored exactly (f64), so a decoded record compares bit-for-bit
 * with a fresh re-simulation. A typical individual is ~100-200 bytes before
 * compression, so 1,000 individuals x 500 generations stays well under 100 MB
 * raw and a fraction of that gzipped.
 */
const MAGIC = [0x4e, 0x44, 0x47, 0x41]; // "NDGA"
const VERSION = 1;

class Writer {
  constructor(cap = 1 << 16) { this.buf = new Uint8Array(cap); this.view = new DataView(this.buf.buffer); this.o = 0; }
  ensure(n) {
    if (this.o + n <= this.buf.length) return;
    let cap = this.buf.length * 2;
    while (cap < this.o + n) cap *= 2;
    const nb = new Uint8Array(cap); nb.set(this.buf); this.buf = nb; this.view = new DataView(nb.buffer);
  }
  u8(v) { this.ensure(1); this.view.setUint8(this.o, v); this.o += 1; }
  i8(v) { this.ensure(1); this.view.setInt8(this.o, v); this.o += 1; }
  u16(v) { this.ensure(2); this.view.setUint16(this.o, v, true); this.o += 2; }
  i16(v) { this.ensure(2); this.view.setInt16(this.o, v, true); this.o += 2; }
  u32(v) { this.ensure(4); this.view.setUint32(this.o, v >>> 0, true); this.o += 4; }
  f64(v) { this.ensure(8); this.view.setFloat64(this.o, v, true); this.o += 8; }
  varint(v) { while (v >= 0x80) { this.u8((v & 0x7f) | 0x80); v >>>= 7; } this.u8(v); }
  bytes() { return this.buf.slice(0, this.o); }
}

class Reader {
  constructor(bytes) { this.buf = bytes; this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); this.o = 0; }
  u8() { return this.view.getUint8(this.o++); }
  i8() { return this.view.getInt8(this.o++); }
  u16() { const v = this.view.getUint16(this.o, true); this.o += 2; return v; }
  i16() { const v = this.view.getInt16(this.o, true); this.o += 2; return v; }
  u32() { const v = this.view.getUint32(this.o, true); this.o += 4; return v; }
  f64() { const v = this.view.getFloat64(this.o, true); this.o += 8; return v; }
  varint() { let v = 0, s = 0, b; do { b = this.u8(); v |= (b & 0x7f) << s; s += 7; } while (b & 0x80); return v >>> 0; }
}

/** Encode one generation's archive records (see toRecord in genetic_algorithm.js). */
export function encodeGeneration(gen, records, levelChecksum) {
  const w = new Writer();
  for (const b of MAGIC) w.u8(b);
  w.u8(VERSION); w.u32(gen); w.u32(records.length); w.u32(levelChecksum);
  for (const r of records) {
    w.u32(r.id); w.u8(r.origin);
    w.u8(r.parents.length); for (const p of r.parents) w.u32(p);
    w.u16(r.mutations.length);
    for (const m of r.mutations) { w.u8(m[0]); w.u8(m.length - 1); for (let i = 1; i < m.length; i++) w.i16(m[i]); }
    const nets = r.genome.networks;
    w.u8(nets.length);
    for (const net of nets) { w.u8(net.neurons.length); for (const n of net.neurons) { w.u8(n.type); w.i8(n.dx); w.i8(n.dy); } }
    w.f64(r.fitness);
    const c = r.components;
    w.f64(c.distance); w.u16(c.obstacles); w.f64(c.progression); w.u32(c.survival); w.u8(c.completion); w.u16(c.jumps);
    w.u8(r.deathCause); w.f64(r.deathX); w.f64(r.deathY); w.u32(r.ticks);
    w.u16(r.jumpTicks.length);
    let prev = 0;
    for (const t of r.jumpTicks) { w.varint(t - prev); prev = t; }
    for (const k of r.jumpNets) w.u8(k);
  }
  return w.bytes();
}

export function decodeGeneration(bytes) {
  const r = new Reader(bytes);
  for (const b of MAGIC) if (r.u8() !== b) throw new Error('Not a NeuroDash generation archive');
  const version = r.u8();
  if (version !== VERSION) throw new Error(`Unsupported archive version ${version}`);
  const gen = r.u32(), count = r.u32(), levelChecksum = r.u32();
  const records = new Array(count);
  for (let k = 0; k < count; k++) {
    const id = r.u32(), origin = r.u8();
    const parents = []; for (let i = r.u8(); i > 0; i--) parents.push(r.u32());
    const mutations = [];
    for (let i = r.u16(); i > 0; i--) { const m = [r.u8()]; for (let a = r.u8(); a > 0; a--) m.push(r.i16()); mutations.push(m); }
    const networks = [];
    for (let i = r.u8(); i > 0; i--) {
      const neurons = [];
      for (let j = r.u8(); j > 0; j--) neurons.push({ type: r.u8(), dx: r.i8(), dy: r.i8() });
      networks.push({ neurons });
    }
    const fitness = r.f64();
    const components = {
      distance: r.f64(), obstacles: r.u16(), progression: r.f64(), survival: r.u32(), completion: r.u8(), jumps: r.u16(),
    };
    const deathCause = r.u8(), deathX = r.f64(), deathY = r.f64(), ticks = r.u32();
    const nJ = r.u16();
    const jumpTicks = new Array(nJ);
    let prev = 0;
    for (let i = 0; i < nJ; i++) { prev += r.varint(); jumpTicks[i] = prev; }
    const jumpNets = new Array(nJ);
    for (let i = 0; i < nJ; i++) jumpNets[i] = r.u8();
    records[k] = {
      id, gen, origin, parents, mutations, genome: { networks }, fitness, components,
      completed: components.completion === 1, deathCause, deathX, deathY, ticks, jumpTicks, jumpNets,
    };
  }
  return { gen, levelChecksum, records };
}

// ---- training bundle: one file with the training state + every generation ----
const BUNDLE_MAGIC = [0x4e, 0x44, 0x54, 0x42]; // "NDTB"

/**
 * @param {Uint8Array} stateBytes  gzipped JSON training state
 * @param {Array<{gen:number, bytes:Uint8Array}>} gens gzipped generation blobs
 */
export function encodeBundle(stateBytes, gens) {
  const total = 4 + 4 + stateBytes.length + 4 + gens.reduce((s, g) => s + 8 + g.bytes.length, 0);
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  let o = 0;
  for (const b of BUNDLE_MAGIC) out[o++] = b;
  v.setUint32(o, stateBytes.length, true); o += 4; out.set(stateBytes, o); o += stateBytes.length;
  v.setUint32(o, gens.length, true); o += 4;
  for (const g of gens) {
    v.setUint32(o, g.gen, true); o += 4;
    v.setUint32(o, g.bytes.length, true); o += 4;
    out.set(g.bytes, o); o += g.bytes.length;
  }
  return out;
}

export function decodeBundle(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = 0;
  for (const b of BUNDLE_MAGIC) if (bytes[o++] !== b) throw new Error('Not a NeuroDash training bundle');
  const sl = v.getUint32(o, true); o += 4;
  const stateBytes = bytes.subarray(o, o + sl); o += sl;
  const n = v.getUint32(o, true); o += 4;
  const gens = [];
  for (let i = 0; i < n; i++) {
    const gen = v.getUint32(o, true); o += 4;
    const len = v.getUint32(o, true); o += 4;
    gens.push({ gen, bytes: bytes.subarray(o, o + len) }); o += len;
  }
  return { stateBytes, gens };
}
