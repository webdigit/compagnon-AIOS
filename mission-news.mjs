// La pastille du menu Missions (demande de JC du 29/12/2026) : ce qui est terminé et que l'opérateur n'a pas encore
// ouvert. Comptent : une mission simple close, le livrable d'un plan, une question qui l'attend. Jamais une étape
// intermédiaire d'un plan. Ce qui était clos avant le premier démarrage ne compte pas.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { writeConfiguration } from './config.mjs';
import { fileStamp } from './plan-review.mjs';

const KEEP_MS = 60 * 86400000;
export function createMissionNews({ file, now = () => Date.now() }) {
  let writing = Promise.resolve(), known = new Set();
  async function load() {
    try {
      const d = JSON.parse(await readFile(file, 'utf8')); if (typeof d?.since !== 'string') throw Error('date de départ absente');
      return { since: d.since, opened: Object.fromEntries(Object.entries(d.opened || {}).filter(([, at]) => Number.isFinite(at))) };
    } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  }
  const save = work => { const next = writing.then(async () => { const state = work(await load() || { since: fileStamp(now()), opened: {} }); await writeConfiguration(file, { version: 1, ...state }); return state; }); writing = next.catch(() => {}); return next; };
  async function attach(data) {
    let state; try { state = await load() || await save(s => s); } catch { return data; } // réglage illisible : pas de pastille, rien d'écrasé
    const next = new Set(), mark = (item, key, fresh) => { item.newsKey = key; next.add(key); item.unread = fresh && !state.opened[key]; };
    for (const g of data.missions?.groups || []) {
      const at = (...parts) => [path.resolve(g.coordinatorPath).toLowerCase(), ...parts].join('|');
      for (const p of g.plans || []) if (p.deliverable) mark(p, at('plan', p.title, p.stamp), p.stamp >= state.since);
      for (const m of g.members) {
        const who = path.resolve(m.targetPath || m.name).toLowerCase();
        for (const d of m.done || []) mark(d, at(who, d.id, d.stamp), d.stamp >= state.since);
        for (const x of m.exchanges || []) if (x.waitingFor === 'operator') mark(x, at(who, x.file), true);
      }
    }
    known = next; return data;
  }
  async function open(key) {
    if (!known.has(key)) throw Error('Cette mission ou cette paire a changé. Actualisez la vue.');
    await save(s => ({ ...s, opened: Object.fromEntries([...Object.entries(s.opened).filter(([, at]) => now() - at < KEEP_MS), [key, now()]]) })); return {};
  }
  return { attach, open };
}
