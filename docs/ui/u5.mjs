import { Diagram } from './lib.mjs';
const d = new Diagram('9-ui-profile');
const W = 1400, H = 1300, X = 40, Y = 40;
const GREY = '#868e96', BLUE = '#1971c2', ACC = '#e7f5ff', CHIP = '#f1f3f5';

d.box('win', X, Y, W, H);
d.box('hdr', X, Y, W, 70, '', { fill: '#f8f9fa' });
d.text(X + 24, Y + 22, 'Job Finder', { size: 24 });
d.text(X + 200, Y + 24, 'Matches', { size: 18, color: GREY });
d.text(X + 310, Y + 24, 'Applications', { size: 18, color: GREY });
d.text(X + 460, Y + 24, 'Search profiles', { size: 18, color: GREY });
d.text(X + 630, Y + 24, 'Profile', { size: 18 });
d.box('gear', X + W - 70, Y + 16, 44, 40, '⚙', { size: 18 });

// section nav
const NX = X + 20, NY = Y + 100;
['Basics', 'Resume', 'Questions', 'Skills', 'Experience', 'Education'].forEach((s, i) => {
  d.box('nav' + i, NX, NY + i * 52, 200, 42, s, { size: 16, fill: i === 0 ? ACC : 'transparent' });
});

const FX = NX + 240, FW = W - (FX - X) - 30;
let y = NY;
const h2 = (t) => { d.text(FX, y, t, { size: 20 }); y += 38; };
const field = (lbl, val, x, w, grey) => { d.text(x, y, lbl, { size: 13, color: GREY }); d.box('f' + x + y, x, y + 20, w, 38, '', {}); d.text(x + 12, y + 29, val, { size: 15, color: grey ? GREY : '#1e1e1e' }); };

h2('Basics');
field('Full name', 'Joey Bennett', FX, 300); field('Email', 'you@example.com', FX + 320, 300); field('Phone', '(555) 555-0100', FX + 640, 220); y += 76;
field('Home location', 'Williamsburg · Brooklyn', FX, 300); field('Postal code', '11206', FX + 320, 140); field('LinkedIn', 'linkedin.com/in/…', FX + 480, 220); field('GitHub', 'github.com/AbsentLung', FX + 720, 240); y += 96;

h2('Resume');
d.box('res', FX, y, 560, 56, '', {});
d.text(FX + 16, y + 16, '📄 Joey_Bennett_2026.pdf · uploaded Dec 20', { size: 15 });
d.text(FX + 440, y + 17, 'Replace', { size: 15, color: BLUE });
d.box('parse', FX + 590, y + 6, 360, 44, 'First upload prefills the sections below', { size: 13, fill: '#fff9db', dashed: true });
y += 96;

h2('Questions');
const qs = [['Authorized to work in the US', 'Yes'], ['Needs sponsorship', 'No'], ['Desired salary', '$200,000'], ['Start date', 'Jan 11, 2027'], ['Notice period (days)', '0'], ['Willing to relocate', 'No'], ['Can commute', 'Yes']];
qs.forEach(([q, a], i) => { const cx = FX + (i % 4) * 255; field(q, a, cx, 235); if (i % 4 === 3) y += 76; });
y += 76;
d.text(FX, y, 'Optional: gender, race, veteran, disability  ▸', { size: 14, color: BLUE }); y += 50;

h2('Skills');
let cx = FX;
[['TypeScript', 8], ['Node.js', 8], ['PostgreSQL', 7], ['React', 5], ['AWS', 5], ['Redis', 4]].forEach(([s, yr], i) => { const t = `${s} · ${yr}y  ×`; const w = t.length * 8.4 + 30; d.box('sk' + i, cx, y, w, 36, t, { size: 14, fill: CHIP }); cx += w + 10; });
d.box('skadd', cx, y, 150, 36, '🔍 add skill', { size: 13, dashed: true }); y += 76;

h2('Experience');
[['Textline · Senior Software Engineer', '2019 – 2025'], ['Wayfair · Software Engineer', '2016 – 2019']].forEach(([t, dt], i) => {
  d.box('ex' + i, FX, y, 700, 52, '', {}); d.text(FX + 16, y + 15, t, { size: 15 }); d.text(FX + 520, y + 16, dt + '   Edit', { size: 14, color: GREY }); y += 62;
});
d.text(FX, y + 4, '+ Add experience', { size: 14, color: BLUE }); y += 50;

h2('Education');
d.box('ed0', FX, y, 700, 52, '', {}); d.text(FX + 16, y + 15, 'University of New Hampshire · B.S. Computer Engineering', { size: 15 }); d.text(FX + 610, y + 16, 'Edit', { size: 14, color: GREY });

d.box('save', X + W - 300, Y + H - 90, 200, 46, 'Save', { size: 16, fill: '#d3f9d8' });
d.text(X, Y + H + 16, 'First launch: same sections with Next buttons, then "Create your first search profile".', { size: 14, color: GREY });
d.write('out');
