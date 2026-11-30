// ===== Portal: Computrabajo Colombia =====
// Fuente: listado HTML (article.box_offer) + detalle JSON-LD JobPosting
// robots.txt permite listados y /ofertas-de-trabajo/ (solo bloquea parametros de filtro)

async function main(helpers, config) {
  const portal = 'computrabajo';
  const base = 'https://co.computrabajo.com';
  const cfg = (config && config.busqueda) || {};
  const incl = ((config && config.keywords && config.keywords.inclusion) || []).map(norm);
  const excl = ((config && config.keywords && config.keywords.exclusion) || []).map(norm);
  const maxOfertas = Number(cfg.max_ofertas_por_portal || 40);
  const detailLimit = Math.min(25, maxOfertas);
  const queries = ['desarrollador-net', 'desarrollador', 'ingeniero-de-software'];
  const perQuery = Math.ceil(maxOfertas / queries.length);

  const seen = new Set();
  const candidatas = [];

  for (const q of queries) {
    let html;
    try {
      html = await http(helpers, `${base}/trabajo-de-${q}`);
    } catch (e) {
      continue; // una query caida no debe tumbar el portal
    }
    const parts = String(html).split(/<article class="box_offer/).slice(1);
    for (const part of parts) {
      const art = part.split('</article>')[0];
      const urlM = art.match(/href="(\/ofertas-de-trabajo\/[^"#]+)/);
      if (!urlM) continue;
      const url = base + urlM[1];
      if (seen.has(url)) continue;

      const titleM = art.match(/<a class="js-o-link[^"]*"[^>]*>([\s\S]*?)<\/a>/);
      const titulo = stripHtml(titleM ? titleM[1] : '');
      if (!titulo) continue;

      const nTitle = norm(titulo);
      if (matchAny(titulo, excl)) continue;
      if (!matchAny(titulo, incl)) {
        const qTokens = q.split('-').filter((t) => t.length > 4);
        if (!qTokens.some((t) => nTitle.includes(t))) continue;
      }

      const compM = art.match(/offer-grid-article-company-url[^>]*>([\s\S]*?)<\/a>/);
      const empresa = stripHtml(compM ? compM[1] : '');

      const text = stripHtml(art);
      const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
      const ci = empresa ? lines.findIndex((l) => l.includes(empresa)) : -1;
      const ubicacion = ci >= 0 && lines[ci + 1] && !/^\$/.test(lines[ci + 1]) ? lines[ci + 1] : '';

      const salM = text.match(/\$\s?[\d.,]+(?:\s*\([^)]*\))?/);
      const fechaM = text.match(/(Hoy|Ayer|Hace\s+\d+\s+(?:hora[s]?|d[ií]a[s]?|semana[s]?|mes(?:es)?))/i);
      const modM = text.match(/\b(Remoto|Presencial|H[ií]brido|Teletrabajo)\b[^\n]*/i);

      seen.add(url);
      candidatas.push({
        url,
        titulo,
        empresa,
        ubicacion,
        salario: salM ? salM[0] : '',
        fecha_publicacion: fechaM ? fechaM[0] : '',
        modalidad: modM ? inferModalidad(modM[0]) : '',
        score: (nTitle.includes('net') || nTitle.includes('c#') ? 3 : 0) +
               (nTitle.includes('backend') || nTitle.includes('full stack') ? 2 : 0) +
               (nTitle.includes('senior') || nTitle.includes('semi') ? 1 : 0),
      });
      if (candidatas.length >= maxOfertas) break;
    }
    if (candidatas.length >= maxOfertas) break;
    await sleep(2500);
  }

  candidatas.sort((a, b) => b.score - a.score);
  const seleccion = candidatas.slice(0, detailLimit);

  for (const o of seleccion) {
    try {
      const html = await http(helpers, o.url);
      const blocks = [...String(html).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
      let jp = null;
      for (const b of blocks) {
        try {
          const parsed = JSON.parse(b);
          const stack = [parsed];
          while (stack.length) {
            const cur = stack.pop();
            if (!cur || typeof cur !== 'object') continue;
            if (Array.isArray(cur)) { cur.forEach((c) => stack.push(c)); continue; }
            if (cur['@type'] === 'JobPosting') { jp = cur; break; }
            Object.values(cur).forEach((v) => stack.push(v));
          }
        } catch (e) { /* bloque invalido */ }
        if (jp) break;
      }
      if (jp) {
        o.titulo = jp.title || o.titulo;
        o.descripcion = stripHtml(jp.description || '');
        o.fecha_publicacion = jp.datePosted || o.fecha_publicacion;
        if (jp.hiringOrganization && jp.hiringOrganization.name) o.empresa = jp.hiringOrganization.name;
        const addr = (jp.jobLocation && jp.jobLocation.address) || {};
        const loc = [addr.addressLocality, addr.addressRegion].filter(Boolean).join(', ');
        if (loc) o.ubicacion = loc;
        const sal = jp.baseSalary;
        if (sal && sal.value) {
          const v = sal.value.value;
          if (v) o.salario = `${sal.currency || 'COP'} ${Number(v).toLocaleString('es-CO')} (mensual)`;
        }
        if (jp.employmentType && /remote|teletrabajo/i.test(String(jp.employmentType))) o.modalidad = 'remoto';
      }
    } catch (e) { /* detalle caido: se conserva lo del listado */ }
    await sleep(2000);
  }

  return seleccion.map((o) => makeOffer(portal, o));
}
