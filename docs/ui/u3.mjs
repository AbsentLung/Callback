import { Diagram } from './lib.mjs';
const d = new Diagram('7-ui-applications');
const W = 1400, H = 820, X = 40, Y = 40;
const GREY = '#868e96', BLUE = '#1971c2', ACC = '#e7f5ff';

d.box('win', X, Y, W, H);
d.box('hdr', X, Y, W, 70, '', { fill: '#f8f9fa' });
d.text(X + 24, Y + 22, 'Job Finder', { size: 24 });
d.text(X + 200, Y + 24, 'Matches', { size: 18, color: GREY });
d.text(X + 310, Y + 24, 'Applications', { size: 18 });
d.box('needs', X + W - 260, Y + 16, 170, 40, 'Needs you (2)', { size: 16, fill: '#fff3bf' });
d.box('gear', X + W - 70, Y + 16, 44, 40, '⚙', { size: 18 });

const ty = Y + 90;
d.text(X + 24, ty, 'Needs you (2)', { size: 18, color: GREY });
d.text(X + 180, ty, 'Applied (47)', { size: 18 });
d.arrow([[X + 180, ty + 30], [X + 290, ty + 30]], { sharp: true, none: true });
d.box('search', X + 340, ty - 6, 220, 36, '🔍 Search company or title', { size: 13 });

// applied list
const LX = X + 20, LW = 560, RH = 86;
const rows = [
  ['Ramp · Senior Backend Engineer', 'Manhattan · $190–240K', 'Dec 22 · A', ACC],
  ['Hex · Staff Engineer', 'Remote (US) · $210–260K', 'Dec 21 · B', 'transparent'],
  ['Plaid · Senior Software Engineer', 'Manhattan · $200–250K', 'Dec 20 · C', 'transparent'],
  ['Ramp · Staff Backend Engineer', 'Manhattan · $230–280K', 'Dec 18 · A', 'transparent'],
];
rows.forEach(([t, s, m, fill], i) => {
  const ry = ty + 50 + i * (RH + 12);
  d.box('r' + i, LX, ry, LW, RH, '', { fill });
  d.text(LX + 18, ry + 14, t, { size: 17 });
  d.text(LX + 18, ry + 46, s, { size: 14, color: GREY });
  d.text(LX + LW - 120, ry + 16, m, { size: 14, color: GREY });
});
const ny = ty + 50 + 4 * (RH + 12) + 20;
d.text(LX, ny, 'Needs you tab (other view):', { size: 14, color: GREY });
d.box('n0', LX, ny + 28, LW, 64, '', { fill: '#fff9db', dashed: true });
d.text(LX + 18, ny + 40, 'Acme · SWE III  ·  New questions (2)', { size: 15 });
d.box('nres', LX + LW - 200, ny + 42, 90, 34, 'Resume', { size: 14, fill: '#d3f9d8' });
d.box('ndis', LX + LW - 100, ny + 42, 84, 34, 'Dismiss', { size: 14 });

// detail
const DX = LX + LW + 24, DW = W - (DX - X) - 20, DY = ty + 50, DH = H - (DY - Y) - 20;
d.box('detail', DX, DY, DW, DH);
d.text(DX + 24, DY + 20, 'Ramp · Senior Backend Engineer', { size: 22 });
d.text(DX + DW - 190, DY + 24, 'Open posting ↗', { size: 16, color: BLUE });
d.text(DX + 24, DY + 56, 'Applied Dec 22, 9:14 AM · Mode A · Manhattan · Hybrid · $190–240K', { size: 14, color: GREY });
d.box('cap', DX + 24, DY + 88, DW - 48, 40, 'Ramp: 2 of 3 applications in the last 90 days', { size: 14, fill: '#fff3bf' });
d.text(DX + 24, DY + 150, 'Sent with', { size: 17 });
d.text(DX + 24, DY + 180, '📄 Joey_Bennett_2026.pdf  (download)      Cover letter: none', { size: 14, color: BLUE });
d.text(DX + 24, DY + 226, 'Answers sent (5)', { size: 17 });
d.text(DX + 24, DY + 256, '1. Authorized to work in the US?  Yes\n2. Desired salary  $200,000\n3. Why Ramp?  I like that Ramp\'s product saves...\n4. A system you designed end to end  At Textline I led...\n5. On-call one week per month?  Yes', { size: 14 });
d.text(DX + 24, DY + 400, 'Job as applied', { size: 17 });
d.text(DX + 24, DY + 430, '— — — — — — — — — — — — — — — — — —\n— — — — — — — — — — — — — —\n— — — — — — — — — — — — — — — —', { size: 14, color: GREY });

d.text(X, Y + H + 16, 'Applied rows: newest first. Needs you rows: Resume reopens the job in its mode at the stuck spot.', { size: 14, color: GREY });
d.write('out');
