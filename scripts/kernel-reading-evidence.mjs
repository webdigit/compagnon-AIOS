// Analyse saved model-facing tool results, never the Codex command's raw aggregated_output.
import { readFile, writeFile, readdir, copyFile } from 'node:fs/promises';
import path from 'node:path';
const root = process.argv[2];
if (!root) throw Error('Répertoire de campagne requis.');
const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
const parse = text => text.trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
const textOf = value => typeof value === 'string' ? value : Array.isArray(value) ? value.map(v => v.text || '').join('\n') : '';
function ranges(values) {
  const result = [];
  for (const n of values) { const last = result.at(-1); if (last && n === last[1] + 1) last[1] = n; else result.push([n, n]); }
  return result;
}
function coverage(source, outputs) {
  const lines = source.split(/\r?\n/), positions = new Map(), covered = new Set();
  if (source.endsWith('\n')) lines.pop(); // EOF after a terminating newline is not another physical line.
  lines.forEach((line, i) => { const list = positions.get(line) || []; list.push(i); positions.set(line, list); });
  const byResult = [];
  for (const output of outputs) {
    const local = new Set();
    const received = output.text.split(/\r?\n/).map(l => l.replace(/^(?:\d+\t|\d{6}: )/, ''));
    for (let i = 0; i < received.length; i++) {
      let best = 0, at = -1, tied = false;
      for (const start of positions.get(received[i]) || []) {
        let n = 0; while (start + n < lines.length && i + n < received.length && lines[start + n] === received[i + n]) n++;
        if (n > best) { best = n; at = start; tied = false; } else if (n === best) tied = true;
      }
      // Only exact, uniquely located contiguous blocks; no inference from an isolated marker.
      if (best >= 3 && !tied) { for (let j = 0; j < best; j++) { covered.add(at + j + 1); local.add(at + j + 1); } i += best - 1; }
    }
    byResult.push({ id: output.id, ranges: ranges([...local].sort((a, b) => a - b)), truncationNotice: /truncated output/.test(output.text) });
  }
  const missing = lines.map((_, i) => i + 1).filter(n => !covered.has(n));
  return { totalLines: lines.length, observedRanges: ranges([...covered].sort((a, b) => a - b)), missingRanges: ranges(missing), nonemptyMissingRanges: ranges(missing.filter(n => lines[n - 1].trim())), byResult };
}
const report = [];
for (const c of manifest.cases) {
  const stream = parse(await readFile(path.join(root, `${c.id}.jsonl`), 'utf8'));
  const outputs = [], calls = [], messages = []; let context;
  if (c.provider === 'claude') {
    const uses = new Map();
    for (const e of stream) {
      if (e.type === 'system' && e.subtype === 'init') context = { model: e.model, version: e.claude_code_version };
      for (const v of e.message?.content || []) {
        if (v.type === 'tool_use') { uses.set(v.id, v); calls.push({ id: v.id, tool: v.name, input: v.input }); }
        if (v.type === 'text' && e.type === 'assistant') messages.push(v.text);
        if (v.type === 'tool_result') {
          const text = textOf(v.content), use = uses.get(v.tool_use_id);
          if (use?.name === 'Read') outputs.push({ text, id: v.tool_use_id, file: path.basename(use.input.file_path) });
          const call = calls.find(call => call.id === v.tool_use_id); if (call) call.output = text;
        }
      }
    }
  } else {
    const id = stream.find(e => e.type === 'thread.started')?.thread_id;
    if (!id) { report.push({ id: c.id, error: 'Aucune session identifiable' }); continue; }
    const date = manifest.createdAt.slice(0, 10).replaceAll('-', '/');
    const dir = path.join(process.env.USERPROFILE, '.codex/sessions', date);
    const file = (await readdir(dir)).find(f => f.includes(id));
    if (!file) { report.push({ id: c.id, error: 'Traces présentées au modèle indisponibles' }); continue; }
    await copyFile(path.join(dir, file), path.join(root, `${c.id}.model-facing.jsonl`));
    for (const e of parse(await readFile(path.join(dir, file), 'utf8'))) {
      const p = e.payload;
      if (e.type === 'turn_context') context = { model: p.model, sandbox: p.sandbox_policy, approval: p.approval_policy };
      if (e.type === 'response_item' && p.type === 'custom_tool_call') calls.push({ id: p.call_id, tool: p.name, input: p.input });
      if (e.type === 'response_item' && p.type === 'custom_tool_call_output') {
        const text = textOf(p.output);
        const call = calls.find(call => call.id === p.call_id); if (call) call.output = text;
        outputs.push({ text, id: p.call_id, input: call?.input || '' });
      }
    }
    for (const e of stream) if (e.item?.type === 'agent_message') messages.push(e.item.text);
  }
  const files = {};
  for (const file of ['NOYAU-instructions-projet.md', 'noyau-local.md']) files[file] = coverage(await readFile(path.join(c.directory, 'ai-memory', file), 'utf8'), outputs.filter(o => o.file === file || o.input?.includes(file)));
  report.push({ id: c.id, context, files, messages, calls });
}
await writeFile(path.join(root, 'evidence.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.map(({ id, context, files, messages }) => ({ id, context, files, final: messages?.at(-1) })), null, 2));
