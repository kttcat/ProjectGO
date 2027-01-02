// What is said, in two lines that do not agree: the first is what somebody
// remembers, the second is what was written down. Same habit as the crossing.
export const SAID = {
  start: ['潮水把以前走過這條街的人，又帶回來了。', 'No pedestrians at this hour.'],
  how: ['把影子掃開，他們身上的燈，會回到騎樓下。', 'Please keep the roadway clear.'],
  keeper: ['收舖的人。鐵閘拉下來以前，離遠一點。', 'Business hours have ended.'],
  rainer: ['撐傘的人。他的傘下一直在下雨。', 'Forecast: dry.'],
  bus: ['末班小巴。整車都是人，沒有人下車。', 'This service has been discontinued.'],
  door: ['門開了，還是有人要趕路。', 'Please mind the step.'],
  touch: ['你越累，海就越高。往街的高處退。', 'Sea level: normal.'],
  piece: ['撿回一點記得的事，水就退一點。', 'Lost property may be claimed here.'],
  breath: [['街上靜了一下。', 'All quiet.'], ['他們忘了自己在等什麼。', 'No complaints received.'], ['遠處有一輛車，沒有熄火。', 'No vehicles are expected.']],
  clear: ['街空了。他們站過的地方，燈都亮了。', 'No irregularities.'],
  sea: ['街沒有了。海把你送回堤上。', 'This area is closed to the public.'],
};
export const WAVE = ['第一陣', '第二陣', '第三陣', '末班車'];
export const END = {
  clear: { title: '街空了', lines: ['他們都走到了。有人追上那班車，有人把舖子收好。', '海退到街尾，剩下的路都是乾的。'] },
  sea: { title: '海先把街收走了', lines: ['你太累，站的地方就不夠了。', '水把你送回堤上。他們還在下面走，明天也會在。'] },
};
// run: ../js/rules.js, Fight.
export function sheet(f) { const t = f.tally, h = t.high; return { ...END[f.over], how: f.over, rows: [['放走的影子', `${t.gone} 個`], ['最長一次連打', `${t.best} 下`], ['被碰到', `${t.touched} 次`], ['撿回的燈', `${t.pieces} 盞`], ['海最高漲到', `${h < 0 ? '海平面下' : '海平面上'} ${Math.abs(h).toFixed(1)} 公尺`], ['最後的 SAN', String(Math.round(f.san))]] }; }
