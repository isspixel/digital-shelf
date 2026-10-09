// Cross-platform demo bundle (works in Windows cmd/PowerShell and macOS/Linux shells).
// 1) builds the Control Center, 2) builds the Display Client under /display-app/,
// 3) copies the display build into apps/admin/dist/display-app. Result: one origin for demo sync.
import { execSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = (cmd, env = {}) => execSync(cmd, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } });

run('npm run build:admin');
run('npm run build:display', { DISPLAY_BASE: '/display-app/' });
rmSync(join(root, 'apps/admin/dist/display-app'), { recursive: true, force: true });
cpSync(join(root, 'apps/display/dist'), join(root, 'apps/admin/dist/display-app'), { recursive: true });
console.log('Demo bundle ready: apps/admin/dist (Control Center + /display-app/)');
