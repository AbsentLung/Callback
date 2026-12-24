import { Diagram } from './lib.mjs';
const d = new Diagram('6-ui-apply-review');
const W = 1100, X = 40, Y = 40;
const GREY = '#868e96', BLUE = '#1971c2';
const H = 1180;

d.box('win', X, Y, W, H);
// header
d.box('hdr', X, Y, W, 70, '', { fill: '#f8f9fa' });
d.text(X + 24, Y + 22, '← Back to matches', { size: 18, color: BLUE });
d.text(X + 300, Y + 22, 'Apply · Ramp · Senior Backend Engineer', { size: 20 });
d.text(X + W - 190, Y + 24, 'Open posting ↗', { size: 16, color: BLUE });

// progress
const py = Y + 100;
const steps = ['Opening form', 'Reading questions', 'Drafting', 'Waiting for you', 'Submitting'];
steps.forEach((s, i) => {
  const sx = X + 40 + i * 205;
  d.box('p' + i, sx, py, 26, 26, i < 3 ? '✓' : '', { shape: 'ellipse', size: 14, fill: i < 3 ? '#d3f9d8' : i === 3 ? '#fff3bf' : 'transparent' });
  d.text(sx + 34, py + 2, s, { size: 15, color: i <= 3 ? '#1e1e1e' : GREY });
  if (i < 4) d.arrow([[sx + 34 + s.length * 8.5 + 6, py + 13], [sx + 200, py + 13]], { sharp: true, none: true });
});

// files row
const fy = py + 60;
d.box('resume', X + 40, fy, 480, 56, '', {});
d.text(X + 60, fy + 16, '📄 Resume: Joey_Bennett_2026.pdf', { size: 16 });
d.text(X + 420, fy + 17, 'Change', { size: 15, color: BLUE });
d.box('cover', X + 560, fy, 500, 56, '', { dashed: true });
d.text(X + 580, fy + 16, 'Cover Letter (Not Required)', { size: 16, color: GREY });
d.text(X + 900, fy + 17, '+ Upload', { size: 15, color: BLUE });

// questions
const q = [
  ['Are you authorized to work in the US?', 'Yes', 'Saved answer  ⇄', '#d3f9d8', 50],
  ['Desired salary', '$200,000', 'Saved answer  ⇄', '#d3f9d8', 50],
  ['Why do you want to work at Ramp?', "I like that Ramp's product saves finance teams real time, and\nthe backend work (payments, queues, rate limits) is close to\nwhat I built at Textline.", 'Drafted · will save  ⇄', '#e7f5ff', 100],
  ['Tell us about a system you designed end to end.', 'At Textline I led the Instagram DM integration: queues and\ntransactional flush jobs, Redis round-robin for rate limits...', 'Drafted · not saved  ⇄', '#f1f3f5', 80],
  ['Are you comfortable with on-call one week per month?', '', 'Needs you · will save  ⇄', '#fff3bf', 50],
];
let qy = fy + 90;
d.text(X + 40, qy, 'Questions (5)', { size: 18 }); qy += 40;
q.forEach(([qq, a, tag, fill, ah], i) => {
  d.text(X + 40, qy, (i + 1) + '. ' + qq, { size: 16 });
  d.box('tag' + i, X + W - 270, qy - 4, 230, 30, tag, { size: 13, fill });
  d.box('a' + i, X + 40, qy + 32, W - 80, ah, '', {});
  if (a) d.text(X + 56, qy + 44, a, { size: 15 });
  else d.text(X + 56, qy + 44, 'Type your answer…', { size: 15, color: GREY });
  qy += ah + 56;
});

// actions
const ay = Y + H - 80;
d.box('cancel', X + 40, ay, 120, 48, 'Cancel', { size: 16 });
d.box('later', X + W - 470, ay, 190, 48, 'Save for later', { size: 16 });
d.box('submit', X + W - 260, ay, 220, 48, 'Approve & submit', { size: 16, fill: '#d3f9d8' });
d.text(X + W - 470, ay - 30, 'Submit unlocks once every "needs you" question has an answer.', { size: 13, color: GREY });

d.text(X, Y + H + 16, 'Mode A. Click a tag to toggle saving that answer to your answer bank. Save for later puts it in Needs you.', { size: 14, color: GREY });
d.write('out');
