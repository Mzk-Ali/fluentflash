/**
 * Vérifie le contenu de src/data : schémas zod, ids uniques, doublons FR/EN entre
 * niveaux, exemples, syllabes/IPA, cohérence des exercices, volumes cibles.
 *
 * Usage : npm run validate            (échoue s'il y a des erreurs)
 *         npm run validate -- --all   (affiche aussi tous les avertissements)
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { LEVELS, TARGETS } from '../src/content/schemas.ts';
import { checkContent } from './lib/checks.ts';
import { loadAllContent, ROOT } from './lib/load.ts';

const showAll = process.argv.includes('--all');
const report = checkContent(await loadAllContent(), {
  imageExists: (rel) => existsSync(path.join(ROOT, 'public', rel)),
});

const cols = ['words', 'expressions', 'builders', 'grammar', 'pairs', 'images'] as const;
console.log(`\nNiveau  ${cols.map((c) => c.padStart(13)).join('')}  illustrables`);
for (const level of LEVELS) {
  const c = report.counts[level];
  if (cols.every((k) => c[k] === 0)) continue;
  const cells = cols.map((k) => `${c[k]}/${TARGETS[level][k]}`.padStart(13));
  console.log(`${level}      ${cells.join('')}  ${String(c.imageable).padStart(12)}`);
}

const MAX_WARN = 30;
if (report.warnings.length) {
  console.log(`\n⚠ ${report.warnings.length} avertissement(s)`);
  for (const w of showAll ? report.warnings : report.warnings.slice(0, MAX_WARN))
    console.log(`  ${w}`);
  if (!showAll && report.warnings.length > MAX_WARN) console.log('  … (--all pour tout voir)');
}
if (report.errors.length) {
  console.log(`\n✖ ${report.errors.length} erreur(s)`);
  for (const e of report.errors) console.log(`  ${e}`);
  process.exit(1);
}
console.log('\n✓ Contenu valide');
