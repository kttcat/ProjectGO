// 71-help: 操作說明冊. The keyboard hotkeys in 50-input were
// undiscoverable in-game (no list anywhere a player can reach);
// this catalog mirrors 50-input exactly and is shown from the
// drawer (更多 > 系統) and the H key. Pure data + formatters for
// test.js; keep in sync when 50-input changes a binding.
export const HOTKEY_GROUPS = [
  {
    title: '⏯ 節奏',
    keys: [
      ['Space', '暫停／繼續'],
      ['1 / 2 / 3', '速度 1×／1.5×／3×'],
      ['H', '操作說明'],
    ],
  },
  {
    title: '📣 下令',
    keys: [
      ['F', '採糧'],
      ['W', '採木'],
      ['B', '建造'],
      ['N', '無指令'],
    ],
  },
  {
    title: '🏗 建造（主島）',
    keys: [
      ['4', '市集'],
      ['5', '水井'],
      ['6', '倉庫'],
      ['7', '擴張'],
      ['8', '農田'],
      ['9', '住宅'],
      ['E', '木工坊'],
      ['Q', '鐵工坊'],
      ['T', '水工坊'],
      ['Y', '營火'],
      ['U', '土木工程／道路升級'],
      ['G', '神社'],
      ['R', '樹木／灌木顯示重置'],
    ],
  },
  {
    title: '⛩ 神道島',
    keys: [['G', '淨化儀式']],
  },
];

// One-line summary for the feedback line (hold window is short, so
// the essentials first; the full catalog is helpText).
export function helpLine(isIsland) {
  const base = '⌨️ Space 暫停・1/2/3 速度・F 採糧・W 採木・B 建造・N 無指令';
  return isIsland
    ? base + '・G 淨化儀式'
    : base + '・4 市集 5 水井 6 倉庫 7 擴張 8 農田 9 住宅・E 木工坊 Q 鐵工 T 水工 Y 營火 U 土木/路 G 神社・R 樹木/灌木重置';
}

// Full catalog text, one group per line.
export function helpText() {
  return HOTKEY_GROUPS
    .map((g) => g.title + '：' + g.keys.map(([k, label]) => k + ' ' + label).join('・'))
    .join('\n');
}

export function helpEnabled(search) {
  return !new URLSearchParams(search || '').has('nohelp');
}
