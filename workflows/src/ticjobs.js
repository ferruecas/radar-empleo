// ===== Portal: TIC Jobs (ticjob.co) =====
// Fuente: listado server-rendered (div.job-card-wrapper[data-url]) + detalle
// Nota: el tablero de TIC Jobs tiene poco volumen (su busqueda devuelve el tablero completo).

async function main(helpers, config) {
  const portal = 'ticjobs';
  const base = 'https://www.ticjob.co';
  const cfg = (config && config.busqueda) || {};
  const incl = ((config && config.keywords && config.keywords.inclusion) || []).map(norm);
  const excl = ((config && config.keywords && config.keywords.exclusion) || []).map(norm);
  const maxOfertas = Number(cfg.max_ofertas_por_portal || 40);

  let html;
  try {
    html = await http(helpers, `${base}/buscar-empleo`);
  } catch (e) {
    return [];
  }

  const cards = String(html).split(/<div class="job-card-wrapper"\s+data-url="/).slice(1);
  const candidatas = [];
  const seen = new Set();

  for (const c of cards) {
    const card = c.split(/<div class="job-card"/)[0];
    const urlM = card.match(/^([^"]+)"/);
    if (!urlM) continue;
    const url = urlM[1];
    if (seen.has(url)) continue;

    const titleM = card.match(/class="job-title[^"]*"[^>]*>([\s\S]*?)<\/a>/);
    const titulo = stripHtml(titleM ? titleM[1] : '');
    if (!titulo) continue;

    const nTitle = norm(titulo);
    if (matchAny(titulo, excl)) continue;
    if (!matchAny(titulo, incl)) continue;

    const compM = card.match(/job-company-title">\s*<a[^>]*>([\s\S]*?)<\/a>/);
    const dateM = card.match(/date-field">\s*<p>([^<]*)<\/p>/);
    const locM = card.match(/location-field">\s*<p>([^<]*)<\/p>/);
    const descM = card.match(/<div class="job-description">([\s\S]*?)<\/div>/);

    seen.add(url);
    candidatas.push({
      url,
      titulo,
      empresa: stripHtml(compM ? compM[1] : ''),
      ubicacion: stripHtml(locM ? locM[1] : ''),
      fecha_publicacion: dateM ? dateM[1].trim() : '',
      descripcion: stripHtml(descM ? descM[1] : ''),
      score: (nTitle.includes('net') || nTitle.includes('csharp') ? 3 : 0) + (nTitle.includes('backend') || nTitle.includes('full stack') ? 2 : 0),
    });
    if (candidatas.length >= maxOfertas) break;
  }

  candidatas.sort((a, b) => b.score - a.score);

  for (const o of candidatas) {
    try {
      const det = await http(helpers, o.url);
      const blocks = [...String(det).matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
      let jp = null;
      for (const b of blocks) {
        try {
          const parsed = JSON.parse(b);
          const stack = [parsed];
          while (stack.length) {
            const cur = stack.pop();
            if (!cur || typeof cur !== 'object') continue;
            if (Array.isArray(cur)) { cur.forEach((x) => stack.push(x)); continue; }
            if (cur['@type'] === 'JobPosting') { jp = cur; break; }
            Object.values(cur).forEach((v) => stack.push(v));
          }
        } catch (e) { /* bloque invalido */ }
        if (jp) break;
      }
      if (jp) {
        o.titulo = jp.title || o.titulo;
        o.descripcion = stripHtml(jp.description || '') || o.descripcion;
        o.fecha_publicacion = jp.datePosted || o.fecha_publicacion;
        if (jp.hiringOrganization && jp.hiringOrganization.name) o.empresa = jp.hiringOrganization.name;
        const addr = (jp.jobLocation && jp.jobLocation.address) || {};
        o.ubicacion = [addr.addressLocality, addr.addressRegion].filter(Boolean).join(', ') || o.ubicacion;
        if (jp.baseSalary && jp.baseSalary.value && jp.baseSalary.value.value) {
          o.salario = `${jp.baseSalary.currency || 'COP'} ${Number(jp.baseSalary.value.value).toLocaleString('es-CO')} (mensual)`;
        }
      } else {
        const bodyM = String(det).match(/<div class="job-description[^"]*">([\s\S]*?)<\/div>\s*<(?:div|section)[^>]*class="[^"]*(?:apply|job-footer)/);
        if (bodyM && stripHtml(bodyM[1]).length > (o.descripcion || '').length) o.descripcion = stripHtml(bodyM[1]);
      }
    } catch (e) { /* detalle caido: se conserva el snippet del listado */ }
    await sleep(2000);
  }

  return candidatas.map((o) => makeOffer(portal, o));
}
