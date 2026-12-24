// Tiny DSL that emits the same drawing as an .excalidraw file and a hand-drawn SVG (via roughjs).
import rough from 'roughjs';
import fs from 'node:fs';
import path from 'node:path';

const FONT_FAMILY = 8; // Excalidraw "Comic Shanns" (code font)
const LINE_H = 1.25;
const CHAR_W = 0.6; // monospace advance as a fraction of font size
const INK = '#1e1e1e';

let seedCounter = 1000;
const nextSeed = () => (seedCounter += 7919) % 2147483647;
const rid = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);

export function textSize(str, size) {
  const lines = str.split('\n');
  return { w: Math.max(...lines.map((l) => l.length)) * size * CHAR_W, h: lines.length * size * LINE_H };
}

export class Diagram {
  constructor(name) {
    this.name = name;
    this.els = [];
    this.shapes = {};
  }

  base(type, x, y, w, h, extra = {}) {
    return {
      id: rid(), type, x, y, width: w, height: h, angle: 0,
      strokeColor: INK, backgroundColor: 'transparent', fillStyle: 'solid',
      strokeWidth: 2, strokeStyle: 'solid', roughness: 1, opacity: 100,
      groupIds: [], frameId: null, roundness: null, seed: nextSeed(),
      version: 1, versionNonce: nextSeed(), isDeleted: false, boundElements: [],
      updated: 1734567890000, link: null, locked: false, ...extra,
    };
  }

  /** Rounded box or circle with a centered label. */
  box(key, x, y, w, h, label = '', opts = {}) {
    const shape = opts.shape ?? 'rect';
    const el = this.base(shape === 'ellipse' ? 'ellipse' : 'rectangle', x, y, w, h, {
      roundness: shape === 'ellipse' ? { type: 2 } : { type: 3 },
      strokeStyle: opts.dashed ? 'dashed' : 'solid',
      backgroundColor: opts.fill ?? 'transparent',
    });
    this.els.push(el);
    this.shapes[key] = el;
    if (label) {
      const size = opts.size ?? 18;
      const t = textSize(label, size);
      const te = this.base('text', x + (w - t.w) / 2, y + (h - t.h) / 2, t.w, t.h, {
        text: label, originalText: label, fontSize: size, fontFamily: FONT_FAMILY,
        textAlign: 'center', verticalAlign: 'middle', containerId: el.id,
        lineHeight: LINE_H, autoResize: true, baseline: size,
      });
      el.boundElements.push({ type: 'text', id: te.id });
      this.els.push(te);
    }
    return el;
  }

  text(x, y, str, opts = {}) {
    const size = opts.size ?? 16;
    const t = textSize(str, size);
    const align = opts.align ?? 'left';
    const left = align === 'center' ? x - t.w / 2 : x;
    const te = this.base('text', left, y, t.w, t.h, {
      text: str, originalText: str, fontSize: size, fontFamily: FONT_FAMILY,
      textAlign: align, verticalAlign: 'top', containerId: null, lineHeight: LINE_H,
      autoResize: true, baseline: size, strokeColor: opts.color ?? INK,
    });
    this.els.push(te);
    return te;
  }

  /** Arrow through absolute points. opts.both = arrowheads on both ends. */
  arrow(pts, opts = {}) {
    const [x0, y0] = pts[0];
    const rel = pts.map(([x, y]) => [x - x0, y - y0]);
    const xs = rel.map((p) => p[0]), ys = rel.map((p) => p[1]);
    const el = this.base('arrow', x0, y0, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), {
      points: rel, roundness: pts.length > 2 && !opts.sharp ? { type: 2 } : null,
      startArrowhead: opts.both ? 'arrow' : null, endArrowhead: opts.none ? null : 'arrow',
      startBinding: null, endBinding: null, lastCommittedPoint: null, elbowed: false,
      strokeStyle: opts.dashed ? 'dashed' : 'solid',
    });
    this.els.push(el);
    return el;
  }

  /** Arrow between the edges of two shapes, aiming center to center. */
  link(a, b, opts = {}) {
    const A = this.shapes[a], B = this.shapes[b];
    const ca = [A.x + A.width / 2, A.y + A.height / 2], cb = [B.x + B.width / 2, B.y + B.height / 2];
    const gap = opts.gap ?? 10;
    const p1 = edgePoint(A, cb, gap), p2 = edgePoint(B, ca, gap);
    if (opts.dx1) p1[0] += opts.dx1; if (opts.dy1) p1[1] += opts.dy1;
    if (opts.dx2) p2[0] += opts.dx2; if (opts.dy2) p2[1] += opts.dy2;
    return this.arrow([p1, p2], opts);
  }

  write(outDir) {
    const file = {
      type: 'excalidraw', version: 2, source: 'https://excalidraw.com',
      elements: this.els, appState: { viewBackgroundColor: '#ffffff', gridSize: 20 }, files: {},
    };
    fs.writeFileSync(path.join(outDir, `${this.name}.excalidraw`), JSON.stringify(file, null, 2));
    fs.writeFileSync(path.join(outDir, `${this.name}.svg`), this.svg());
  }

  svg() {
    const gen = rough.generator();
    const pad = 40;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const e of this.els) {
      if (e.type === 'arrow') {
        for (const [px, py] of e.points) { minX = Math.min(minX, e.x + px); maxX = Math.max(maxX, e.x + px); minY = Math.min(minY, e.y + py); maxY = Math.max(maxY, e.y + py); }
      } else {
        minX = Math.min(minX, e.x); minY = Math.min(minY, e.y); maxX = Math.max(maxX, e.x + e.width); maxY = Math.max(maxY, e.y + e.height);
      }
    }
    const W = maxX - minX + pad * 2, H = maxY - minY + pad * 2;
    const ox = pad - minX, oy = pad - minY;
    const out = [];
    let dash = '';
    const paths = (d) => gen.toPaths(d).map((p) =>
      `<path d="${p.d}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}" fill="${p.fill ?? 'none'}"${p.stroke !== 'none' ? ' stroke-linecap="round" stroke-linejoin="round"' : ''}${dash}/>`).join('');
    for (const e of this.els) {
      const o = { seed: e.seed, roughness: e.roughness, stroke: e.strokeColor, strokeWidth: e.strokeWidth,
        strokeLineDash: e.strokeStyle === 'dashed' ? [8, 9] : undefined, bowing: 1,
        fill: e.backgroundColor !== 'transparent' ? e.backgroundColor : undefined, fillStyle: 'solid' };
      const x = e.x + ox, y = e.y + oy;
      dash = e.strokeStyle === 'dashed' ? ' stroke-dasharray="8 9"' : '';
      if (e.type === 'rectangle') {
        const r = Math.min(e.width, e.height) * 0.12 + 6;
        const w = e.width, h = e.height;
        const d = `M ${x + r} ${y} L ${x + w - r} ${y} Q ${x + w} ${y}, ${x + w} ${y + r} L ${x + w} ${y + h - r} Q ${x + w} ${y + h}, ${x + w - r} ${y + h} L ${x + r} ${y + h} Q ${x} ${y + h}, ${x} ${y + h - r} L ${x} ${y + r} Q ${x} ${y}, ${x + r} ${y}`;
        out.push(paths(gen.path(d, { ...o, preserveVertices: true })));
      } else if (e.type === 'ellipse') {
        out.push(paths(gen.ellipse(x + e.width / 2, y + e.height / 2, e.width, e.height, o)));
      } else if (e.type === 'arrow') {
        const pts = e.points.map(([px, py]) => [x + px, y + py]);
        out.push(paths(pts.length > 2 ? (e.roundness ? gen.curve(pts, o) : gen.linearPath(pts, o)) : gen.line(...pts[0], ...pts[1], o)));
        const head = (tip, from) => {
          const ang = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
          for (const s of [-1, 1]) {
            const a = ang + Math.PI - s * 0.45;
            { const sv = dash; dash = ''; out.push(paths(gen.line(tip[0], tip[1], tip[0] + 16 * Math.cos(a), tip[1] + 16 * Math.sin(a), { ...o, strokeLineDash: undefined }))); dash = sv; }
          }
        };
        if (e.endArrowhead) head(pts[pts.length - 1], pts[pts.length - 2]);
        if (e.startArrowhead) head(pts[0], pts[1]);
      } else if (e.type === 'text') {
        const host = e.containerId && this.els.find((c) => c.id === e.containerId);
        if (host && host.type === 'arrow') out.push(`<rect x="${x - 6}" y="${y - 2}" width="${e.width + 12}" height="${e.height + 4}" fill="#ffffff"/>`);
        const lines = e.text.split('\n');
        const anchor = e.textAlign === 'center' ? 'middle' : 'start';
        const tx = e.textAlign === 'center' ? x + e.width / 2 : x;
        lines.forEach((ln, i) => {
          const ty = y + e.fontSize * LINE_H * i + e.fontSize * 0.95;
          out.push(`<text x="${tx}" y="${ty}" font-family="Comic Shanns" font-size="${e.fontSize}" fill="${e.strokeColor}" text-anchor="${anchor}" xml:space="preserve">${esc(ln)}</text>`);
        });
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="#ffffff"/>${out.join('\n')}</svg>`;
  }
}

function edgePoint(S, toward, gap) {
  const cx = S.x + S.width / 2, cy = S.y + S.height / 2;
  const dx = toward[0] - cx, dy = toward[1] - cy;
  if (S.type === 'ellipse') {
    const a = S.width / 2 + gap, b = S.height / 2 + gap;
    const t = 1 / Math.sqrt((dx * dx) / (a * a) + (dy * dy) / (b * b));
    return [cx + dx * t, cy + dy * t];
  }
  const hw = S.width / 2 + gap, hh = S.height / 2 + gap;
  const t = Math.min(hw / Math.abs(dx || 1e-9), hh / Math.abs(dy || 1e-9));
  return [cx + dx * t, cy + dy * t];
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
