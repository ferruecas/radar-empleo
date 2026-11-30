// Estado del radar: n8n arriba, workflows activos/publicados, ultimas ejecuciones y filas del CSV
const fs = require('fs');
const path = require('path');
const sqlite3 = require('C:/Users/Fernando/n8n/node_modules/sqlite3');

const DB = 'C:/Users/Fernando/.n8n/database.sqlite';
const CSV = path.resolve(__dirname, '..', 'data', 'ofertas.csv');

async function main() {
  let health = 'SIN RESPUESTA';
  try {
    const r = await fetch('http://localhost:5678/healthz');
    health = r.status + ' ' + (await r.text());
  } catch (e) {
    health = 'CAIDO (' + e.message + ')';
  }

  const db = new sqlite3.Database(DB, sqlite3.OPEN_READONLY);
  const all = (sql, params = []) => new Promise((res, rej) => db.all(sql, params, (e, r) => (e ? rej(e) : res(r))));

  const wfs = await all(`
    SELECT w.name, w.active, w.triggerCount,
      (SELECT COUNT(*) FROM workflow_published_version p WHERE p.workflowId = w.id) AS publicado,
      (SELECT MAX(startedAt) FROM execution_entity e WHERE e.workflowId = w.id) AS ultima
    FROM workflow_entity w ORDER BY w.name`);

  const execs = await all(`
    SELECT e.id, w.name, e.mode, e.status, e.startedAt, e.stoppedAt
    FROM execution_entity e LEFT JOIN workflow_entity w ON w.id = e.workflowId
    ORDER BY e.id DESC LIMIT 5`);

  let filas = 0;
  let ultimaCaptura = '-';
  if (fs.existsSync(CSV)) {
    const txt = fs.readFileSync(CSV, 'utf8').replace(/^\uFEFF/, '');
    // conteo real de filas CSV (las descripciones pueden contener saltos de linea)
    let row = [];
    let field = '';
    let inQ = false;
    const rows = [];
    for (let i = 0; i < txt.length; i++) {
      const c = txt[i];
      if (inQ) {
        if (c === '"') { if (txt[i + 1] === '"') { field += '"'; i++; } else inQ = false; } else field += c;
      } else if (c === '"') inQ = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (c !== '\r') field += c;
    }
    if (field.length || row.length) { row.push(field); rows.push(row); }
    const data = rows.slice(1).filter((r) => r.length > 5);
    filas = data.length;
    const capturas = data.map((r) => r[11]).filter(Boolean).sort();
    if (capturas.length) ultimaCaptura = capturas[capturas.length - 1];
  }

  console.log('\n== n8n ==');
  console.log('healthz:', health);
  if (!String(health).startsWith('200')) {
    console.log('  -> n8n no esta escuchando en el puerto 5678.');
    console.log('  -> Arrancalo con C:\\Users\\Fernando\\n8n\\iniciar-n8n.cmd');
  }

  console.log('\n== Workflows ==');
  for (const w of wfs) {
    console.log(
      `${w.active ? 'ACTIVO ' : 'inactivo'} | publicado:${w.publicado ? 'si' : 'NO'} | ${w.name} | ultima: ${w.ultima || 'nunca'}`
    );
  }

  console.log('\n== Ultimas ejecuciones ==');
  for (const e of execs) {
    console.log(`#${e.id} ${e.startedAt} | ${e.name || '(borrado)'} | ${e.mode} | ${e.status}`);
  }

  console.log('\n== CSV ==');
  console.log(`filas: ${filas} | ultima captura: ${ultimaCaptura}`);
  console.log(`archivo: ${CSV}\n`);

  db.close();
}

main().catch((e) => {
  console.error('ERROR:', e.message);
  process.exit(1);
});
