// Départements : chaque dossier parcouru par AIOS est un département, et ses agents en sont l'équipe.
// Rien n'est écrit dans ces dossiers. Le nom affiché se range dans la configuration d'AIOS.
import path from 'node:path';
import { agentDisplayKey, loadConfig, writeConfiguration } from './config.mjs';

function departmentName(value) {
  if (typeof value !== 'string' || value.trim().length > 80 || /[\u0000-\u001f\u007f-\u009f]/u.test(value)) throw Error('Le nom doit tenir sur une ligne de 80 caractères maximum.');
  return value.trim();
}
// Une clé ou un nom illisible dans la configuration est ignoré : le nom du dossier reprend sa place.
export function departmentNames(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out = {};
  for (const [key, name] of Object.entries(value)) { try { const clean = departmentName(name); if (clean) out[agentDisplayKey(key)] = clean; } catch { /* ignoré */ } }
  return out;
}
function inside(root, directory) {
  const relative = path.relative(agentDisplayKey(root), agentDisplayKey(directory));
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}
// Pose `snapshot.departments` et `agent.department`. Un dossier contenu dans un autre est un département à
// part : l'agent appartient au dossier déclaré le plus proche de lui.
export function applyDepartments(snapshot, names = {}) {
  const roots = [...new Map((snapshot.roots || []).map(root => [agentDisplayKey(root), path.resolve(root)])).values()];
  const base = root => path.basename(root) || root;
  const departments = roots.map(root => {
    const twin = roots.some(other => other !== root && base(other).toLowerCase() === base(root).toLowerCase());
    // Deux dossiers du même nom (« Claude » sur le disque et dans un espace partagé) : leur parent les distingue.
    const folderName = twin && path.dirname(root) !== root ? `${base(root)} (${base(path.dirname(root))})` : base(root);
    const custom = names[agentDisplayKey(root)] || '';
    return { path: root, name: custom || folderName, folderName, custom: !!custom, agents: 0, missing: (snapshot.warnings || []).some(w => w.startsWith(`${root} : `)) };
  });
  for (const agent of snapshot.agents) {
    const home = departments.filter(d => inside(d.path, agent.path)).sort((a, b) => b.path.length - a.path.length)[0];
    agent.department = home?.path || null; if (home) home.agents++;
  }
  snapshot.departments = departments;
  return snapshot;
}
export async function saveDepartmentName(file, root, value, defaults = []) {
  const key = agentDisplayKey(root), name = departmentName(value), current = await loadConfig(file, defaults);
  if (!current.roots.some(r => agentDisplayKey(r) === key)) throw Error('Ce dossier n’est plus parcouru par AIOS. Actualisez.');
  const names = departmentNames(current.departmentNames);
  if (name) names[key] = name; else delete names[key];
  await writeConfiguration(file, { ...current, departmentNames: names });
  return names;
}
