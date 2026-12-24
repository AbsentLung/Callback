import { Diagram } from './lib.mjs';
const d = new Diagram('10-ui-answer-bank');
const W = 1400, H = 760, X = 40, Y = 40;
const GREY = '#868e96', BLUE = '#1971c2', ACC = '#e7f5ff';
d.box('win', X, Y, W, H);
d.box('hdr', X, Y, W, 70, '', { fill: '#f8f9fa' });
d.text(X + 24, Y + 22, 'Job Finder', { size: 24 });
[['Matches', 200], ['Applications', 310], ['Search profiles', 460], ['Profile', 630], ['Answers', 730]].forEach(([t, dx], i) => d.text(X + dx, Y + 24, t, { size: 18, color: i === 4 ? '#1e1e1e' : GREY }));
d.box('gear', X + W - 70, Y + 16, 44, 40, '⚙', { size: 18 });
const ty = Y + 96;
d.box('search', X + 24, ty, 380, 40, '🔍 Search questions or answers', { size: 14 });
d.text(X + 430, ty + 10, 'Sort: Newest ▾', { size: 15, color: GREY });
d.box('new', X + W - 220, ty, 190, 40, '+ New answer', { size: 15, fill: '#d3f9d8' });
const rows = [
  ['Are you authorized to work in the US?', 'Yes', 'added Dec 3'],
  ['Desired salary', '$200,000', 'added Dec 3'],
  ['Why are you leaving your current role?', "I'm between roles and looking for a growing team where...", 'added Dec 10'],
  ['Tell us about a project you led.', 'At Textline I led the Instagram DM integration...', 'added Dec 12'],
  ['Are you comfortable with on-call?', 'Yes', 'added Dec 20'],
];
let ry = ty + 64;
rows.forEach(([q, a, u], i) => {
  const open = i === 3, rh = open ? 210 : 64;
  d.box('r' + i, X + 24, ry, W - 48, rh, '', { fill: open ? ACC : 'transparent' });
  d.text(X + 44, ry + 12, q, { size: 16 });
  d.text(X + W - 150, ry + 14, u, { size: 13, color: GREY });
  if (!open) d.text(X + 44, ry + 38, a, { size: 14, color: GREY });
  else {
    d.box('ed', X + 44, ry + 44, W - 88, 100, '', { fill: '#ffffff' });
    d.text(X + 60, ry + 56, 'At Textline I led the Instagram DM integration: queues and transactional flush jobs,\nRedis round-robin for rate limits, and join tables separating Instagram from SMS...', { size: 14 });
    d.box('del', X + W - 330, ry + 156, 110, 38, 'Delete', { size: 14 });
    d.box('sv', X + W - 200, ry + 156, 130, 38, 'Save', { size: 14, fill: '#d3f9d8' });
  }
  ry += rh + 10;
});
d.text(X, Y + H + 16, 'Click a row to edit it inline. Answers saved from applications land here automatically.', { size: 14, color: GREY });
d.write('out');
