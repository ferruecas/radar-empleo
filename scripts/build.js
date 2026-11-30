// Genera los JSON importables de n8n a partir de workflows/src/*.js
// Uso: node scripts/build.js
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'workflows', 'src');
const OUT = path.join(ROOT, 'workflows');
const IDS_FILE = path.join(ROOT, 'data', 'ids.json');

const common = fs.readFileSync(path.join(SRC, 'common.js'), 'utf8');

const PORTALES = [
  { file: 'computrabajo.js', nombre: 'RADAR - 01 Computrabajo', slug: 'sub-computrabajo' },
  { file: 'elempleo.js', nombre: 'RADAR - 02 El Empleo', slug: 'sub-elempleo' },
  { file: 'ticjobs.js', nombre: 'RADAR - 03 TIC Jobs', slug: 'sub-ticjobs' },
];

const CFG = 'C:/Users/Fernando/radar-empleo/config.json';
const PROF = 'C:/Users/Fernando/radar-empleo/profile.json';
const CSV = 'C:/Users/Fernando/radar-empleo/data/ofertas.csv';

const cfgRead = `const config = JSON.parse($('Extraer config').first().json.data);`;
const profRead = `const profile = JSON.parse($('Extraer perfil').first().json.data);`;

function codeFor(portalFile) {
  const portal = fs.readFileSync(path.join(SRC, portalFile), 'utf8');
  return common + '\n' + portal + `
// --- entrada del sub-flujo ---
${cfgRead}
${profRead}
return await main(this.helpers, config, profile);
`;
}

function readNode(id, name, file, pos) {
  return { parameters: { fileSelector: file, options: {} }, id, name, type: 'n8n-nodes-base.readWriteFile', typeVersion: 1, position: pos };
}
function extractNode(id, name, pos) {
  return { parameters: { operation: 'text', binaryPropertyName: 'data' }, id, name, type: 'n8n-nodes-base.extractFromFile', typeVersion: 1, position: pos };
}
function codeNode(id, name, code, pos, extra = {}) {
  return { parameters: { mode: 'runOnceForAllItems', jsCode: code }, id, name, type: 'n8n-nodes-base.code', typeVersion: 2, position: pos, ...extra };
}

function subWorkflow(p) {
  return {
    name: p.nombre,
    nodes: [
      { parameters: {}, id: 'a0000000-0000-0000-0000-000000000001', name: 'Manual', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, position: [-220, 0] },
      { parameters: {}, id: 'a0000000-0000-0000-0000-000000000007', name: 'Al iniciar', type: 'n8n-nodes-base.executeWorkflowTrigger', typeVersion: 1, position: [-220, 180] },
      readNode('a0000000-0000-0000-0000-000000000002', 'Leer config', CFG, [220, 0]),
      extractNode('a0000000-0000-0000-0000-000000000005', 'Extraer config', [440, 0]),
      readNode('a0000000-0000-0000-0000-000000000003', 'Leer perfil', PROF, [660, 0]),
      extractNode('a0000000-0000-0000-0000-000000000006', 'Extraer perfil', [880, 0]),
      codeNode('a0000000-0000-0000-0000-000000000004', 'Extraer ofertas', codeFor(p.file), [1100, 0], { onError: 'continueRegularOutput' }),
    ],
    connections: {
      Manual: { main: [[{ node: 'Leer config', type: 'main', index: 0 }]] },
      'Al iniciar': { main: [[{ node: 'Leer config', type: 'main', index: 0 }]] },
      'Leer config': { main: [[{ node: 'Extraer config', type: 'main', index: 0 }]] },
      'Extraer config': { main: [[{ node: 'Leer perfil', type: 'main', index: 0 }]] },
      'Leer perfil': { main: [[{ node: 'Extraer perfil', type: 'main', index: 0 }]] },
      'Extraer perfil': { main: [[{ node: 'Extraer ofertas', type: 'main', index: 0 }]] },
    },
    active: false,
    settings: { executionOrder: 'v1' },
  };
}

function orchestrator(ids) {
  const code = (f) => common + '\n' + fs.readFileSync(path.join(SRC, f), 'utf8');

  const dedupeCode = code('orq-dedupe.js') + `
${cfgRead}
${profRead}
const items = $('Unir portales').all().map((i) => i.json);
const existing = $('Extraer ofertas CSV').first().json.data;
const out = main(config, profile, items, existing);
return out.seleccion.map((o) => ({ json: o }));
`;

  const llmCode = code('orq-llm.js') + `
${cfgRead}
${profRead}
const seleccion = $input.all().map((i) => i.json);
const rows = await main(this.helpers, config, profile, seleccion);
return rows.map((r) => ({ json: r }));
`;

  const csvCode = code('orq-csv.js') + `
const rows = $input.all().map((i) => i.json);
return [await main(this.helpers, rows)];
`;

  const tgCode = code('orq-telegram.js') + `
${cfgRead}
const rows = $input.all().map((i) => i.json);
return main(config, rows);
`;

  const tgHttp = (id, name, pos) => ({
    parameters: {
      method: 'POST',
      url: '=https://api.telegram.org/bot{{ $env.TELEGRAM_BOT_TOKEN }}/sendMessage',
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={{ JSON.stringify($json) }}',
      options: {},
    },
    id,
    name,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position: pos,
  });

  return {
    name: 'RADAR - 00 Orquestador',
    nodes: [
      {
        parameters: {},
        id: 'b0000000-0000-0000-0000-000000000024',
        name: 'Probar ahora',
        type: 'n8n-nodes-base.manualTrigger',
        typeVersion: 1,
        position: [-220, 160],
      },
      {
        parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 * * * *' }] } },
        id: 'b0000000-0000-0000-0000-000000000001',
        name: 'Cada hora',
        type: 'n8n-nodes-base.scheduleTrigger',
        typeVersion: 1.2,
        position: [0, 0],
      },
      readNode('b0000000-0000-0000-0000-000000000002', 'Leer config', CFG, [220, 0]),
      extractNode('b0000000-0000-0000-0000-000000000003', 'Extraer config', [440, 0]),
      readNode('b0000000-0000-0000-0000-000000000004', 'Leer perfil', PROF, [660, 0]),
      extractNode('b0000000-0000-0000-0000-000000000005', 'Extraer perfil', [880, 0]),
      {
        parameters: { workflowId: { __rl: true, value: ids['RADAR - 01 Computrabajo'], mode: 'list' }, options: { waitForSubWorkflow: true } },
        id: 'b0000000-0000-0000-0000-000000000006',
        name: 'Computrabajo',
        type: 'n8n-nodes-base.executeWorkflow',
        typeVersion: 1.2,
        position: [1100, -150],
        onError: 'continueRegularOutput',
      },
      {
        parameters: { workflowId: { __rl: true, value: ids['RADAR - 02 El Empleo'], mode: 'list' }, options: { waitForSubWorkflow: true } },
        id: 'b0000000-0000-0000-0000-000000000007',
        name: 'El Empleo',
        type: 'n8n-nodes-base.executeWorkflow',
        typeVersion: 1.2,
        position: [1100, 50],
        onError: 'continueRegularOutput',
      },
      {
        parameters: { workflowId: { __rl: true, value: ids['RADAR - 03 TIC Jobs'], mode: 'list' }, options: { waitForSubWorkflow: true } },
        id: 'b0000000-0000-0000-0000-000000000008',
        name: 'TIC Jobs',
        type: 'n8n-nodes-base.executeWorkflow',
        typeVersion: 1.2,
        position: [1100, 250],
        onError: 'continueRegularOutput',
      },
      {
        parameters: { mode: 'append', numberInputs: 3 },
        id: 'b0000000-0000-0000-0000-000000000009',
        name: 'Unir portales',
        type: 'n8n-nodes-base.merge',
        typeVersion: 3,
        position: [1340, 50],
      },
      ({ ...readNode('b0000000-0000-0000-0000-000000000010', 'Leer ofertas CSV', CSV, [1560, 50]), executeOnce: true }),
      ({ ...extractNode('b0000000-0000-0000-0000-000000000011', 'Extraer ofertas CSV', [1780, 50]), executeOnce: true }),
      codeNode('b0000000-0000-0000-0000-000000000012', 'Dedupe y prefiltro', dedupeCode, [2000, 50]),
      codeNode('b0000000-0000-0000-0000-000000000013', 'Evaluar con LLM', llmCode, [2220, 50]),
      codeNode('b0000000-0000-0000-0000-000000000016', 'Preparar CSV', csvCode, [2440, 50]),
      {
        parameters: { operation: 'write', fileName: CSV, options: { append: true } },
        id: 'b0000000-0000-0000-0000-000000000017',
        name: 'Escribir CSV',
        type: 'n8n-nodes-base.readWriteFile',
        typeVersion: 1,
        position: [3100, 50],
      },
      codeNode('b0000000-0000-0000-0000-000000000018', 'Armar Telegram', tgCode, [3320, 50]),
      {
        parameters: {
          conditions: {
            options: { caseSensitive: true, leftValue: '', typeValidation: 'strict' },
            conditions: [{ id: 'c1', leftValue: '={{ $json.chat_id }}', rightValue: '', operator: { type: 'string', operation: 'notEmpty', singleValue: true } }],
            combinator: 'and',
          },
          options: {},
        },
        id: 'b0000000-0000-0000-0000-000000000019',
        name: 'Hay novedades',
        type: 'n8n-nodes-base.if',
        typeVersion: 2,
        position: [3540, 50],
      },
      tgHttp('b0000000-0000-0000-0000-000000000020', 'Enviar Telegram', [3760, -50]),
      {
        parameters: {},
        id: 'b0000000-0000-0000-0000-000000000021',
        name: 'Errores',
        type: 'n8n-nodes-base.errorTrigger',
        typeVersion: 1,
        position: [0, 400],
      },
      codeNode(
        'b0000000-0000-0000-0000-000000000022',
        'Armar alerta',
        `const e = $input.first().json;
const texto = ['<b>Radar de empleo: error</b>',
  'Workflow: ' + String(e.workflow && e.workflow.name || 'desconocido'),
  'Nodo: ' + String(e.execution && e.execution.lastNodeExecuted || ''),
  'Error: ' + String(e.execution && e.execution.error && e.execution.error.message || e.message || 'sin detalle').slice(0, 500)
].join('\\n');
return [{ json: { chat_id: $env.TELEGRAM_CHAT_ID, text: texto, parse_mode: 'HTML', disable_web_page_preview: true } }];`,
        [220, 400]
      ),
      tgHttp('b0000000-0000-0000-0000-000000000023', 'Telegram alerta', [440, 400]),
    ],
    connections: {
      'Probar ahora': { main: [[{ node: 'Leer config', type: 'main', index: 0 }]] },
      'Cada hora': { main: [[{ node: 'Leer config', type: 'main', index: 0 }]] },
      'Leer config': { main: [[{ node: 'Extraer config', type: 'main', index: 0 }]] },
      'Extraer config': { main: [[{ node: 'Leer perfil', type: 'main', index: 0 }]] },
      'Leer perfil': { main: [[{ node: 'Extraer perfil', type: 'main', index: 0 }]] },
      'Extraer perfil': { main: [[
        { node: 'Computrabajo', type: 'main', index: 0 },
        { node: 'El Empleo', type: 'main', index: 0 },
        { node: 'TIC Jobs', type: 'main', index: 0 },
      ]] },
      Computrabajo: { main: [[{ node: 'Unir portales', type: 'main', index: 0 }]] },
      'El Empleo': { main: [[{ node: 'Unir portales', type: 'main', index: 1 }]] },
      'TIC Jobs': { main: [[{ node: 'Unir portales', type: 'main', index: 2 }]] },
      'Unir portales': { main: [[{ node: 'Leer ofertas CSV', type: 'main', index: 0 }]] },
      'Leer ofertas CSV': { main: [[{ node: 'Extraer ofertas CSV', type: 'main', index: 0 }]] },
      'Extraer ofertas CSV': { main: [[{ node: 'Dedupe y prefiltro', type: 'main', index: 0 }]] },
      'Dedupe y prefiltro': { main: [[{ node: 'Evaluar con LLM', type: 'main', index: 0 }]] },
      'Evaluar con LLM': { main: [[{ node: 'Preparar CSV', type: 'main', index: 0 }]] },
      'Preparar CSV': { main: [[{ node: 'Escribir CSV', type: 'main', index: 0 }]] },
      'Escribir CSV': { main: [[{ node: 'Armar Telegram', type: 'main', index: 0 }]] },
      'Armar Telegram': { main: [[{ node: 'Hay novedades', type: 'main', index: 0 }]] },
      'Hay novedades': { main: [[{ node: 'Enviar Telegram', type: 'main', index: 0 }], []] },
      Errores: { main: [[{ node: 'Armar alerta', type: 'main', index: 0 }]] },
      'Armar alerta': { main: [[{ node: 'Telegram alerta', type: 'main', index: 0 }]] },
    },
    active: false,
    settings: { executionOrder: 'v1' },
  };
}

for (const p of PORTALES) {
  const outFile = path.join(OUT, p.slug + '.json');
  fs.writeFileSync(outFile, JSON.stringify(subWorkflow(p), null, 2), 'utf8');
  console.log('generado', path.relative(ROOT, outFile));
}

if (fs.existsSync(IDS_FILE)) {
  const ids = JSON.parse(fs.readFileSync(IDS_FILE, 'utf8'));
  if (ids['RADAR - 01 Computrabajo'] && ids['RADAR - 02 El Empleo'] && ids['RADAR - 03 TIC Jobs']) {
    const outFile = path.join(OUT, 'orquestador.json');
    fs.writeFileSync(outFile, JSON.stringify(orchestrator(ids), null, 2), 'utf8');
    console.log('generado', path.relative(ROOT, outFile));
  }
}

