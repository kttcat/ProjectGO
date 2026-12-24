// City-pack manifest loader (ticket B migration, 2026-12-15).
// Fetches ./manifest.yaml (schema v0, docs/manifest-schema.md) and
// hands the declaration to config/quest/props before any init runs.
// Failure (network, parse, wrong schemaVersion) resolves to null:
// callers keep their built-in defaults and the game never white-
// screens on a bad manifest. No imports, unit-testable headless.
//
// The parser covers the YAML subset manifest.yaml uses (nested
// block maps/lists, inline {..}/[..], quoted/plain scalars, null,
// numbers, comments) — the same subset tools/validate_pack.py's
// fallback parser accepts. It is not a general YAML parser; the
// Python validator remains the format gate in CI.

let manifest = null;
let manifestError = null;

export function getManifest() { return manifest; }
export function getManifestError() { return manifestError; }

// ---------- YAML subset parser ----------
function stripComment(line) {
  let inS = false, inD = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === "'" && !inD) inS = !inS;
    else if (c === '"' && !inS) inD = !inD;
    else if (c === '#' && !inS && !inD && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
}

function splitTop(s) {
  const parts = [];
  let depth = 0, inS = false, inD = false, cur = '';
  for (const c of s) {
    if (c === "'" && !inD) inS = !inS;
    else if (c === '"' && !inS) inD = !inD;
    else if (!inS && !inD && (c === '[' || c === '{')) depth++;
    else if (!inS && !inD && (c === ']' || c === '}')) depth--;
    if (c === ',' && depth === 0 && !inS && !inD) { parts.push(cur); cur = ''; }
    else cur += c;
  }
  if (cur.trim() !== '') parts.push(cur);
  return parts;
}

function parseScalar(s) {
  s = s.trim();
  if (s === '' || s === 'null' || s === '~') return null;
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s.startsWith('[') && s.endsWith(']')) {
    const inner = s.slice(1, -1).trim();
    return inner === '' ? [] : splitTop(inner).map(parseScalar);
  }
  if (s.startsWith('{') && s.endsWith('}')) {
    const inner = s.slice(1, -1).trim();
    const obj = {};
    if (inner !== '') {
      for (const part of splitTop(inner)) {
        const i = part.indexOf(':');
        if (i < 0) throw new Error('bad inline map entry: ' + part);
        obj[part.slice(0, i).trim()] = parseScalar(part.slice(i + 1));
      }
    }
    return obj;
  }
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  const n = Number(s);
  return Number.isNaN(n) ? s : n;
}

// lines: [{indent, text}] with comments/blanks removed.
function parseBlock(lines, i, indent) {
  if (i >= lines.length || lines[i].indent < indent) return [null, i];
  if (lines[i].text.startsWith('- ') || lines[i].text === '-') {
    const arr = [];
    while (i < lines.length && lines[i].indent === indent &&
           (lines[i].text.startsWith('- ') || lines[i].text === '-')) {
      const rest = lines[i].text === '-' ? '' : lines[i].text.slice(2);
      if (rest === '') {
        const ci = i + 1 < lines.length ? lines[i + 1].indent : indent + 1;
        const [v, ni] = parseBlock(lines, i + 1, Math.max(ci, indent + 1));
        arr.push(v); i = ni;
      } else if (/^[^:{[]+:\s/.test(rest) || /^[^:{[]+:$/.test(rest)) {
        // inline first key of a map item: rewrite as a virtual line
        // at indent+2 and parse the map from there.
        lines[i] = { indent: indent + 2, text: rest };
        const [v, ni] = parseBlock(lines, i, indent + 2);
        arr.push(v); i = ni;
      } else {
        arr.push(parseScalar(rest)); i++;
      }
    }
    return [arr, i];
  }
  const obj = {};
  while (i < lines.length && lines[i].indent === indent &&
         !lines[i].text.startsWith('- ')) {
    const m = lines[i].text.match(/^([^:]+):(?:\s+(.*))?$/);
    if (!m) throw new Error('bad line: ' + lines[i].text);
    const key = m[1].trim();
    if (m[2] !== undefined && m[2] !== '') {
      obj[key] = parseScalar(m[2]); i++;
    } else {
      const ci = i + 1 < lines.length ? lines[i + 1].indent : indent + 1;
      const [v, ni] = ci > indent ? parseBlock(lines, i + 1, ci) : [null, i + 1];
      obj[key] = v; i = ni;
    }
  }
  return [obj, i];
}

export function parseManifestYaml(text) {
  const lines = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = stripComment(raw).replace(/\s+$/, '');
    if (line.trim() === '') continue;
    const indent = line.length - line.replace(/^ +/, '').length;
    lines.push({ indent, text: line.trim() });
  }
  if (lines.length === 0) throw new Error('empty manifest');
  const [value, next] = parseBlock(lines, 0, lines[0].indent);
  if (next !== lines.length) throw new Error('unparsed trailing lines');
  return value;
}

// ---------- loader ----------
export async function loadManifest(url = './manifest.yaml', timeoutMs = 2000) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let parsed;
    try {
      // Timer covers fetch AND body: clearing it after headers let a
      // stalled res.text() hang boot forever (P0, 2026-12-24).
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      parsed = parseManifestYaml(await res.text());
    } finally {
      clearTimeout(timer);
    }
    if (!parsed || parsed.schemaVersion !== 0) {
      throw new Error('unsupported schemaVersion: ' + (parsed && parsed.schemaVersion));
    }
    manifest = parsed;
    manifestError = null;
  } catch (e) {
    manifest = null;
    manifestError = e;
    console.warn('manifest load failed, using built-in defaults', e);
  }
  return manifest;
}

// Ticket C: quest chain lives in quest.yaml with its own
// schemaVersion, fetched in parallel with the manifest. Any
// failure resolves null; quest.js keeps its built-in chain.
export async function loadQuest(url = './quest.yaml', timeoutMs = 2000) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let parsed;
    try {
      // Timer covers fetch AND body: clearing it after headers let a
      // stalled res.text() hang boot forever (P0, 2026-12-24).
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      parsed = parseManifestYaml(await res.text());
    } finally {
      clearTimeout(timer);
    }
    if (!parsed || parsed.schemaVersion !== 1 ||
        !Array.isArray(parsed.quests) || !parsed.quests.length) {
      throw new Error('unsupported quest schemaVersion: ' +
        (parsed && parsed.schemaVersion));
    }
    return parsed;
  } catch (e) {
    console.warn('quest load failed, using built-in chain', e);
    return null;
  }
}
