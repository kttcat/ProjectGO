#!/usr/bin/env node
// Approved letters -> one Draft PR. Run by .github/workflows/bottles.yml
// after the owner labels an issue `bottle-ok`; by hand, use pull_bottles.mjs.
// pull_bottles.mjs decides what is approved and writes the files. This only
// carries the result: one bot branch, rebuilt from main every time, one PR.
// - The letter that was just labelled has to be in the snapshot, or no PR.
// - A PR already marked ready goes back to Draft before new text is pushed.
// - Player text never reaches the log, the PR title or the PR body. Read it
//   in the diff: that copy is what ships, whatever the issue says later.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO, parseBottles } from '../townplace/src/89-ship-bottle.js';

const BASE = 'main', BRANCH = 'bot/townplace-bottles';
// The letters, and the three files that carry the version number.
const FILES = ['townplace/bottles.json', 'townplace/index.html', 'townplace/src/00-util.js', 'townplace/sw.js'];
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const run = (cmd, ...args) => execFileSync(cmd, args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const say = (text) => { console.log(text); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n\n`); };
const stop = (text) => { say(text); process.exit(1); };
const letters = () => new Map(parseBottles(readFileSync(join(root, FILES[0]), 'utf8')).map((b) => [b.n, `${b.text}\n${b.from}`]));
const list = (ns) => (ns.length ? ns.map((n) => `#${n}`).join('、') : '無');

if (process.env.GITHUB_ACTIONS !== 'true') stop('這支只在 GitHub Action 裡跑。本機請用 node tools/pull_bottles.mjs');
const asked = Number(process.env.ISSUE);
if (!Number.isInteger(asked) || asked < 1) stop('沒有收到 issue 編號');

const before = letters(), report = run(process.execPath, 'tools/pull_bottles.mjs'), after = letters();
const refused = report.split('\n').filter((l) => l.startsWith('退 #')); // our own words, no player text
if (!after.has(asked)) stop(`#${asked} 沒有收進來，不開 PR。\n${refused.join('\n')}`);

const touched = run('git', 'diff', '--name-only', 'HEAD').split('\n').filter(Boolean);
if (!touched.length) { say(`#${asked} 已經在信件檔裡，內容相同，不開 PR。`); process.exit(0); }
const stray = touched.filter((f) => !FILES.includes(f));
if (stray.length) stop(`動到不該動的檔案，不開 PR：${stray.join('、')}`);

const added = [...after.keys()].filter((n) => !before.has(n)), removed = [...before.keys()].filter((n) => !after.has(n));
const reworded = [...after.keys()].filter((n) => before.has(n) && before.get(n) !== after.get(n));
const title = `chore(townplace): 漂流瓶信件更新，共 ${after.size} 封`;
const body = `由 \`bottles\` workflow 依 \`bottle-ok\` 標籤產生。沒有人合併，就不會進遊戲。

- 新增：${list(added)}
- 改過內容並重新審核：${list(reworded)}
- 移除（撤標籤，或審核後改過內文）：${list(removed)}
${refused.length ? `- 這次沒收：\n${refused.map((l) => `  - ${l}`).join('\n')}\n` : ''}
合併前：

1. 讀 \`${FILES[0]}\` 的 diff。進遊戲的是這份文字，issue 之後再改也不會帶進來。
2. 按「Approve workflows to run」讓 CI 跑。
3. 開了這支之後才撤的標籤，不會自動反映在這裡，請直接關掉這支。

其餘三個檔案只換版本號。這個分支每次都從 \`${BASE}\` 重建，請不要在上面加 commit。
`;

// --head matches by name only, so a fork can have a branch called the same.
const open = JSON.parse(run('gh', 'pr', 'list', '--repo', REPO, '--state', 'open', '--base', BASE, '--head', BRANCH, '--json', 'number,isDraft,isCrossRepository')).find((p) => !p.isCrossRepository);
if (open && !open.isDraft) run('gh', 'pr', 'ready', String(open.number), '--repo', REPO, '--undo');

run('git', 'switch', '--quiet', '--force-create', BRANCH);
run('git', 'add', '--', ...FILES);
run('git', '-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit', '--quiet', '-m', title);
run('git', 'push', '--quiet', '--force', 'origin', `HEAD:refs/heads/${BRANCH}`);

if (open) {
  run('gh', 'api', '--silent', '--method', 'PATCH', `repos/${REPO}/pulls/${open.number}`, '-f', `title=${title}`, '-f', `body=${body}`);
  say(`更新 Draft PR #${open.number}，共 ${after.size} 封。`);
} else {
  let url = '';
  try { url = run('gh', 'pr', 'create', '--repo', REPO, '--draft', '--base', BASE, '--head', BRANCH, '--title', title, '--body', body); } catch {
    stop(`分支已推上去，但 PR 開不成。多半是 Settings > Actions > General 的「Allow GitHub Actions to create and approve pull requests」沒開。\n開好後重跑這次 run，或手動開 Draft：https://github.com/${REPO}/compare/${BASE}...${BRANCH}?expand=1`);
  }
  say(`開了 Draft PR：${url}`);
}
