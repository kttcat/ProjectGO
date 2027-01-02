// Many of the same thing, kept as columns instead of objects: one Float32Array
// to a field, always packed. The picture copies the columns straight into
// instance buffers. This is also the door an ECS would come in by: the rules
// only use add, drop and the columns, so bitECS or a worker can take the place
// of this file when there are thousands of them. There are forty.
export class Store {
  constructor(cap, fields) { this.cap = cap; this.fields = fields; this.n = 0; for (const f of fields) this[f] = new Float32Array(cap); }
  add(o) { if (this.n === this.cap) return -1; const i = this.n++; for (const f of this.fields) this[f][i] = o[f] ?? 0; return i; }
  // The last one takes the empty place: walk backwards while dropping.
  drop(i) { const l = --this.n; if (i !== l) for (const f of this.fields) this[f][i] = this[f][l]; }
  clear() { this.n = 0; }
}
