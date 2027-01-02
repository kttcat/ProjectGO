#!/usr/bin/env node
// Snapshot approved letters into townplace/bottles.json.
// Review happens on GitHub: a player opens an issue with the bottle form,
// the repo owner reads it and adds the label `bottle-ok`. This script
// copies those letters, and only those, into the file the game reads.
// It refuses a letter when somebody other than the owner set the label,
// or when the text was edited after the label: authors can always edit
// their own issue, so a label alone says nothing about today's text.
// Taking the label off and running this again takes the letter out.
// It changes files only. .github/workflows/bottles.yml runs it and opens a
// Draft PR (tools/open_bottles_pr.mjs). Merging stays with you.
// Usage: node tools/pull_bottles.mjs        (needs a signed-in gh)
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO, fault, parseBottles } from '../townplace/src/89-ship-bottle.js';

export const LABEL = 'bottle-ok', FORM_LABEL = 'bottle';
const [OWNER, NAME] = REPO.split('/');

// Issue forms come back as "### label" followed by the answer.
export function readForm(body) {
  const part = (title) => { const m = String(body ?? '').replace(/\r/g, '').match(new RegExp(`^### ${title}\\s*\\n([\\s\\S]*?)(?=\\n### |$(?![\\s\\S]))`, 'm')); const t = m ? m[1].trim() : ''; return t === '_No response_' ? '' : t; };
  return { text: part('留言'), from: part('署名') };
}
// One issue in, { bottle } or { no: reason } out.
export function review(issue) {
  const on = (name) => (issue.labels?.nodes ?? []).some((l) => l.name === name), marks = (issue.timelineItems?.nodes ?? []).filter((e) => e.label?.name === LABEL);
  const mark = marks.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).at(-1);
  if (!on(LABEL) || !mark) return { no: `沒有 ${LABEL} 標籤` };
  if (!on(FORM_LABEL)) return { no: `沒有 ${FORM_LABEL} 標籤，不是從表單來的` };
  if (mark.actor?.login !== OWNER) return { no: `標籤不是 ${OWNER} 貼的` };
  if (issue.lastEditedAt && !(Date.parse(issue.lastEditedAt) < Date.parse(mark.createdAt))) return { no: '審核後改過內文，請重讀再重貼標籤' };
  const b = readForm(issue.body), bad = fault(b); if (bad) return { no: bad };
  return { bottle: parseBottles({ v: 1, bottles: [{ n: issue.number, ...b }] })[0] };
}
export const snapshot = (bottles) => JSON.stringify({ v: 1, bottles: [...bottles].sort((a, b) => a.n - b.n) }, null, 2) + '\n';

const QUERY = `query($o:String!,$r:String!,$l:[String!],$c:String){repository(owner:$o,name:$r){issues(labels:$l,first:50,after:$c,states:[OPEN,CLOSED]){pageInfo{hasNextPage endCursor}nodes{number body lastEditedAt labels(first:50){nodes{name}}timelineItems(itemTypes:[LABELED_EVENT],last:50){nodes{... on LabeledEvent{createdAt actor{login}label{name}}}}}}}}`;
function fetchAll() {
  const all = []; let cursor = null;
  do {
    const args = ['api', 'graphql', '-f', `query=${QUERY}`, '-f', `o=${OWNER}`, '-f', `r=${NAME}`, '-f', `l[]=${LABEL}`]; if (cursor) args.push('-f', `c=${cursor}`);
    const { nodes, pageInfo } = JSON.parse(execFileSync('gh', args, { encoding: 'utf8' })).data.repository.issues;
    all.push(...nodes); cursor = pageInfo.hasNextPage ? pageInfo.endCursor : null;
  } while (cursor);
  return all;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..'), file = join(root, 'townplace/bottles.json'), keep = [];
  for (const issue of fetchAll()) { const r = review(issue); if (r.bottle) keep.push(r.bottle); console.log(r.bottle ? `收 #${issue.number} ${r.bottle.text}${r.bottle.from ? `（${r.bottle.from}）` : ''}` : `退 #${issue.number} ${r.no}`); }
  const next = snapshot(keep); if (next === readFileSync(file, 'utf8')) { console.log(`沒有變動，共 ${keep.length} 封`); process.exit(0); }
  writeFileSync(file, next); const d = new Date().toISOString();
  execFileSync(process.execPath, [join(root, 'tools/bump_version.mjs'), 'townplace', `${d.slice(0, 10)}-townplace-bottles-${d.slice(11, 19).replace(/:/g, '')}`, root], { stdio: 'inherit' });
  console.log(`寫入 ${keep.length} 封。看過 diff 再提交。`);
}
