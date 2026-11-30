// Evaluacion con LLM en lotes pequenos, con reintento partiendo el lote si la respuesta viene vacia
// (deepseek-v4.1-flash razona antes de responder y puede agotar max_tokens en ofertas agrupadas)

function buildPrompt(profile, ofertas) {
  const seniority = Array.isArray(profile.seniority) ? profile.seniority.join(' / ') : profile.seniority;
  const tech = Object.entries(profile.tecnologias || {}).map(([k, v]) => `${k}: ${v.join(', ')}`).join(' | ');
  const perfil = [
    `Cargos objetivo: ${(profile.cargos_objetivo || []).join(', ')}`,
    `Seniority aceptado: ${seniority}`,
    `Anios de experiencia: ${profile.anios_experiencia}`,
    `Skills: ${(profile.skills || []).join('; ')}`,
    `Tecnologias: ${tech}`,
    `Ubicacion: Colombia. Remoto aceptado en cualquier ciudad; presencial/hibrido solo Santander.`,
    `Idiomas: solo espanol. Si la oferta EXIGE ingles, score maximo 35.`,
  ].join('\n');

  const system = [
    'Eres un evaluador de ofertas laborales contra el perfil de un candidato.',
    'No inventes datos del candidato. Responde SOLO JSON valido, sin explicaciones.',
    'Formato: {"resultados":[{"id":"0","score":0,"justificacion":"...","skills_match":["..."],"skills_faltantes":["..."]}]}',
    'Escala: 0-35 no encaja (otro rol, junior, exige ingles, presencial fuera de Santander); 36-69 parcial; 70-100 buen encaje.',
    'Justificacion: una frase en espanol, maximo 200 caracteres. Maximo 6 skills por lista.',
  ].join('\n');

  const user = `PERFIL:\n${perfil}\n\nOFERTAS:\n${JSON.stringify(ofertas)}\n\nEvalua todas y responde solo el JSON.`;

  return { system, user };
}

async function evaluarLote(helpers, config, profile, batch, baseId) {
  const llm = config.llm || {};
  const ofertas = batch.map((o, i) => ({
    id: String(baseId + i),
    portal: o.portal,
    titulo: o.titulo,
    empresa: o.empresa,
    ubicacion: o.ubicacion,
    modalidad: o.modalidad,
    salario: o.salario,
    fecha: o.fecha_publicacion,
    descripcion: String(o.descripcion || '').slice(0, 1200),
    requisitos: String(o.requisitos || '').slice(0, 400),
  }));

  const { system, user } = buildPrompt(profile, ofertas);
  const body = {
    model: llm.modelo || 'deepseek-v4.1-flash',
    temperature: 0,
    max_tokens: Number(llm.max_tokens || 3000),
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
  };

  const res = await helpers.httpRequest({
    method: 'POST',
    url: (llm.base_url || 'https://opencode.ai/inference/go/openai/v1') + '/chat/completions',
    headers: {
      Authorization: 'Bearer ' + $env.OPENCODE_API_KEY,
      'Content-Type': 'application/json',
      'x-opencode-session': 'radar-empleo-' + new Date().toISOString().slice(0, 10),
    },
    body,
    json: true,
    timeout: 180000,
  });

  const content = res && res.choices && res.choices[0] && res.choices[0].message && res.choices[0].message.content;
  if (!content) return null;

  const raw = String(content).replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  let parsed;
  try { parsed = JSON.parse(raw); } catch (e) {
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) return null;
    parsed = JSON.parse(m[0]);
  }
  const lista = parsed.resultados || parsed.ofertas || parsed.results || [];
  if (!lista.length) return null;

  const byId = new Map(lista.map((r) => [String(r.id), r]));
  return batch.map((o, i) => {
    const r = byId.get(String(baseId + i)) || {};
    let score = Number(r.score);
    if (!Number.isFinite(score)) score = 0;
    score = Math.max(0, Math.min(100, Math.round(score)));
    return {
      ...o,
      match_score: score,
      match_justificacion: String(r.justificacion || 'Sin justificacion del modelo').slice(0, 300),
      skills_match: Array.isArray(r.skills_match) ? r.skills_match.slice(0, 6).join('; ') : String(r.skills_match || ''),
      skills_faltantes: Array.isArray(r.skills_faltantes) ? r.skills_faltantes.slice(0, 6).join('; ') : String(r.skills_faltantes || ''),
    };
  });
}

async function main(helpers, config, profile, seleccion) {
  const umbral = Number((config.busqueda && config.busqueda.umbral_matching) || 70);
  const lote = Math.max(1, Number((config.llm && config.llm.ofertas_por_lote) || 5));
  const maxIntentos = 3;
  let baseId = 0;
  const rows = [];

  async function procesar(batch, depth) {
    if (!batch.length) return;
    let out = null;
    for (let intento = 0; intento < maxIntentos && !out; intento++) {
      try {
        out = await evaluarLote(helpers, config, profile, batch, baseId);
      } catch (e) {
        if (intento === maxIntentos - 1) throw e;
        await sleep(2000 * (intento + 1));
      }
    }
    if (out) {
      baseId += batch.length;
      rows.push(...out);
      return;
    }
    if (batch.length === 1) {
      baseId += 1;
      rows.push({
        ...batch[0],
        match_score: 0,
        match_justificacion: 'No evaluada: respuesta vacia del modelo',
        skills_match: '',
        skills_faltantes: '',
      });
      return;
    }
    const mid = Math.ceil(batch.length / 2);
    const first = batch.slice(0, mid);
    const second = batch.slice(mid);
    const saved = baseId;
    await procesar(first, depth + 1);
    baseId = saved + first.length;
    await procesar(second, depth + 1);
  }

  for (let i = 0; i < seleccion.length; i += lote) {
    baseId = i;
    await procesar(seleccion.slice(i, i + lote), 0);
  }

  const ahora = new Date().toISOString();
  for (const r of rows) {
    r.estado = Number(r.match_score) >= umbral ? 'nueva' : 'descartada';
    r.primera_vez_visto = ahora;
    r.cv_version_id = '';
    r.postulacion_estado = '';
  }

  return rows;
}
