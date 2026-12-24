import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
const fontDir = 'node_modules/@excalidraw/excalidraw/dist/prod/fonts/ComicShanns';
const faces = fs.readdirSync(fontDir).map(f => `@font-face{font-family:"Comic Shanns";src:url(data:font/woff2;base64,${fs.readFileSync(path.join(fontDir,f)).toString('base64')}) format("woff2");}`).join('');
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--disable-gpu'], headless: true });
for (const f of process.argv.slice(2)) {
  const svg = fs.readFileSync(f, 'utf8');
  const [, w, h] = svg.match(/width="([\d.]+)" height="([\d.]+)"/);
  const page = await browser.newPage();
  await page.setViewport({ width: Math.ceil(+w), height: Math.ceil(+h), deviceScaleFactor: 2 });
  await page.setContent(`<html><head><style>${faces}body{margin:0}</style></head><body>${svg}</body></html>`);
  await page.evaluate(async () => { await document.fonts.load('16px "Comic Shanns"'); await document.fonts.ready; });
  await page.screenshot({ path: f.replace(/\.svg$/, '.png') });
  await page.close();
}
await browser.close();
