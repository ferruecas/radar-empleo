// ===== Helpers comunes (se inyectan en cada Code node al construir) =====
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

function decodeEntities(s) {
  if (!s) return '';
  const map = { aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ',
    Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ',
    uuml: 'ü', Uuml: 'Ü', iexcl: '¡', iquest: '¿', laquo: '«', raquo: '»',
    ndash: '–', mdash: '—', hellip: '…', middot: '·', euro: '€', deg: '°', apos: "'" };
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(parseInt(d, 10)))
    .replace(/&([a-zA-Z]+);/g, (m, n) => (map[n] !== undefined ? map[n] : m))
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
}

function stripHtml(html) {
  return decodeEntities(String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|div|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\xa0]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

function norm(s) {
  return String(s || '')
    .replace(/\bc#/gi, ' csharp ')
    .replace(/\.net\b/gi, ' dotnet ')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Coincidencia por keyword: palabras cortas (<=2) solo como palabra completa
function matchAny(text, keywords) {
  const t = ' ' + norm(text) + ' ';
  return keywords.some((raw) => {
    const k = norm(raw);
    if (!k) return false;
    if (k.length <= 2) return t.includes(' ' + k + ' ');
    return t.includes(k);
  });
}

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

function dedupeKey(oferta) {
  return fnv1a(norm(oferta.titulo) + '|' + norm(oferta.empresa) + '|' + norm(oferta.ubicacion));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function http(helpers, url, opts = {}) {
  const cfg = {
    url,
    headers: { 'user-agent': UA, 'accept-language': 'es-CO,es;q=0.9', ...(opts.headers || {}) },
    timeout: opts.timeout || 25000,
    ...(opts.method ? { method: opts.method } : {}),
    ...(opts.body ? { body: opts.body } : {}),
    ...(opts.json ? { json: opts.json } : {}),
  };
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await helpers.httpRequest(cfg);
    } catch (e) {
      lastErr = e;
      const status = e && (e.statusCode || (e.response && e.response.status));
      if (status && status >= 400 && status < 500 && status !== 429) break;
      if (attempt < 3) await sleep(1500 * attempt);
    }
  }
  throw lastErr;
}

function toIsoDate(es) {
  const t = String(es || '').trim();
  let m = t.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[0];
  m = t.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const now = new Date();
  if (/^hoy/i.test(t)) return now.toISOString().slice(0, 10);
  if (/^ayer/i.test(t)) { now.setDate(now.getDate() - 1); return now.toISOString().slice(0, 10); }
  const rel = t.match(/hace\s+(\d+)\s+(hora|d[ií]a|semana|mes)/i);
  if (rel) {
    const n = parseInt(rel[1], 10);
    const unit = rel[2].toLowerCase();
    if (/hora/.test(unit)) now.setHours(now.getHours() - n);
    else if (/d[ií]a/.test(unit)) now.setDate(now.getDate() - n);
    else if (/semana/.test(unit)) now.setDate(now.getDate() - 7 * n);
    else now.setMonth(now.getMonth() - n);
    return now.toISOString().slice(0, 10);
  }
  return now.toISOString().slice(0, 10);
}

function inferModalidad(text) {
  const t = norm(text);
  if (/\bremoto\b|teletrabajo|work from home|100% remoto/.test(t)) return 'remoto';
  if (/hibrid/.test(t)) return 'hibrido';
  if (/presencial/.test(t)) return 'presencial';
  return '';
}

function extractRequisitos(desc) {
  const m = String(desc || '').match(/(requisitos|requerimientos|perfil|conocimientos|experiencia requerida)[^]*?(?=\n{2,}|$)/i);
  return m ? m[0].slice(0, 900).trim() : '';
}

function makeOffer(portal, o) {
  const item = {
    portal,
    titulo: (o.titulo || '').replace(/\s+/g, ' ').trim(),
    empresa: (o.empresa || '').replace(/\s+/g, ' ').trim() || 'No especificada',
    ubicacion: (o.ubicacion || '').replace(/\s+/g, ' ').trim(),
    modalidad: o.modalidad || inferModalidad(`${o.titulo} ${o.descripcion} ${o.ubicacion}`),
    salario: (o.salario || '').replace(/\s+/g, ' ').trim() || 'No especificado',
    descripcion: (o.descripcion || '').trim(),
    requisitos: (o.requisitos || extractRequisitos(o.descripcion) || '').trim(),
    fecha_publicacion: toIsoDate(o.fecha_publicacion),
    url: o.url,
    fecha_captura: new Date().toISOString(),
  };
  item.id_unico = portal + ':' + fnv1a(norm(item.url) || norm(item.titulo + item.empresa));
  item.hash_dedupe = dedupeKey(item);
  item.estado = 'nueva';
  item.match_score = '';
  item.match_justificacion = '';
  item.skills_match = '';
  item.skills_faltantes = '';
  item.cv_version_id = '';
  item.postulacion_estado = '';
  return item;
}

// ===== CSV (RFC 4180 minimo) =====
const CSV_COLS = [
  'id_unico', 'portal', 'titulo', 'empresa', 'ubicacion', 'modalidad', 'salario',
  'descripcion', 'requisitos', 'fecha_publicacion', 'url', 'fecha_captura',
  'match_score', 'match_justificacion', 'skills_match', 'skills_faltantes',
  'estado', 'cv_version_id', 'postulacion_estado', 'hash_dedupe', 'primera_vez_visto',
];

function csvEscape(v) {
  const s = v === null || v === undefined ? '' : String(v);
  if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQ = false;
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQ) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; } else { inQ = false; }
      } else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.length > 1 || (r.length === 1 && r[0] !== ''));
}

function rowsToCsv(rows, cols) {
  return rows.map((r) => cols.map((c) => csvEscape(r[c])).join(',')).join('\r\n') + '\r\n';
}
