// Le modèle d'un compagnon, une ligne par IA dans ai-memory/modele.md (gabarit 0.57.0, FORMAT section 5ter).
// C'est un réglage de l'opérateur rangé chez l'agent : il le suit d'un ordinateur à l'autre. AIOS l'écrit au clic,
// le relit sur le disque à chaque ouverture, et le remet en automatique quand l'IA refuse le modèle.
// Avec les reçus d'accord, c'est le seul fichier d'un agent qu'AIOS écrit, et il n'y touche qu'à ces lignes.
import { readFile, open, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { memoryPath, regular } from './decision-receipts.mjs';
import { MODEL_KEYS, RESET_KEYS, modelLines, validModel } from './fields.mjs';

export const MODEL_FILE = 'modele.md';
const AUTO = 'automatique', RESET = RESET_KEYS[0];
const supported = provider => { if (!Object.hasOwn(MODEL_KEYS, provider)) throw Error('CLI non pris en charge.'); return MODEL_KEYS[provider]; };

export const TEMPLATE = `# modele.md : Le modèle de l'agent

> **Statut : RÉGLAGE DE L'OPÉRATEUR.** Quel modèle utiliser, pour chaque IA où l'agent peut
> tourner. AIOS l'écrit quand l'opérateur choisit dans l'application, et le lit chaque fois qu'il
> ouvre une session. **L'agent n'a pas besoin de le lire** et ne le change que sous la dictée
> explicite de l'opérateur, jamais de lui-même.
>
> \`automatique\` : l'IA choisit son modèle, comme sans ce fichier. Un modèle choisi qui n'est pas,
> ou plus, disponible : AIOS remet la ligne à \`automatique\` et l'écrit sur la ligne \`Remis en
> automatique\`. Un modèle ne vaut que pour son IA, d'où une ligne chacune.
>
> **Forme fixe** (FORMAT.md du gabarit, section 5ter) : la clé en début de ligne, \` : \`, la valeur
> seule. On change une valeur, jamais une clé.

Claude : automatique
Codex : automatique
Gemini : automatique

[fin de modele.md]
`;

// { claude: { model, line, reset } … } : model vide = automatique. Tout ce qui n'est pas lisible vaut automatique.
export function parseModels(text = '') {
  const { values, resets } = modelLines(text), out = {};
  for (const [id, key] of Object.entries(MODEL_KEYS)) {
    const found = values.filter(v => v.key === key), reset = resets.find(r => r.values[RESET] === key);
    out[id] = { model: found.length === 1 && validModel(found[0].value) ? found[0].value : '', line: found[0]?.line || 0, reset: reset && validModel(reset.values[RESET_KEYS[1]]) ? { model: reset.values[RESET_KEYS[1]], date: /^\d{2}\/\d{2}\/\d{4}$/.test(reset.values[RESET_KEYS[2]] || '') ? reset.values[RESET_KEYS[2]] : '' } : null };
  }
  return out;
}

async function readModelFile(agentDir) {
  const file = path.join(await memoryPath(agentDir), MODEL_FILE);
  try { if ((await regular(file)).size > 50_000) throw Error('modele.md est trop volumineux.'); return { file, text: await readFile(file, 'utf8') }; }
  catch (e) { if (e.code === 'ENOENT') return { file, text: '' }; throw e; }
}
export async function readModels(agentDir) { const { text } = await readModelFile(agentDir); return { text, models: parseModels(text) }; }

// Change la ligne d'une IA, et sa trace. Le reste du fichier est rendu tel quel, fins de ligne comprises.
export function withModel(source, provider, model, refused = '', date = new Date()) {
  const key = supported(provider), text = source.trim() ? source : TEMPLATE, eol = /\r\n/.test(text) ? '\r\n' : '\n', lines = text.split(/\r?\n/);
  const { values, resets } = modelLines(text), mine = values.filter(v => v.key === key), drop = new Set([...mine.slice(1), ...resets.filter(r => r.values[RESET] === key)].map(v => v.line - 1));
  const row = `${key} : ${model || AUTO}`;
  if (mine.length) lines[mine[0].line - 1] = row;
  let kept = lines.map((line, i) => ({ line, i })).filter(({ i }) => !drop.has(i));
  const after = Math.max(-1, ...values.map(v => kept.findIndex(k => k.i === v.line - 1)));
  const end = kept.findIndex(k => /^\[fin de /.test(k.line)), at = after >= 0 ? after + 1 : end >= 0 ? end : kept.length, added = [];
  if (!mine.length) added.push(row);
  if (refused) added.push(`${RESET} : ${key} · ${RESET_KEYS[1]} : ${refused} · ${RESET_KEYS[2]} : ${[date.getDate(), date.getMonth() + 1].map(n => String(n).padStart(2, '0')).join('/')}/${date.getFullYear()}`);
  if (after < 0 && added.length) added.push('');
  kept.splice(at, 0, ...added.map(line => ({ line })));
  return kept.map(k => k.line).join(eol);
}

const locks = new Set();
// expected : n'écrit que si la ligne porte encore ce modèle (un retour en automatique n'efface pas un choix plus récent).
export async function writeModel(agentDir, provider, model, { refused = '', expected } = {}) {
  supported(provider);
  if (model !== '' && !validModel(model)) throw Error('Nom de modèle non reconnu : lettres, chiffres et . _ : @ / [ ] -, sans espace.');
  if (locks.has(agentDir)) throw Error('Un enregistrement est en cours. Réessayez dans un instant.');
  locks.add(agentDir); let temporary;
  try {
    const { file, text } = await readModelFile(agentDir), current = parseModels(text)[provider];
    if (expected !== undefined && current.model !== expected) return current;
    if (!text && !model && !refused) return current; // déjà automatique : pas de fichier à créer
    temporary = path.join(path.dirname(file), `.modele-${randomUUID()}.tmp`);
    const next = withModel(text, provider, model, refused), handle = await open(temporary, 'wx');
    try { await handle.writeFile(next, 'utf8'); await handle.sync(); } finally { await handle.close(); }
    await rename(temporary, file); temporary = null;
    return parseModels(next)[provider];
  } finally { if (temporary) await unlink(temporary).catch(() => {}); locks.delete(agentDir); }
}

// Claude ne sait pas lister ses modèles hors d'une session. Ses noms courts désignent toujours la dernière version
// de chaque famille (code.claude.com/docs/en/model-config) : ils ne vieillissent pas. Tout autre nom se tape à la main.
const CLAUDE_FAMILIES = ['opus', 'sonnet', 'haiku', 'fable'].map(id => ({ id, name: `${id[0].toUpperCase()}${id.slice(1)}` }));
const LISTS = {
  codex: { args: ['debug', 'models'], parse: out => JSON.parse(out.slice(out.indexOf('{'))).models.map(m => ({ id: m.slug, name: m.display_name || m.slug, hidden: m.visibility === 'hide' })) },
  // « <identifiant><tabulation ou espaces><nom> », après une ligne d'attente.
  gemini: { args: ['models'], parse: out => out.split(/\r?\n/).map(l => /^\s*([a-z0-9][\w.:/-]*)(?:\t+|\s{2,})(\S.*?)\s*$/.exec(l)).filter(Boolean).map(([, id, name]) => ({ id, name })) }
};
export const modelArguments = (provider, model) => !model ? [] : provider === 'claude' ? ['--model', model, '--fallback-model', 'default'] : ['--model', model];

// Ce que chaque CLI affiche quand il refuse le modèle demandé. Le terminal découpe le texte (couleurs, curseur,
// retours à la ligne) : on compare sans espaces ni codes d'affichage, et toujours avec le nom exact du modèle.
// 'continue' : la session poursuit seule avec un autre modèle. 'arret' : la demande n'est pas partie. '' : rien à dire.
const flatten = text => text.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-?]*[ -/]*[@-~]|\x1b[()][A-Z0-9]|\x1b[=>78]/g, '').replace(/[\s│┃|]+/g, '').toLowerCase();
export function modelRefused(provider, model, output) {
  const text = flatten(output), m = flatten(model), has = (...list) => list.some(s => text.includes(s));
  if (provider === 'claude') return has(`because${m}isnotavailable`) ? 'continue' : has(`issuewiththeselectedmodel(${m})`) ? 'arret' : '';
  if (provider === 'codex') return has(`'${m}'modelisnotsupported`, `unknownmodel:${m}`, `model\`${m}\`doesnotexist`, `model'${m}'doesnotexist`) ? 'arret' : '';
  const at = text.indexOf(`--model"${m}"`);
  return has(`invalid--model${m}`) || at >= 0 && text.slice(at, at + 300).includes('isnotrecognizedasaknownmodel') ? 'arret' : '';
}
const REPLY = /^(?:\x1b\[[?>=]?[\d;]*[cRnuty]|\x1b\[[IO]|\x1b[\]P][^\x07\x1b]*(?:\x07|\x1b\\))+$/;
// La souris qui passe ou la molette (codes 32 à 127) : regarder n'est pas écrire.
const LOOK = /^(?:\x1b\[<(?:3[2-9]|[4-9]\d|1[01]\d|12[0-7]);\d+;\d+[Mm])+$/;
// Un clic, une sélection, Ctrl+C pour copier, un collage vide : rien n'est écrit à l'agent (règle de JC du 29/12/2026).
// Un clic peut quand même lancer quelque chose : session-end.mjs regarde si l'agent se remet au travail.
const TOUCH = /^(?:\x1b\[<\d+;\d+;\d+[Mm]|\x03|\x1b\[200~\x1b\[201~)+$/;
export const lookedByUser = data => LOOK.test(data);
export const touchedByUser = data => TOUCH.test(data) && !LOOK.test(data);
// Une réponse automatique du terminal (position du curseur, couleurs) n'est pas une saisie.
export const typedByUser = data => !REPLY.test(data) && !TOUCH.test(data);

// runCli(provider, args) → la sortie du CLI. Le même objet sert aux réglages et à l'ouverture des sessions.
export function createAgentModels({ runCli, ttl = 600_000 }) {
  const cache = new Map();
  // listed : la liste vient du CLI de ce poste et fait foi. Sinon, un nom se tape à la main.
  async function choices(provider, force = false) {
    supported(provider);
    if (provider === 'claude') return { models: CLAUDE_FAMILIES, listed: false };
    const known = cache.get(provider);
    if (known && !force && Date.now() < known.until) return known.value;
    const value = (async () => {
      try { const models = LISTS[provider].parse(await runCli(provider, LISTS[provider].args)).filter(m => validModel(m.id)); return models.length ? { models, listed: true } : { models: [], listed: false }; }
      catch { return { models: [], listed: false }; }
    })();
    cache.set(provider, { value, until: Date.now() + ttl });
    // Un échec (CLI absent, pas encore connecté) se retente vite.
    value.then(v => { if (!v.listed) cache.set(provider, { value, until: Date.now() + 20_000 }); });
    return value;
  }
  // Le modèle est refusé : sa ligne revient à automatique chez l'agent. Rend la phrase à montrer.
  async function refused(agentDir, provider, model) {
    const text = `Le modèle ${model} n’est pas disponible sous ${MODEL_KEYS[provider]} : remis en automatique.`;
    try { await writeModel(agentDir, provider, '', { refused: model, expected: model }); return text; }
    catch (e) { return `Le modèle ${model} n’est pas disponible sous ${MODEL_KEYS[provider]} : cette session est en automatique. Le réglage de l’agent n’a pas pu être corrigé : ${e.message}`; }
  }
  return {
    choices, refused,
    // Relu sur le disque à chaque ouverture. Un fichier absent ou illisible ne bloque jamais l'ouverture.
    async forLaunch(agentDir, provider) {
      let model = ''; try { model = (await readModels(agentDir)).models[provider]?.model || ''; } catch { return { model: '' }; }
      if (!model) return { model: '' };
      const { models, listed } = await choices(provider);
      return listed && !models.some(m => m.id === model) ? { model: '', notice: await refused(agentDir, provider, model) } : { model };
    },
    // Le même choix pour un ou plusieurs agents. Un échec chez l'un n'empêche pas les autres.
    async save(agents, provider, model) {
      supported(provider);
      if (!Array.isArray(agents) || !agents.length || agents.length > 500) throw Error('Aucun agent choisi.');
      if (model !== '') {
        if (!validModel(model)) throw Error('Nom de modèle non reconnu : lettres, chiffres et . _ : @ / [ ] -, sans espace.');
        const { models, listed } = await choices(provider);
        if (listed && !models.some(m => m.id === model)) throw Error('Ce modèle n’est pas dans la liste de cette IA sur cet ordinateur.');
      }
      const saved = [], failed = [];
      for (const agent of agents) {
        try { const next = await writeModel(agent.path, provider, model); agent.models = { ...agent.models, [provider]: next }; saved.push({ path: agent.path, value: next }); }
        catch (e) { failed.push({ path: agent.path, name: agent.name, error: e.message }); }
      }
      if (!saved.length) throw Error(failed[0].error);
      return { saved, failed };
    }
  };
}
