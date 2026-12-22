// Copies benchmark outputs into public/ so the static site can fetch them.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const pub = join(root, 'web', 'public');
mkdirSync(join(pub, 'fixtures'), { recursive: true });
const cp = (from, to) => { if (existsSync(from)) { copyFileSync(from, to); console.log('synced', to.replace(root, '.')); } };
cp(join(root, 'results', 'results.json'), join(pub, 'results.json'));
cp(join(root, 'results', 'results.dry.json'), join(pub, 'results.dry.json'));
cp(join(root, 'programs.json'), join(pub, 'programs.json'));
if (existsSync(join(root, 'fixtures'))) for (const f of readdirSync(join(root, 'fixtures'))) cp(join(root, 'fixtures', f), join(pub, 'fixtures', f));
