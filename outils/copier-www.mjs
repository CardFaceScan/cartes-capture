// Copies the web app (the files served by GitHub Pages) into www/ for the iOS shell.
import { cpSync, rmSync, mkdirSync, readdirSync } from 'node:fs';
const exclus = new Set(['.nojekyll', '_lec.html', '.git', '.github', 'node_modules', 'www', 'ios', 'native', 'outils', 'package.json', 'package-lock.json', 'capacitor.config.json', 'README.md', '.gitignore', 'NATIF.md']);
rmSync('www', { recursive: true, force: true }); mkdirSync('www');
let n = 0;
for (const f of readdirSync('.')) { if (exclus.has(f)) continue; cpSync(f, 'www/' + f, { recursive: true }); n++; }
console.log(`www: ${n} entries copied`);
// Native builds only: a small link to the capture test screen, added to the copy (the source page is untouched).
import { readFileSync, writeFileSync } from 'node:fs';
const lien = `<a id="lienNatif" href="natif.html" style="position:fixed;right:10px;bottom:calc(env(safe-area-inset-bottom) + 76px);z-index:9999;background:#2f6bff;color:#fff;padding:9px 12px;border-radius:18px;font:600 13px system-ui;text-decoration:none">Native test</a>`;
writeFileSync('www/index.html', readFileSync('www/index.html', 'utf8').replace('</body>', lien + '\n</body>'));
