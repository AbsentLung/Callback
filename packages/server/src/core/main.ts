import { loadConfig } from '../config.js';
import { buildApp } from './app.js';

const config = loadConfig();
const app = buildApp();
// v1 has no auth, so Core must never listen beyond localhost.
await app.listen({ host: '127.0.0.1', port: config.corePort });
