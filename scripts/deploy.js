// Despliegue: limpiar versiones previas -> build subflujos -> importar -> ids.json -> build orquestador -> importar
// Uso: node scripts/deploy.js [--run "RADAR - 00 Orquestador"]
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const N8N_DIR = 'C:/Users/Fernando/n8n';
const NODE = 'C:/Users/Fernando/node24/node.exe';
const CLI = path.join(N8N_DIR, 'node_modules/n8n/bin/n8n');
const SQLITE = path.join(N8N_DIR, 'node_modules/sqlite3');
const DB = 'C:/Users/Fernando/.n8n/database.sqlite';
const IDS_FILE = path.join(ROOT, 'data', 'ids.json');

const env = {
  ...process.env,
  PATH: 'C:/Users/Fernando/node24;' + process.env.PATH,
  N8N_RESTRICT_FILE_ACCESS_TO: 'C:/Users/Fernando/radar-empleo',
};

function run(args, opts = {}) {
  return execFileSync(NODE, [CLI, ...args], { cwd: N8N_DIR, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...opts });
}

function clean() {
  const sqlite3 = require(SQLITE);
  const db = new sqlite3.Database(DB);
  const sql = `
    PRAGMA foreign_keys = OFF;
    CREATE TEMP TABLE _del AS SELECT id FROM workflow_entity WHERE name LIKE 'RADAR%' OR name LIKE 'DEV %';
    DELETE FROM execution_data WHERE executionId IN (SELECT id FROM execution_entity WHERE workflowId IN (SELECT id FROM _del));
    DELETE FROM execution_entity WHERE workflowId IN (SELECT id FROM _del);
    DELETE FROM workflow_published_version WHERE workflowId IN (SELECT id FROM _del);
    DELETE FROM workflow_history WHERE workflowId IN (SELECT id FROM _del);
    DELETE FROM workflow_publication_outbox WHERE workflowId IN (SELECT id FROM _del);
    DELETE FROM workflow_publication_retry_state WHERE workflowId IN (SELECT id FROM _del);
    DELETE FROM workflow_publication_trigger_status WHERE workflowId IN (SELECT id FROM _del);
    DELETE FROM workflow_statistics WHERE workflowId IN (SELECT id FROM _del);
    DELETE FROM webhook_entity WHERE workflowId IN (SELECT id FROM _del);
    DELETE FROM workflow_entity WHERE id IN (SELECT id FROM _del);
    PRAGMA foreign_keys = ON;
  `;
  return new Promise((resolve, reject) => db.exec(sql, (err) => db.close(() => (err ? reject(err) : resolve()))));
}

function activateAll() {
  const sqlite3 = require(SQLITE);
  const db = new sqlite3.Database(DB);
  return new Promise((resolve, reject) =>
    db.exec("UPDATE workflow_entity SET active = 1, activeVersionId = versionId WHERE name LIKE 'RADAR%'; INSERT OR IGNORE INTO workflow_history (versionId, workflowId, authors, nodes, connections, name, settings) SELECT versionId, id, 'radar', nodes, connections, name, COALESCE(settings, '{}') FROM workflow_entity WHERE name LIKE 'RADAR%'; INSERT OR REPLACE INTO workflow_published_version (workflowId, publishedVersionId) SELECT id, versionId FROM workflow_entity WHERE name LIKE 'RADAR%'", (e) => db.close(() => (e ? reject(e) : resolve()))));
}

function build() {
  execFileSync(NODE, [path.join(ROOT, 'scripts', 'build.js')], { encoding: 'utf8' });
}

function listIds() {
  const out = run(['list:workflow']);
  const map = {};
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z0-9_-]+)\|(.+)$/);
    if (m) map[m[2].trim()] = m[1].trim();
  }
  return map;
}

async function main() {
  fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
  if (fs.existsSync(IDS_FILE)) fs.unlinkSync(IDS_FILE);

  await clean();
  build();

  for (const f of ['sub-computrabajo.json', 'sub-elempleo.json', 'sub-ticjobs.json']) {
    run(['import:workflow', '--input', path.join(ROOT, 'workflows', f)]);
  }
  const ids = listIds();
  fs.writeFileSync(IDS_FILE, JSON.stringify(ids, null, 2), 'utf8');

  build();
  run(['import:workflow', '--input', path.join(ROOT, 'workflows', 'orquestador.json')]);

  activateAll();
  const finalIds = listIds();
  console.log('IDs:', JSON.stringify(finalIds, null, 2));

  const runIdx = process.argv.indexOf('--run');
  if (runIdx > -1) {
    const name = process.argv[runIdx + 1];
    const id = finalIds[name] || name;
    console.log('Ejecutando', name, id);
    try {
      const out = run(['execute', '--id', id, '--rawOutput']);
      fs.writeFileSync(path.join(ROOT, 'data', 'last-exec.json'), out, 'utf8');
      console.log('OK -> data/last-exec.json (' + out.length + ' bytes)');
    } catch (e) {
      fs.writeFileSync(path.join(ROOT, 'data', 'last-exec.json'), String(e.stdout || e.message), 'utf8');
      console.log('FALLO -> data/last-exec.json');
    }
  }
}

main().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});

