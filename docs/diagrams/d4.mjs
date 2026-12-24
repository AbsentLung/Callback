import { Diagram } from './lib.mjs';
const d = new Diagram('4-applying');
d.text(30, 0, 'POST /applications {jobId, mode: "A" | "B" | "C"}', { size: 16 });
d.box('you', 30, 70, 150, 80, 'You', { shape: 'ellipse' });
d.box('cap', 270, 65, 190, 90, 'Cap Check');
d.text(270, 165, '3 per company / 90d', { size: 15 });
d.link('you', 'cap');
d.box('read', 550, 65, 190, 90, 'Read Form');
d.text(550, 165, '- ATS data first\n- DOM fallback', { size: 15 });
d.link('cap', 'read');

d.box('engine', 840, 20, 300, 470, '', { dashed: true });
d.text(990, 32, 'answers module (Core)', { size: 18, align: 'center' });
d.box('facts', 880, 80, 220, 64, 'User Questions', { size: 17 });
d.box('past', 880, 180, 220, 64, 'Past Answers', { size: 17 });
d.box('draft', 880, 280, 220, 64, 'Story + LLM Draft', { size: 17 });
d.box('slop', 880, 380, 220, 64, 'Anti-slop Check', { size: 17 });
d.link('facts', 'past', { gap: 6 }); d.link('past', 'draft', { gap: 6 }); d.link('draft', 'slop', { gap: 6 });
d.arrow([[1110, 412], [1135, 412], [1135, 312], [1110, 312]], { sharp: true });
d.text(1160, 350, 'regenerate', { size: 14 });
d.arrow([[750, 110], [870, 110]]);
d.text(1160, 95, 'first match wins,\nconfidence label', { size: 14 });

d.box('mode', 900, 560, 180, 90, 'mode?', { shape: 'ellipse' });
d.arrow([[990, 500], [990, 550]]);
d.box('c', 560, 720, 220, 90, 'A: You Review');
d.text(560, 820, 'edits -> future drafts', { size: 15 });
d.box('b', 880, 720, 220, 90, 'B: Fill + Next');
d.text(880, 820, 'visible browser', { size: 15 });
d.box('a', 1200, 720, 220, 90, 'C: Autopilot');
d.text(1200, 820, 'known only | confident', { size: 15 });
d.link('mode', 'c'); d.link('mode', 'b'); d.link('mode', 'a');

d.box('hand', 1510, 720, 200, 90, 'Finish by Hand');
d.text(1510, 820, '- low confidence\n- CAPTCHA, login', { size: 15 });
d.link('a', 'hand', { dashed: true });

d.box('submit', 880, 920, 220, 90, 'Submit');
d.text(880, 1020, 'stops here in dry run', { size: 15 });
d.arrow([[670, 860], [670, 965], [870, 965]], { sharp: true });
d.arrow([[990, 870], [990, 910]]);
d.arrow([[1310, 860], [1310, 965], [1110, 965]], { sharp: true });

d.box('save', 1240, 1060, 190, 110, 'Postgres', { shape: 'ellipse' });
d.arrow([[990, 1050], [990, 1115], [1230, 1115]], { sharp: true });
d.text(1440, 1100, 'snapshot, answers,\nscreenshots', { size: 15 });
d.write('out');
