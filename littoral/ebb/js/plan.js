// The street plan, fetched once however many legs stand on it.
let data = null;
const get = async () => { const r = await fetch(new URL('../data/city.json', import.meta.url)); if (!r.ok) throw new Error(`city.json ${r.status}`); return r.json(); };
export default () => (data ??= get().catch((e) => { data = null; throw e; }));
