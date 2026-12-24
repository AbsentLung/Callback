import { Diagram } from './lib.mjs';
const d = new Diagram('8-ui-search-profiles');
const W = 1400, H = 1210, X = 40, Y = 40;
const GREY = '#868e96', BLUE = '#1971c2', ACC = '#e7f5ff', CHIP = '#f1f3f5';

d.box('win', X, Y, W, H);
d.box('hdr', X, Y, W, 70, '', { fill: '#f8f9fa' });
d.text(X + 24, Y + 22, 'Job Finder', { size: 24 });
d.text(X + 200, Y + 24, 'Matches', { size: 18, color: GREY });
d.text(X + 310, Y + 24, 'Applications', { size: 18, color: GREY });
d.text(X + 460, Y + 24, 'Search profiles', { size: 18 });
d.box('gear', X + W - 70, Y + 16, 44, 40, '⚙', { size: 18 });

// left list
const LX = X + 20, LY = Y + 100, LW = 300;
d.box('p0', LX, LY, LW, 70, '', { fill: ACC });
d.text(LX + 16, LY + 12, 'Senior SWE', { size: 18 });
d.text(LX + 16, LY + 40, '$180K+ · Manhattan, Williamsburg, Remote', { size: 12, color: GREY });
d.box('p1', LX, LY + 84, LW, 70, '', {});
d.text(LX + 16, LY + 96, 'Solutions Engineer', { size: 18 });
d.text(LX + 16, LY + 124, '$150K+ · NYC, Remote US', { size: 12, color: GREY });
d.box('pnew', LX, LY + 168, LW, 50, '+ New profile', { size: 16, dashed: true });

// form
const FX = LX + LW + 30, FW = W - (FX - X) - 20;
let fy = LY;
const label = (t) => { d.text(FX, fy, t, { size: 17 }); fy += 30; };
const chips = (arr, fill = CHIP) => { let cx = FX; arr.forEach((c, i) => { const w = c.length * 8.4 + 44; d.box('ch' + fy + i, cx, fy, w, 36, c + '  ×', { size: 14, fill }); cx += w + 12; }); return cx; };

label('Name');
d.box('name', FX, fy, 420, 40, '', {}); d.text(FX + 14, fy + 10, 'Senior SWE', { size: 15 }); fy += 64;

label('Job titles');
const tx = chips(['Senior Software Engineer', 'Staff Backend Engineer', 'Senior Full-Stack Engineer']);
d.text(tx + 4, fy + 8, '+ add', { size: 15, color: BLUE }); fy += 64;

label('Locations');
const lx = chips(['Manhattan · NYC', 'Williamsburg · Brooklyn', 'Remote · United States']);
d.box('locsearch', lx + 4, fy, 220, 36, '🔍 Search places', { size: 13 }); fy += 64;

label('Work setup');
d.text(FX, fy, '☑ Remote      ☑ Hybrid      ☑ Onsite', { size: 16 }); fy += 50;

label('Job type');
d.text(FX, fy, '☑ Full-time      ☐ Part-time      ☐ Contract      ☐ Internship', { size: 16 }); fy += 50;

label('Salary (annual)');
d.box('floor', FX, fy, 200, 40, '', {}); d.text(FX + 14, fy + 10, 'Floor  $180,000', { size: 15 });
d.box('ceil', FX + 220, fy, 240, 40, '', {}); d.text(FX + 234, fy + 10, 'Ceiling  (optional)', { size: 15, color: GREY }); fy += 70;

// dealbreakers
d.box('deal', FX, fy, FW, 460, '', { fill: '#fff9db' });
d.text(FX + 18, fy + 14, 'Dealbreakers  ▾', { size: 17 });
d.box('dtext', FX + 18, fy + 48, FW - 200, 70, '', { fill: '#ffffff' });
d.text(FX + 32, fy + 60, 'no crypto or gambling, nothing over 1,000 people,\nskip Meta, and nothing that mentions PHP', { size: 14 });
d.box('interp', FX + FW - 165, fy + 60, 145, 44, 'Interpret', { size: 16, fill: '#d3f9d8' });
let gy = fy + 140;
const groups = [['Markets', ['Crypto', 'Gambling'], '▾ pick'], ['Company sizes', ['Enterprise (1,001+)'], '▾ pick'], ['Companies', ['Meta'], '🔍 search'], ['Skills', ['PHP'], '🔍 search'], ['Keywords', [], '+ type'], ['Sources', [], '▾ pick']];
groups.forEach(([g, cs, add]) => {
  d.text(FX + 18, gy + 8, g, { size: 14, color: GREY });
  let cx = FX + 160; cs.forEach((c, i) => { const w = c.length * 8.4 + 44; d.box('g' + gy + i, cx, gy, w, 34, c + '  ×', { size: 14, fill: '#ffffff' }); cx += w + 10; });
  d.box('add' + gy, cx, gy, 110, 34, add, { size: 13, dashed: true });
  gy += 44;
});
d.text(FX + 18, gy + 4, 'Add chips yourself from each dropdown, or type above and click Interpret to have them filled in. Remove any chip before saving.', { size: 12, color: GREY });

// actions
const ay = Y + H - 70;
d.box('save', FX + FW - 210, ay, 190, 46, 'Save', { size: 16, fill: '#d3f9d8' });
d.text(X, Y + H + 16, 'All sources are on unless excluded. Interpret is optional; every dealbreaker can be picked by hand.', { size: 14, color: GREY });
d.write('out');
