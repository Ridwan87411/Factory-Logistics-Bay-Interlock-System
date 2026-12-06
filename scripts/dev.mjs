import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const node = process.execPath;
const vite = resolve(root, 'node_modules', 'vite', 'bin', 'vite.js');

const children = [
  spawn(node, [resolve(root, 'backend', 'src', 'server.js')], { cwd: root, stdio: 'inherit' }),
  spawn(node, [vite, 'frontend'], { cwd: root, stdio: 'inherit' })
];

let stopping = false;
const stop = (code = 0) => {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exit(code);
};

for (const child of children) child.on('exit', code => { if (!stopping && code) stop(code); });
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
