import fs from 'fs';
import { Diagram } from './lib.mjs';
const [, , src, name] = process.argv;
const scene = JSON.parse(fs.readFileSync(src, 'utf8'));
const d = new Diagram(name);
d.els = scene.elements.filter((e) => !e.isDeleted);
d.write('out');
