import { Diagram } from './lib.mjs';
const d = new Diagram('5-ui-matches-feed');
const W = 1400, H = 860, X = 40, Y = 40;
const GREY = '#868e96', ACC = '#e7f5ff', DIM = '#f1f3f5';

// window
d.box('win', X, Y, W, H);
// header
d.box('hdr', X, Y, W, 70, '', { fill: '#f8f9fa' });
d.text(X + 24, Y + 22, 'Job Finder', { size: 24 });
d.box('prof', X + 200, Y + 16, 200, 40, 'Senior SWE  ▾', { size: 16 });
d.box('refresh', X + 420, Y + 16, 120, 40, '↻ Refresh', { size: 16 });
d.box('needs', X + W - 260, Y + 16, 170, 40, 'Needs you (2)', { size: 16, fill: '#fff3bf' });
d.box('gear', X + W - 70, Y + 16, 44, 40, '⚙', { size: 18 });

// tabs
const ty = Y + 90;
d.text(X + 24, ty, 'New (8)', { size: 18 });
d.arrow([[X + 24, ty + 30], [X + 100, ty + 30]], { sharp: true, none: true });
d.text(X + 130, ty, 'Saved (3)', { size: 18, color: GREY });
d.text(X + 250, ty, 'Skipped', { size: 18, color: GREY });
d.text(X + 355, ty, 'Applied', { size: 18, color: GREY });

// list
const LX = X + 20, LW = 520, CH = 150;
const cards = [
  ['Ramp · Senior Backend Engineer', 'Manhattan · Hybrid · $190–240K', '92', '"Node + Postgres payments team; queues like your Textline work"', ACC],
  ['Hex · Staff Engineer', 'Remote (US) · $210–260K', '88', '"TypeScript backend on a data product, small team"', 'transparent'],
  ['Acme · Software Engineer III', 'New York City (unclear) · $180–210K', '74', '"Good stack match; office location not listed"', DIM],
];
cards.forEach(([t, loc, sc, note, fill], i) => {
  const cy = ty + 50 + i * (CH + 16);
  d.box('c' + i, LX, cy, LW, CH, '', { fill });
  d.text(LX + 18, cy + 14, t, { size: 18 });
  d.text(LX + 18, cy + 44, loc, { size: 15, color: GREY });
  d.box('s' + i, LX + LW - 70, cy + 14, 52, 32, sc, { size: 16, shape: 'ellipse' });
  d.text(LX + 18, cy + 72, note, { size: 14 });
  if (i === 2) d.text(LX + LW - 110, cy + 54, 'possible', { size: 13, color: GREY });
  d.text(LX + 18, cy + 110, '👍  👎', { size: 16 });
  d.box('sk' + i, LX + LW - 210, cy + 102, 90, 34, 'Skip', { size: 15 });
  d.box('ap' + i, LX + LW - 110, cy + 102, 92, 34, 'Apply', { size: 15, fill: '#d3f9d8' });
});

// detail pane
const DX = LX + LW + 24, DW = W - (DX - X) - 20, DY = ty + 50, DH = H - (DY - Y) - 20;
d.box('detail', DX, DY, DW, DH);
d.text(DX + 24, DY + 20, 'Ramp · Senior Backend Engineer', { size: 22 });
d.text(DX + 24, DY + 56, 'Manhattan · Hybrid (3 days) · $190–240K · posted 2d ago', { size: 15, color: GREY });
d.text(DX + DW - 190, DY + 24, 'Open posting ↗', { size: 16, color: '#1971c2' });
d.box('fit', DX + 24, DY + 92, DW - 48, 90, '', { fill: ACC });
d.text(DX + 40, DY + 104, 'Why it fits  ·  92', { size: 16 });
d.text(DX + 40, DY + 132, 'Node + Postgres payments team. Asks for queues and\nrate limiting, which matches your Textline Instagram work.', { size: 14 });
d.text(DX + 24, DY + 206, 'About the role', { size: 17 });
d.text(DX + 24, DY + 236, '— — — — — — — — — — — — — — — — — — —\n— — — — — — — — — — — — — — — —\n— — — — — — — — — — — — — — — — — — —\n— — — — — — — — — — — —', { size: 14, color: GREY });
d.text(DX + 24, DY + 360, 'Requirements', { size: 17 });
d.text(DX + 24, DY + 390, '— — — — — — — — — — — — — — —\n— — — — — — — — — — — — — — — — —\n— — — — — — — — — — — —', { size: 14, color: GREY });
const by = DY + DH - 70;
d.text(DX + 24, by + 12, '👍  👎', { size: 18 });
d.box('dsave', DX + DW - 430, by, 110, 44, 'Save', { size: 16 });
d.box('dskip', DX + DW - 305, by, 110, 44, 'Skip', { size: 16 });
d.box('dapply', DX + DW - 180, by, 156, 44, 'Apply  ▾', { size: 16, fill: '#d3f9d8' });
d.box('menu', DX + DW - 330, by - 150, 306, 136, '', { fill: '#ffffff', dashed: true });
d.text(DX + DW - 314, by - 140, 'A · Review every answer  (default)\nB · Fill screen by screen\nC · Autopilot', { size: 14 });
d.text(DX + DW - 314, by - 54, 'opens when you click Apply ▾', { size: 12, color: GREY });

// footnote
d.text(X, Y + H + 16, 'Keys: J/K move · S skip · A apply · ↑/↓ vote.  Mobile: list only; tapping a card opens the detail full screen.', { size: 14, color: GREY });

d.write('out');
