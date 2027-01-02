#!/usr/bin/env node
// A letter's whole trip, without GitHub: issue -> `bottle` -> `bottle-ok`
// -> bottles.yml -> Draft PR -> merge -> the file the game reads.
// Real: the workflow's own condition and command, both scripts, git with a
// bare remote. Stand-in: `gh`, which answers from a JSON file and logs calls.
// Not covered here: GitHub starting the run, its token, its PR permission.
// Run: node tools/test_bottles_pr.mjs
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { REPO, parseBottles } from '../townplace/src/89-ship-bottle.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), OWNER = REPO.split('/')[0], BOT = 'bot/townplace-bottles';
for (const k of Object.keys(process.env)) if (/^GIT_(AUTHOR|COMMITTER)_/.test(k)) delete process.env[k]; // would outrank the bot's name
let failures = 0;
const check = (name, ok, got = '') => { if (ok) console.log(`ok ${name}`); else { console.error(`FAIL ${name} ${got}`); failures++; } };

// ---- the workflow file ----
const yml = readFileSync(join(root, '.github/workflows/bottles.yml'), 'utf8'), pick = (re) => (yml.match(re) || [])[1]?.trim();
const perms = (yml.match(/^ {4}permissions:\n((?: {6}.*\n)+)/m) || [, ''])[1].split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean).sort();
check('no permission outside the job', /^permissions: \{\}$/m.test(yml) && (yml.match(/permissions:/g) || []).length === 2);
check('the job has these three and no more', perms.join() === 'contents: write,issues: read,pull-requests: write', perms.join());
check('only a label starts it', /^"on":\n {2}issues:\n {4}types: \[labeled\]\n\n/m.test(yml));
check('actions are pinned to a commit', [...yml.matchAll(/uses: (\S+)/g)].every((m) => /^actions\/[a-z-]+@[0-9a-f]{40}$/.test(m[1])));
const command = pick(/^ +run: (.+)$/m), condition = pick(/^ {4}if: (.+)$/m);
check('no event text inside the command', command && !command.includes('${{'), command);
const starts = new Function('github', `return ${condition}`); // the same operators in both languages

// ---- a GitHub made of files ----
const box = mkdtempSync(join(tmpdir(), 'bottles-')), hub = join(box, 'hub.git'), state = join(box, 'state.json'), bin = join(box, 'bin');
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const load = () => JSON.parse(readFileSync(state, 'utf8')), save = (s) => writeFileSync(state, JSON.stringify(s));
mkdirSync(bin);
writeFileSync(join(bin, 'gh'), `#!/usr/bin/env node
const fs = require('fs'), { execFileSync } = require('child_process'), a = process.argv.slice(2), f = process.env.HUB_STATE, s = JSON.parse(fs.readFileSync(f, 'utf8'));
const opt = (k) => a[a.indexOf(k) + 1], tip = () => { try { return execFileSync('git', ['-C', process.env.HUB_GIT, 'rev-parse', '--verify', '-q', 'refs/heads/${BOT}'], { encoding: 'utf8' }).trim(); } catch { return ''; } };
const done = (out = '') => { fs.writeFileSync(f, JSON.stringify(s)); process.stdout.write(out); process.exit(0); };
s.calls.push({ a, tip: tip() });
if (a[0] === 'api' && a[1] === 'graphql') { const l = a.find((x) => x.startsWith('l[]=')).slice(4); done(JSON.stringify({ data: { repository: { issues: { pageInfo: { hasNextPage: false }, nodes: s.issues.filter((i) => i.labels.nodes.some((x) => x.name === l)) } } } })); }
if (a[0] === 'pr' && a[1] === 'list') done(JSON.stringify(s.prs.filter((p) => p.open && p.head === opt('--head') && p.base === opt('--base'))));
if (a[0] === 'pr' && a[1] === 'ready' && a.includes('--undo')) { s.prs.find((p) => p.number === +a[2]).isDraft = true; done(); }
if (a[0] === 'pr' && a[1] === 'create') { if (s.deny) { fs.writeFileSync(f, JSON.stringify(s)); console.error('GitHub Actions is not permitted to create or approve pull requests'); process.exit(1); } const number = 900 + s.prs.length; s.prs.push({ number, open: true, isDraft: a.includes('--draft'), isCrossRepository: false, head: opt('--head'), base: opt('--base'), title: opt('--title'), body: opt('--body') }); done('https://github.com/${REPO}/pull/' + number); }
if (a[0] === 'api' && a.includes('PATCH')) { const p = s.prs.find((x) => a.some((y) => y.endsWith('/pulls/' + x.number))); for (const k of ['title', 'body']) p[k] = a.find((x) => x.startsWith(k + '=')).slice(k.length + 1); done(); }
console.error('unexpected gh ' + a.join(' ')); process.exit(9);
`); chmodSync(join(bin, 'gh'), 0o755);

{ // main, with an empty letter file
  const seed = join(box, 'seed'); git(box, 'init', '-q', '--bare', '-b', 'main', hub); git(box, 'init', '-q', '-b', 'main', seed);
  for (const p of ['townplace/src', 'townplace/index.html', 'townplace/sw.js', 'tools/pull_bottles.mjs', 'tools/open_bottles_pr.mjs', 'tools/bump_version.mjs', 'tools/check_version_bump.mjs']) cpSync(join(root, p), join(seed, p), { recursive: true });
  writeFileSync(join(seed, 'townplace/bottles.json'), '{\n  "v": 1,\n  "bottles": []\n}\n');
  git(seed, 'add', '-A'); git(seed, 'commit', '-qm', 'base'); git(seed, 'remote', 'add', 'origin', hub); git(seed, 'push', '-q', 'origin', 'main');
}
save({ issues: [], prs: [], calls: [], deny: false });

let clock = Date.parse('2027-01-03T10:00:00Z'); const now = () => new Date(clock += 60e3).toISOString();
const form = (text, from = '_No response_') => `### 留言\n\n${text}\n\n### 署名\n\n${from}\n\n### 確認\n\n- [x] 這是我自己寫的，同意放進遊戲裡公開顯示。`;
const edit = (fn) => { const s = load(), r = fn(s); save(s); return r; };
const submit = (number, text, from, labels = ['bottle']) => edit((s) => s.issues.push({ number, body: form(text, from), lastEditedAt: null, labels: { nodes: labels.map((name) => ({ name })) }, timelineItems: { nodes: [] } }));
const rewrite = (number, text) => edit((s) => { const i = s.issues.find((x) => x.number === number); i.body = form(text); i.lastEditedAt = now(); });
const unlabel = (number, name) => edit((s) => { const i = s.issues.find((x) => x.number === number); i.labels.nodes = i.labels.nodes.filter((l) => l.name !== name); });
// What GitHub does on "labeled": ask the condition, then run on a fresh clone of main.
function label(number, name, who = OWNER) {
  edit((s) => { const i = s.issues.find((x) => x.number === number); if (!i.labels.nodes.some((l) => l.name === name)) i.labels.nodes.push({ name }); i.timelineItems.nodes.push({ createdAt: now(), actor: { login: who }, label: { name } }); s.calls = []; });
  if (!starts({ repository_owner: OWNER, event: { label: { name }, sender: { login: who } } })) return { ran: false, code: null, out: '' };
  const work = join(box, 'work'), summary = join(box, 'summary.md'); rmSync(work, { recursive: true, force: true }); rmSync(summary, { force: true });
  git(box, 'clone', '-q', '--depth', '1', '--branch', 'main', `file://${hub}`, work);
  const [cmd, ...args] = command.split(' ');
  const r = spawnSync(cmd, args, { cwd: work, encoding: 'utf8', env: { ...process.env, PATH: bin + delimiter + process.env.PATH, HUB_STATE: state, HUB_GIT: hub, GITHUB_ACTIONS: 'true', GITHUB_STEP_SUMMARY: summary, ISSUE: String(number), GH_TOKEN: 'x' } });
  return { ran: true, code: r.status, out: r.stdout + r.stderr, summary: existsSync(summary) ? readFileSync(summary, 'utf8') : '' };
}
const tip = (ref) => { try { return git(hub, 'rev-parse', '--verify', '-q', `refs/heads/${ref}`); } catch { return ''; } };
const shipped = (ref) => parseBottles(git(hub, 'show', `${ref}:townplace/bottles.json`)), nums = (ref) => shipped(ref).map((b) => b.n).join();
const mine = () => load().prs.filter((p) => !p.isCrossRepository), main0 = tip('main');

// ---- not approved: nothing happens ----
submit(11, '海很大，你不是一個人。', '剛下班的人');
check('a new letter starts nothing', !label(11, 'bottle').ran);
check('another label starts nothing', !label(11, 'question').ran);
check('bottle-ok by somebody else starts nothing', !label(11, 'bottle-ok', 'visitor').ran);
check('so no PR and no branch', mine().length === 0 && !tip(BOT)); unlabel(11, 'bottle-ok');
submit(12, '看 https://a.b'); { const r = label(12, 'bottle-ok'); check('a link is refused, loudly', r.ran && r.code === 1 && r.summary.includes('有網址或電郵') && !mine().length && !tip(BOT), r.out); } unlabel(12, 'bottle-ok');
submit(13, '沒走表單', undefined, []); { const r = label(13, 'bottle-ok'); check('without the form label, no PR', r.code === 1 && !mine().length && !tip(BOT), r.out); } unlabel(13, 'bottle-ok');

// ---- approved: one Draft PR, main untouched ----
edit((s) => s.prs.push({ number: 700, open: true, isDraft: false, isCrossRepository: true, head: BOT, base: 'main', title: 'fork', body: 'fork' }));
{ const r = label(11, 'bottle-ok'), [pr] = mine();
  check('approved opens one Draft PR', r.code === 0 && mine().length === 1 && pr.isDraft && pr.base === 'main' && pr.head === BOT, r.out);
  check("a fork's branch of the same name is left alone", load().prs[0].title === 'fork');
  check('the letter is on the bot branch', shipped(BOT)[0]?.text === '海很大，你不是一個人。' && shipped(BOT)[0].from === '剛下班的人');
  check('main has not moved', tip('main') === main0 && nums('main') === '');
  check('the PR names the issue, not the words', pr.body.includes('新增：#11') && ![pr.title, pr.body, r.out, r.summary].some((t) => t.includes('你不是一個人')));
  const files = git(hub, 'diff', '--name-only', 'main', BOT).split('\n'); check('four files, no game loop', files.join() === 'townplace/bottles.json,townplace/index.html,townplace/src/00-util.js,townplace/sw.js', files.join());
  const code = git(hub, 'diff', '-U0', 'main', BOT, '--', 'townplace/src').split('\n').filter((l) => /^[+-](?![+-])/.test(l)); check('in the source, only the version line', code.length === 2 && code.every((l) => l.includes('BUILD_VERSION')), code.join('|'));
  const msg = git(hub, 'log', '-1', '--format=%an%n%B', BOT); check('bot commit, no co-author', msg.startsWith('github-actions[bot]') && !/co-authored-by/i.test(msg), msg);
  const w = join(box, 'work'); git(w, 'fetch', '-q', '--unshallow'); check('passes the version guard', spawnSync(process.execPath, ['tools/check_version_bump.mjs', 'origin/main'], { cwd: w }).status === 0); }

// ---- edits after approval ----
rewrite(11, '換掉的字'); check('an edit does not change the PR', shipped(BOT)[0].text === '海很大，你不是一個人。');
edit((s) => { mine(); s.prs.find((p) => !p.isCrossRepository).isDraft = false; });
submit(14, '今天也辛苦了。'); { const was = tip(BOT), r = label(14, 'bottle-ok'), s = load(), undo = s.calls.find((c) => c.a.includes('--undo'));
  check('the next run drops the edited letter', r.code === 0 && nums(BOT) === '14', r.out);
  check('same PR, back to Draft before the push', mine().length === 1 && mine()[0].isDraft && undo?.tip === was && tip(BOT) !== was);
  check('the PR says who was refused', mine()[0].body.includes('退 #11 審核後改過內文') && mine()[0].body.includes('新增：#14')); }
{ const r = label(11, 'bottle-ok'); check('read and labelled again, it is in', r.code === 0 && shipped(BOT).find((b) => b.n === 11)?.text === '換掉的字' && nums(BOT) === '11,14', r.out); }

// ---- merged: now, and only now, the game has it ----
check('still not in the game', nums('main') === '');
{ const m = join(box, 'owner'); git(box, 'clone', '-q', hub, m); git(m, 'merge', '-q', '--no-ff', '-m', 'merge', `origin/${BOT}`); git(m, 'push', '-q', 'origin', 'main'); git(m, 'push', '-q', 'origin', '--delete', BOT); edit((s) => { s.prs.find((p) => !p.isCrossRepository).open = false; }); }
check('merged, the game reads both', nums('main') === '11,14');
{ const r = label(14, 'bottle-ok'); check('labelled again with nothing new, no PR', r.code === 0 && mine().length === 1 && !tip(BOT), r.out); }

// ---- the repo setting is off ----
edit((s) => { s.deny = true; }); submit(15, '風會停的。');
{ const r = label(15, 'bottle-ok'); check('PR not permitted: red, with a way out', r.code === 1 && r.summary.includes('Allow GitHub Actions to create and approve pull requests') && r.summary.includes(`/compare/main...${BOT}`) && mine().length === 1 && nums(BOT) === '11,14,15' && nums('main') === '11,14', r.out); }
edit((s) => { s.deny = false; }); { const r = label(15, 'bottle-ok'); check('setting on, run again, PR opens', r.code === 0 && mine().length === 2 && mine()[1].isDraft, r.out); }

{ const r = spawnSync(process.execPath, [join(root, 'tools/open_bottles_pr.mjs')], { encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: '', GITHUB_STEP_SUMMARY: '' } }); check('refuses to run by hand', r.status === 1); }
rmSync(box, { recursive: true, force: true });
console.log(failures ? `bottles PR: ${failures} failed` : 'bottles PR: whole trip OK'); process.exit(failures ? 1 : 0);
