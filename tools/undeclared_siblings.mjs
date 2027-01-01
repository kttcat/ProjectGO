// Names a module uses but neither declares nor imports, limited to names
// some sibling module exports: the shape of a dropped import. No parser,
// no packages (CI installs none), so it is a text scan that leans towards
// silence: a name that could be a parameter or a destructured local counts
// as declared. test_check_wiring.mjs measures how many real imports it
// would catch if they were dropped.
const LOCAL = (n) => [
  `\\b(?:const|let|var|function\\*?|class)\\s+${n}\\b`,                       // const n
  `\\b(?:const|let|var)\\s[^;]*?,\\s*${n}\\s*(?:=(?!=)|,|;|\\n)`,             // let a, n
  `\\b(?:const|let|var)\\s*[{[](?:[^;=]*?[{[,:])?\\s*(?:\\.\\.\\.)?${n}\\s*[,}=\\]]`, // const { n }
  `\\bfunction\\b[^(]*\\([^)]*\\b${n}\\b[^)]*\\)\\s*\\{`,                     // function f(n)
  `\\([^()]*(?<![.\\w$])${n}\\b(?!\\.)[^()]*\\)\\s*=>`, `\\b${n}\\s*=>`,                     // (n) =>, n =>
  `\\bcatch\\s*\\(\\s*${n}\\b`,
  `^\\s*(?:static\\s+|async\\s+)?(?!if\\b|for\\b|while\\b|switch\\b)\\w+\\s*\\([^()]*\\b${n}\\b[^()]*\\)\\s*\\{`, // method(n) {
];

// Comments, quoted text, regex literals and template text (shader source)
// out; the code inside `${...}` stays.
export function bareCode(src) {
  let out = '', i = 0, last = '';
  const stack = []; // brace depth at which each open `${` closes
  let depth = 0;
  const template = () => { // from just after ` or } to the next ${ or `
    for (; i < src.length; i++) {
      if (src[i] === '\\') { i++; continue; }
      if (src[i] === '`') { i++; out += "''"; last = "'"; return; }
      if (src[i] === '$' && src[i + 1] === '{') { i += 2; stack.push(depth++); out += '('; last = '('; return; }
    }
  };
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { i = src.indexOf('*/', i + 2) + 2 || src.length; out += ' '; continue; }
    if (c === "'" || c === '"' || (c === '/' && /[=(,:;!&|?{}[\n>]/.test(last || '\n'))) {
      let set = false;
      for (i++; i < src.length && (src[i] !== c || set) && src[i] !== '\n'; i++) {
        if (src[i] === '\\') i++; else if (c === '/' && src[i] === '[') set = true; else if (src[i] === ']') set = false;
      }
      i++; out += "''"; last = "'"; continue;
    }
    if (c === '`') { i++; template(); continue; }
    if (c === '{') depth++;
    if (c === '}' && --depth === stack[stack.length - 1]) { stack.pop(); i++; out += ')'; template(); continue; }
    out += c; if (!/\s/.test(c)) last = c; i++;
  }
  return out;
}
export function exportsOf(src) {
  const code = bareCode(src), out = new Set();
  for (const m of code.matchAll(/^export\s+(?:async\s+)?(?:const|let|var|function\*?|class)\s+([\w$]+)((?:[^;\n]*,\s*[\w$]+\s*=)*)/gm)) out.add(m[1]);
  for (const m of code.matchAll(/^export\s*\{([^}]*)\}/gm)) for (const n of m[1].split(',')) if (n.trim()) out.add(n.trim().split(/\s+as\s+/).pop());
  out.delete('default'); return out;
}
export function undeclaredSiblings(src, siblingNames) {
  const all = bareCode(src), imported = new Set();
  const code = all.replace(/^import\s*([^;]*?)\bfrom\b[^;\n]*;?/gm, (m, names) => {
    for (const n of names.replace(/[{}]/g, ',').split(',')) if (n.trim()) imported.add(n.trim().split(/\s+as\s+/).pop().trim());
    return '';
  });
  const out = [];
  for (const n of siblingNames) {
    if (imported.has(n) || !code.includes(n)) continue;
    const e = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // a read or call: not `.n`, not the key in `n:`, unless it is `? n :`
    if (!new RegExp(`(?<![.\\w$]|\\.\\s)${e}(?![\\w$]|\\s*:)|(?:\\?|\\.\\.\\.)\\s*${e}\\b`).test(code)) continue;
    if (LOCAL(e).some((r) => new RegExp(r, 'm').test(code))) continue;
    out.push(n);
  }
  return out;
}
