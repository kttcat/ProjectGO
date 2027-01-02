// The form at the last counter. Three lines, filled in by how you drove.
export function stampForm(g, w, h, rows, stamped) {
  const font = (px, k = 500) => `${k} ${px}px "Noto Sans HK", "Noto Sans TC", sans-serif`;
  g.save(); g.scale(w / 480, h / 300); g.clearRect(0, 0, 480, 300);
  g.fillStyle = '#e9e2d0'; g.fillRect(0, 0, 480, 300);
  g.fillStyle = '#24313a'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = font(24, 700); g.fillText('北行表', 28, 40);
  g.textAlign = 'right'; g.font = '600 15px "JetBrains Mono", monospace'; g.fillText(stamped ? '04:00:00' : '03:59:59', 452, 41);
  g.strokeStyle = 'rgba(36,49,58,.45)'; g.lineWidth = 1.5;
  rows.forEach(([name, text], i) => {
    const y = 96 + i * 56; g.beginPath(); g.moveTo(28, y + 26); g.lineTo(452, y + 26); g.stroke();
    g.textAlign = 'left'; g.font = font(17, 700); g.fillText(name, 28, y); g.font = font(17); g.fillText(text, 118, y);
  });
  g.font = font(12); g.fillStyle = 'rgba(36,49,58,.75)'; g.fillText('地名傳說，各有不同說法。', 28, 276);
  if (stamped) { // a ring and two characters, nobody's seal
    g.translate(404, 236); g.rotate(-0.21); g.strokeStyle = g.fillStyle = 'rgba(178,34,28,.86)'; g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 43, 0, 7); g.stroke(); g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, 36, 0, 7); g.stroke();
    g.textAlign = 'center'; g.font = font(27, 700); g.fillText('下馬', 0, 1);
  }
  g.restore();
}
