// ===== Portal: El Empleo (elempleo.com) =====
// Fuente: listado por area (JSON-LD ItemList) + detalle (JSON-LD JobPosting)
// robots.txt no bloquea /co/ofertas-empleo/ ni /co/ofertas-trabajo/

async function main(helpers, config) {
  const portal = 'elempleo';
  const base = 'https://www.elempleo.com';
  const cfg = (config && config.busqueda) || {};
  const incl = ((config && config.keywords && config.keywords.inclusion) || []).map(norm);
  const excl = ((config && config.keywords && config.keywords.exclusion) || []).map(norm);
  const maxOfertas = Number(cfg.max_ofertas_por_portal || 40);
  const detailLimit = Math.min(20, maxOfertas);

  const areas = ['tecnologia', 'sistemas'];
  const candidatas = [];
  const seen = new Set();

  for (const area of areas) {
    for (let page = 1; page <= 2; page++) {
      let html;
      try {
        const qs = page > 1 ? `?pagina=${page}` : '';
        html = await http(helpers, `${base}/co/ofertas-empleo/${area}${qs}`);
      } catch (e) { break; }

      const m = String(html).match(/id="itemListStructuredData">([\s\S]*?)<\/script>/);
      if (!m) continue;
      let list;
      try { list = JSON.parse(m[1]); } catch (e) { continue; }

      const el = list.itemListElement || [];
      for (const entry of el) {
        const it = entry.item || {};
        const url = it['@id'];
        const titulo = stripHtml(it.name || '');
        if (!url || !titulo || seen.has(url)) continue;
        seen.add(url);

        const nTitle = norm(titulo);
        if (matchAny(titulo, excl)) continue;
        if (!matchAny(titulo, incl)) continue;

        candidatas.push({ url, titulo, score: (nTitle.includes('net') || nTitle.includes('c#') ? 3 : 0) + (nTitle.includes('backend') || nTitle.includes('full stack') ? 2 : 0) });
        if (candidatas.length >= maxOfertas) break;
      }
      if (candidatas.length >= maxOfertas) break;
      await sleep(2000);
    }
    if (candidatas.length >= maxOfertas) break;
  }

  candidatas.sort((a, b) => b.score - a.score);
  const seleccion = candidatas.slice(0, detailLimit);

  for (const o of seleccion) {
    try {
      const html = await http(helpers, o.url);
      const blocks = [...String(html).matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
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
        o.fecha_publicacion = jp.datePosted || '';
        if (jp.hiringOrganization && jp.hiringOrganization.name) o.empresa = jp.hiringOrganization.name;
        const addr = (jp.jobLocation && jp.jobLocation.address) || {};
        o.ubicacion = [addr.addressLocality, addr.addressRegion].filter(Boolean).join(', ');
        const sal = jp.baseSalary;
        if (sal && sal.value && sal.value.value) {
          o.salario = `${sal.currency || 'COP'} ${Number(sal.value.value).toLocaleString('es-CO')} (mensual)`;
        }
        const mod = norm(`${jp.employmentType || ''} ${jp.description || ''}`.slice(0, 4000));
        if (/teletrabajo|remoto|remote/.test(mod)) o.modalidad = 'remoto';
        else if (/hibrid/.test(mod)) o.modalidad = 'hibrido';
        else if (/presencial/.test(mod)) o.modalidad = 'presencial';
      }
    } catch (e) { /* detalle caido */ }
    await sleep(2000);
  }

  return seleccion.map((o) => makeOffer(portal, o));
}

