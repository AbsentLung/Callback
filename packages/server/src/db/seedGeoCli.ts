import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config.js';
import { createDb } from './client.js';
import { importGeoNames } from './seed/geonames.js';
import { seed } from './seed/seed.js';

// Downloaded once into data/ (gitignored); delete the folder to fetch fresh files.
const dir = fileURLToPath(new URL('../../../../data/geonames', import.meta.url));
const base = 'https://download.geonames.org/export/dump';

async function download(name: string): Promise<string> {
  const path = join(dir, name);
  if (!existsSync(path)) {
    const res = await fetch(`${base}/${name}`, { headers: { 'user-agent': 'Callback/0.1 (personal job search)' } });
    if (!res.ok) throw new Error(`GeoNames ${name}: HTTP ${res.status}`);
    writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  }
  return path;
}

mkdirSync(dir, { recursive: true });
const countryInfo = await download('countryInfo.txt');
const admin1 = await download('admin1CodesASCII.txt');
const zip = await download('cities15000.zip');
// The system unzip (macOS and most Linux have it) instead of adding a zip dependency.
if (!existsSync(join(dir, 'cities15000.txt'))) execFileSync('unzip', ['-o', '-q', zip, '-d', dir]);

const { db, pool } = createDb(loadConfig().databaseUrl);
await seed(db);
const added = await importGeoNames(db, {
  countryInfo: readFileSync(countryInfo, 'utf8'),
  admin1: readFileSync(admin1, 'utf8'),
  cities: readFileSync(join(dir, 'cities15000.txt'), 'utf8'),
});
await pool.end();
console.log('GeoNames imported', added);
