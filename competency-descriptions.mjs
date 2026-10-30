const plain = text => text.replace(/[*`]/g, '').replace(/\s+/g, ' ').trim();
const idOf = text => text.match(/\bC0*(\d+)\b/i)?.[1] || text.match(/Compétence\s+0*(\d+)\b/i)?.[1] || null;
const compact = text => { const value = plain(text); return value.length <= 230 ? value : value.slice(0, 227).replace(/\s+\S*$/, '') + '…'; };
const useful = text => text && !/<[^>]*>/.test(text) && /\s/.test(text.trim());
function linesOutsideExamples(text = '') {
  let fence = false;
  return text.split(/\r?\n/).map(line => {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; return ''; }
    return fence ? '' : line;
  });
}

export function competencyDescription(memory, name, row, line) {
  const id = idOf(name);
  const candidates = [];
  const principles = linesOutsideExamples(memory['principles.md']);
  for (let i = 0; i < principles.length; i++) {
    const heading = plain(principles[i]).match(/^#{2,3}\s+(?:Compétence\s+0*(\d+)|C0*(\d+))\s*[:·—-]\s*(.+)$/i);
    if (!heading || !id || (heading[1] || heading[2]) !== id) continue;
    let scope = heading[3], sourceLine = i + 1;
    for (let j = i + 1; j < principles.length && !/^#{1,3}\s/.test(principles[j]); j++) {
      const match = plain(principles[j]).match(/^-\s+Périmètre\s*:\s*(.+)$/i);
      if (!match) continue;
      scope = match[1]; sourceLine = j + 1;
      while (j + 1 < principles.length && principles[j + 1].trim() && !/^\s*[-*#>]/.test(principles[j + 1])) scope += ' ' + principles[++j];
      break;
    }
    if (useful(scope)) candidates.push({ text: scope, file: 'principles.md', line: sourceLine, priority: 1 });
  }
  const state = linesOutsideExamples(memory['operational-state.md']);
  let identity = false, fence = false;
  for (let i = 0; i < state.length; i++) {
    if (/^\s*```/.test(state[i])) { fence = !fence; continue; } if (fence) continue;
    if (/^##\s/.test(state[i])) identity = /^##\s+Identité(?=\s|$)/i.test(state[i]);
    if (!identity) continue;
    const match = plain(state[i]).match(/^-\s+Compétence\s+\d+\b[^:]*:\s*(.+)$/i);
    if (!match) continue;
    const aliases = [...state[i].split(':')[0].matchAll(/`([\w.-]+)`/g)].map(m => m[1]);
    if (!(id && idOf(plain(state[i]).split(':')[0]) === id) && !aliases.some(alias => name.toLowerCase() === alias.toLowerCase())) continue;
    let description = match[1]; const sourceLine = i + 1;
    while (i + 1 < state.length && state[i + 1].trim() && !/^\s*[-*#>]/.test(state[i + 1])) description += ' ' + state[++i];
    if (useful(description)) candidates.push({ text: description, file: 'operational-state.md', line: sourceLine, priority: 2 });
  }
  for (const key of ['Résumé', 'Description']) if (useful(row[key])) candidates.push({ text: row[key], file: 'capabilities.md', line, priority: 0 });
  const label = name.match(/^[\w.-]+\s*[:·]\s*(.+)$/)?.[1] || name.replace(/^(?:C\d+|Compétence\s+\d+)\b\s*[:·—-]?\s*/i, '');
  if (label !== name && useful(label)) candidates.push({ text: label, file: 'capabilities.md', line, priority: 3 });
  candidates.sort((a, b) => a.priority - b.priority);
  const first = candidates[0];
  if (!first || candidates.some(c => c.priority === first.priority && plain(c.text) !== plain(first.text))) return null;
  return { excerpt: compact(first.text), file: first.file, line: first.line };
}
