// Start the Python handwriting-recognition service (htr-service) from the repo's venv.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const py = [path.join(root, 'htr', '.venv', 'Scripts', 'python.exe'), path.join(root, 'htr', '.venv', 'bin', 'python')].find(existsSync);
if (!py) {
  console.error('htr/.venv not found. See htr/README.md (Setup).');
  process.exit(1);
}
const port = process.env.HTR_PORT ?? '8100';
const child = spawn(py, ['-m', 'uvicorn', '--app-dir', path.join(root, 'htr'), 'gradewise_htr.service:app', '--host', '127.0.0.1', '--port', port], {
  stdio: 'inherit',
  cwd: path.join(root, 'htr'),
});
child.on('exit', (code) => process.exit(code ?? 0));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
