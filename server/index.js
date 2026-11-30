// Entry point: `npm start`  (or `node server/index.js`)
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = process.env.DATA_DIR || path.join(root, 'data');
const PORT = Number(process.env.PORT) || 3000;

const { server, tick, db } = createApp({
  dataFile: path.join(dataDir, 'db.json'),
  dataDir,
  publicDir: path.join(root, 'public'),
});

setInterval(tick, 30_000); // reminder checker (FR-6)
tick();

server.listen(PORT, () => {
  const lan = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal);
  console.log('\n  🧠 CogniCare 2.0 is running!\n');
  console.log(`  ➜ On this computer:   http://localhost:${PORT}`);
  if (lan) console.log(`  ➜ On your phone (same Wi-Fi): http://${lan.address}:${PORT}`);
  console.log('\n  Demo logins:  patient PIN 4821  ·  anita@mail.com / Pass@1234  ·  doctor@mail.com / Pass@1234  ·  admin@cognicare.app / Admin@123\n');
});

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { db.flush(); process.exit(0); });
