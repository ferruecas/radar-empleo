// Paso 1 del orquestador: fusionar, filtrar y deduplicar contra el CSV existente

function main(config, profile, items, existingCsv) {
  const cfg = config.busqueda || {};
  const excl = (config.keywords && config.keywords.exclusion) || [];
  const senExcl = cfg.seniority_excluido || [];
  const maxLlm = Number(cfg.max_ofertas_al_llm_por_ejecucion || 25);
  const salMin = Number(cfg.salario_minimo_cop || 0);

  const santander = /santander|bucaramanga|floridablanca|giron|giron|piedecuesta|barrancabermeja|san gil|socorro|barbosa|malaga|zapatoca/i;

  const existentes = parseCsv(existingCsv);
  const urlSet = new Set();
  const hashSet = new Set();
  for (const r of existentes.slice(1)) {
    if (r[10]) urlSet.add(r[10].trim());
    if (r[19]) hashSet.add(r[19].trim());
  }

  const vistos = new Set();
  const candidatas = [];
  const descartes = { duplicadas: 0, exclusion: 0, ubicacion: 0, seniority: 0, salario: 0, invalidas: 0 };

  for (const it of items) {
    const o = it && it.titulo ? it : null;
    if (!o || !o.url) { descartes.invalidas++; continue; }
    if (urlSet.has(o.url) || hashSet.has(o.hash_dedupe) || vistos.has(o.hash_dedupe)) { descartes.duplicadas++; continue; }
    vistos.add(o.hash_dedupe);
    hashSet.add(o.hash_dedupe);

    const texto = `${o.titulo} ${o.descripcion} ${o.requisitos}`;
    const nTitle = norm(o.titulo);

    if (matchAny(texto, excl)) { descartes.exclusion++; continue; }
    if (matchAny(o.titulo, senExcl)) { descartes.seniority++; continue; }

    const mod = o.modalidad || '';
    const ubi = o.ubicacion || '';
    if (mod === 'remoto') { /* remoto en Colombia: se acepta */ }
    else if (santander.test(ubi)) { /* presencial/hibrido en Santander */ }
    else if (!ubi) { /* sin dato: lo evalua el LLM */ }
    else { descartes.ubicacion++; continue; }

    if (salMin > 0) {
      const num = Number(String(o.salario || '').replace(/[^\d]/g, ''));
      if (num && num < salMin) { descartes.salario++; continue; }
    }

    o.descripcion = String(o.descripcion || '').slice(0, 6000);
    o.requisitos = String(o.requisitos || '').slice(0, 1500);
    candidatas.push(o);
  }

  candidatas.sort((a, b) => (b.portal === 'computrabajo' ? 1 : 0) - (a.portal === 'computrabajo' ? 1 : 0));
  const seleccion = candidatas.slice(0, maxLlm);

  return { seleccion, descartes, pendientes: candidatas.length - seleccion.length };
}
