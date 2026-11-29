/**
 * Storage backends. Both expose the same async interface:
 *
 *   listRuns() -> [{runId, name, updated, generation}]
 *   saveState(runId, meta, stateBytes) / loadState(runId) -> {meta, stateBytes}
 *   putGeneration(runId, gen, bytes)   (append-only: one blob per generation)
 *   getGeneration(runId, gen) -> bytes | null
 *   listGenerations(runId) -> [gen...]
 *   deleteRun(runId)
 *
 * IndexedDBStore persists in the browser (survives restarts); FsStore writes
 * one file per generation under runs/<runId>/ for the Node trainer.
 */

export class MemoryStore {
  constructor() { this.runs = new Map(); this.gens = new Map(); }
  async listRuns() { return [...this.runs.values()].map((r) => r.meta); }
  async saveState(runId, meta, stateBytes) { this.runs.set(runId, { meta: { ...meta, runId }, stateBytes }); }
  async loadState(runId) { return this.runs.get(runId) || null; }
  async putGeneration(runId, gen, bytes) { this.gens.set(`${runId}/${gen}`, bytes); }
  async getGeneration(runId, gen) { return this.gens.get(`${runId}/${gen}`) || null; }
  async listGenerations(runId) {
    return [...this.gens.keys()].filter((k) => k.startsWith(runId + '/')).map((k) => +k.split('/')[1]).sort((a, b) => a - b);
  }
  async deleteRun(runId) {
    this.runs.delete(runId);
    for (const k of [...this.gens.keys()]) if (k.startsWith(runId + '/')) this.gens.delete(k);
  }
}

export class IndexedDBStore {
  constructor(dbName = 'neurodash') { this.dbName = dbName; this._db = null; }

  db() {
    if (this._db) return this._db;
    this._db = new Promise((resolve, reject) => {
      const req = indexedDB.open(this.dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('runs', { keyPath: 'runId' });
        db.createObjectStore('generations');   // key: [runId, gen]
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this._db;
  }

  async tx(store, mode, fn) {
    const db = await this.db();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const s = t.objectStore(store);
      let out;
      Promise.resolve(fn(s)).then((r) => { out = r; });
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }

  req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

  async listRuns() {
    const all = await this.tx('runs', 'readonly', (s) => this.req(s.getAll()));
    return all.map((r) => r.meta).sort((a, b) => b.updated - a.updated);
  }
  async saveState(runId, meta, stateBytes) {
    await this.tx('runs', 'readwrite', (s) => { s.put({ runId, meta: { ...meta, runId }, stateBytes }); });
  }
  async loadState(runId) { return (await this.tx('runs', 'readonly', (s) => this.req(s.get(runId)))) || null; }
  async putGeneration(runId, gen, bytes) {
    await this.tx('generations', 'readwrite', (s) => { s.put(bytes, [runId, gen]); });
  }
  async getGeneration(runId, gen) {
    return (await this.tx('generations', 'readonly', (s) => this.req(s.get([runId, gen])))) || null;
  }
  async listGenerations(runId) {
    const range = IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER]);
    const keys = await this.tx('generations', 'readonly', (s) => this.req(s.getAllKeys(range)));
    return keys.map((k) => k[1]).sort((a, b) => a - b);
  }
  async deleteRun(runId) {
    await this.tx('runs', 'readwrite', (s) => { s.delete(runId); });
    const range = IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER]);
    await this.tx('generations', 'readwrite', (s) => { s.delete(range); });
  }
}

/** Node filesystem store: runs/<runId>/state.json.gz + archive/gen_000123.ndga.gz */
export class FsStore {
  constructor(root) { this.root = root; }
  async _m() {
    if (!this.fs) { this.fs = await import('node:fs'); this.path = await import('node:path'); }
    return { fs: this.fs, path: this.path };
  }
  async dir(runId, ...p) { const { path } = await this._m(); return path.join(this.root, runId, ...p); }
  async listRuns() {
    const { fs, path } = await this._m();
    if (!fs.existsSync(this.root)) return [];
    const out = [];
    for (const d of fs.readdirSync(this.root)) {
      const f = path.join(this.root, d, 'meta.json');
      if (fs.existsSync(f)) out.push(JSON.parse(fs.readFileSync(f, 'utf8')));
    }
    return out;
  }
  async saveState(runId, meta, stateBytes) {
    const { fs } = await this._m();
    const d = await this.dir(runId);
    fs.mkdirSync(d, { recursive: true });
    // Write-then-rename so an interrupted save never corrupts the checkpoint.
    const f = await this.dir(runId, 'state.json.gz');
    fs.writeFileSync(f + '.tmp', stateBytes);
    fs.renameSync(f + '.tmp', f);
    fs.writeFileSync(await this.dir(runId, 'meta.json'), JSON.stringify({ ...meta, runId }, null, 2));
  }
  async loadState(runId) {
    const { fs } = await this._m();
    const f = await this.dir(runId, 'state.json.gz');
    if (!fs.existsSync(f)) return null;
    return { meta: JSON.parse(fs.readFileSync(await this.dir(runId, 'meta.json'), 'utf8')), stateBytes: new Uint8Array(fs.readFileSync(f)) };
  }
  genFile(gen) { return `gen_${String(gen).padStart(6, '0')}.ndga.gz`; }
  async putGeneration(runId, gen, bytes) {
    const { fs } = await this._m();
    const d = await this.dir(runId, 'archive');
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(await this.dir(runId, 'archive', this.genFile(gen)), bytes);
  }
  async getGeneration(runId, gen) {
    const { fs } = await this._m();
    const f = await this.dir(runId, 'archive', this.genFile(gen));
    return fs.existsSync(f) ? new Uint8Array(fs.readFileSync(f)) : null;
  }
  async listGenerations(runId) {
    const { fs } = await this._m();
    const d = await this.dir(runId, 'archive');
    if (!fs.existsSync(d)) return [];
    return fs.readdirSync(d).filter((f) => /^gen_\d+\.ndga\.gz$/.test(f)).map((f) => parseInt(f.slice(4), 10)).sort((a, b) => a - b);
  }
  async deleteRun(runId) {
    const { fs } = await this._m();
    fs.rmSync(await this.dir(runId), { recursive: true, force: true });
  }
}
