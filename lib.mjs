import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

export const files = ['operational-state.md', 'capabilities.md', 'mistakes.md', 'learned-rules.md', 'VERSION.md', 'objectives.md'];
const clean = s => s.replace(/[*`]/g, '').trim();

// Parse tables only outside fenced examples. Retain original cells for inspection.
export function tables(text) {
  let section = '', header = null, fence = false;
  const result = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (/^\s*```/.test(line)) { fence = !fence; header = null; continue; }
    if (fence) continue;
    if (/^#{1,6} /.test(line)) { section = clean(line.replace(/^#+ /, '')); header = null; }
    if (!line.trim().startsWith('|')) { header = null; continue; }
    const cells = line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(clean);
    if (cells.every(c => /^:?-+:?$/.test(c))) continue;
    if (!header) { header = cells; continue; }
    result.push({ section, line: index + 1, cells, values: Object.fromEntries(header.map((h, i) => [h, cells[i] || ''])) });
  }
  return result;
}

export function parseVersion(text = '') {
  const row = tables(text).find(r => r.cells[0]?.toLowerCase() === 'version courante');
  const value = row?.cells[1] || '';
  return value.match(/^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)(?=\s|$)/)?.[1] || null;
}

export function parse(memory) {
  const items = [];
  for (const row of tables(memory['operational-state.md'] || '')) {
    if (!/Points chauds/i.test(row.section)) continue;
    if (!row.values.Sujet || /<.*>/.test(row.values.Sujet)) continue;
    const type = row.values.Type;
    items.push({ kind: type === 'attente' ? 'Attente' : type === 'décision' ? 'Décision' : 'Point à examiner', title: row.values.Sujet, detail: row.values.Attente || row.cells.join(' · '), date: row.values.Depuis || '', file: 'operational-state.md', line: row.line });
  }
  for (const row of tables(memory['capabilities.md'] || '')) {
    if (!/Registre/i.test(row.section) || !/^en attente\b/i.test(row.values['Décision'] || '')) continue;
    const title = row.values['Capacité'] || row.cells.join(' · ');
    items.push({ kind: /constat|pas une demande|sans issue/i.test(title) ? 'Point à examiner' : 'Autorisation / évaluation', title, detail: row.cells.join(' · '), date: row.values.Date || '', file: 'capabilities.md', line: row.line });
  }
  const mistakes = memory['mistakes.md'] || '';
  for (const match of mistakes.matchAll(/^## (M\d+\s*[:：].*)(?:\r?\n)([\s\S]*?)(?=^## |$(?![\s\S]))/gm)) {
    if (/exemple fictif/i.test(match[1])) continue;
    const status = match[2].match(/^Statut\s*:\s*[*`]*(ouverte|corrigée|résolue)\b/im)?.[1];
    if (status !== 'ouverte' && status !== 'corrigée') continue;
    items.push({ kind: status === 'ouverte' ? 'Erreur ouverte' : 'Prévention à prouver', title: clean(match[1]), detail: status === 'ouverte' ? 'Incident déclaré ouvert. Consulter le contexte avant intervention.' : 'Incident corrigé ; la prévention reste à prouver sur un cas comparable.', date: '', file: 'mistakes.md', line: mistakes.slice(0, match.index).split('\n').length });
  }
  const grades = tables(memory['capabilities.md'] || '').filter(r => /Grades actuels/i.test(r.section)).map(r => r.values);
  const competencies = grades.flatMap(row => {
    const name = row['Compétence'];
    if (!name || /<.*>/.test(name)) return [];
    const match = (row.Grade || '').toLowerCase().match(/^(stagiaire|junior|m[eé]dior|senior|expert|non évaluée)\b/);
    return [{ name, grade: match ? match[1].replace('médior', 'medior') : null, since: row['Depuis le'] || '', decidedBy: row['Accordé par'] || '' }];
  });
  return { items, grades, competencies, version: parseVersion(memory['VERSION.md']) };
}

export async function discover(roots) {
  const agents = [], warnings = [];
  const ignored = new Set(['.git', 'node_modules', '_archive', 'template', '.local', '.venv', 'venv', '_ecran']);
  async function visit(dir, depth) {
    let entries;
    try { entries = await readdir(dir, { withFileTypes: true }); }
    catch (e) { warnings.push(`${dir} : ${e.code}`); return; }
    const memory = entries.find(e => e.name === 'ai-memory' && e.isDirectory() && !e.isSymbolicLink());
    if (memory) {
      const texts = {}, metadata = {}, issues = [];
      for (const file of files) {
        try {
          const location = path.join(dir, 'ai-memory', file);
          const info = await stat(location);
          if (info.size > 2_000_000) throw new Error('fichier supérieur à 2 Mo');
          texts[file] = await readFile(location, 'utf8');
          metadata[file] = { modified: info.mtime.toISOString() };
        } catch (e) { issues.push(`${file} : ${e.code === 'ENOENT' ? 'absent' : e.code || e.message}`); }
      }
      agents.push({ name: path.basename(dir), path: dir, texts, metadata, issues, ...parse(texts) });
    }
    if (depth >= 5) return;
    for (const entry of entries) if (entry.isDirectory() && !entry.isSymbolicLink() && !ignored.has(entry.name) && entry.name !== 'ai-memory') await visit(path.join(dir, entry.name), depth + 1);
  }
  for (const root of [...new Set(roots.map(r => path.resolve(r)))]) await visit(root, 0);
  const unique = [...new Map(agents.map(a => [a.path.toLowerCase(), a])).values()];
  return { scannedAt: new Date().toISOString(), roots, warnings, agents: unique.sort((a, b) => a.name.localeCompare(b.name, 'fr')) };
}
