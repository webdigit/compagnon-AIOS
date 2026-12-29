import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { discover } from './lib.mjs';
import { loadConfig, applyAgentDisplayNames } from './config.mjs';
import { createAgreementJournal } from './agreement-journal.mjs';
import { readMeeting } from './team-meeting.mjs';
import { createReleaseChecker, updateStatus } from './releases.mjs';
import { withSchedules } from './schedules.mjs';
import { applyDepartments, departmentNames } from './departments.mjs';
const checkRelease = createReleaseChecker();

const base = path.dirname(fileURLToPath(import.meta.url));
let config;
try { config = JSON.parse(await readFile(path.join(base, 'config.local.json'), 'utf8')); }
catch (e) { if (e.code !== 'ENOENT') throw e; }
const roots = config?.roots || [path.join(os.homedir(), 'Claude'), path.join(os.homedir(), 'Codex')];
const port = Number(process.env.AIOS_PORT || 4317);
const host = `127.0.0.1:${port}`;
const journal = createAgreementJournal(path.join(base, '.local', 'accords-aios.json'));
let pending;
const server = http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'");
  if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== `http://${host}`)) { res.writeHead(403).end(); return; }
  if (req.method !== 'GET') { res.writeHead(405).end(); return; }
  try {
    if (req.url === '/api/snapshot') {
      pending ||= Promise.all([discover(roots, { journal }), checkRelease(), loadConfig(path.join(base, 'config.local.json'), roots)]).then(async ([data, release, currentConfig]) => { applyAgentDisplayNames(data, currentConfig.agentDisplayNames); applyDepartments(data, departmentNames(currentConfig.departmentNames)); await withSchedules(data); await Promise.all(data.agents.filter(a => a.team).map(async a => { try { a.meeting = await readMeeting(a, path.join(base, 'responsable-qualite'), currentConfig.teamMeetings[path.resolve(a.path).toLowerCase()]); } catch { a.meeting = null; } })); return { ...data, release, agents: data.agents.map(agent => ({ ...agent, updateStatus: updateStatus(agent.version, release) })) }; }).finally(() => { pending = null; });
      const data = await pending;
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(data));
      return;
    }
    const assets = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/terminal-panel.js': ['terminal-panel.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/vendor/xterm.js': ['vendor/xterm.js', 'text/javascript'], '/vendor/addon-fit.js': ['vendor/addon-fit.js', 'text/javascript'], '/vendor/xterm.css': ['vendor/xterm.css', 'text/css'] };
    assets['/theme.js'] = ['theme.js', 'text/javascript'];
    assets['/i18n-en.js'] = ['i18n-en.js', 'text/javascript'];
    assets['/i18n.js'] = ['i18n.js', 'text/javascript'];
    assets['/office-view.js'] = ['office-view.js', 'text/javascript'];
    assets['/map-view.js'] = ['map-view.js', 'text/javascript'];
    assets['/team-view.js'] = ['team-view.js', 'text/javascript'];
    assets['/voice.js'] = ['voice.js', 'text/javascript'];
    assets['/map-settings.js'] = ['map-settings.js', 'text/javascript'];
    const asset = assets[req.url];
    if (!asset) { res.writeHead(404).end(); return; }
    const content = await readFile(path.join(base, 'public', asset[0]));
    res.writeHead(200, { 'Content-Type': `${asset[1]}; charset=utf-8` }).end(content);
  } catch { res.writeHead(500).end('Lecture impossible. Consulter le terminal local.'); }
});
server.listen(port, '127.0.0.1', () => console.log(`Compagnon AIOS — lecture seule : http://${host}`));
