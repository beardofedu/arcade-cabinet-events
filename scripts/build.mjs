import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { validateCatalog } from './catalog.mjs';

const catalog = validateCatalog(JSON.parse(await readFile('games.json', 'utf8')));
await mkdir('dist', { recursive: true });
for (const file of ['index.html', 'styles.css', 'app.js', 'arcade-cabinet.png']) {
  await cp(`public/${file}`, `dist/${file}`);
}
await writeFile('dist/games.json', `${JSON.stringify(catalog, null, 2)}\n`);
await writeFile('dist/.nojekyll', '');
console.log(`Built arcade with ${catalog.length} validated games.`);
