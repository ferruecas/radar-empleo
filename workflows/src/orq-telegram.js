// Paso 5: mensaje de Telegram con las ofertas nuevas mejor puntuadas

function main(config, rows) {
  const umbral = Number((config.busqueda && config.busqueda.umbral_matching) || 70);
  const maxMsg = Number((config.notificacion && config.notificacion.max_ofertas_por_mensaje) || 10);
  const chatId = (config.notificacion && config.notificacion.telegram_chat_id) || '';

  const nuevas = rows
    .filter((r) => Number(r.match_score) >= umbral && r.estado === 'nueva')
    .sort((a, b) => Number(b.match_score) - Number(a.match_score));

  if (!nuevas.length) return [];

  const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const top = nuevas.slice(0, maxMsg);
  const lineas = top.map((o, i) => {
    const sal = o.salario && o.salario !== 'No especificado' ? ` | ${esc(o.salario)}` : '';
    const mod = o.modalidad ? ` | ${esc(o.modalidad)}` : '';
    return `${i + 1}. <b>${esc(o.titulo)}</b> — ${esc(o.empresa)}\n` +
      `   ${o.match_score}/100 | ${esc(o.ubicacion || 'sin ubicacion')}${mod}${sal}\n` +
      `   ${esc(o.match_justificacion)}\n` +
      `   ${esc(o.url)}`;
  });

  const extra = nuevas.length > maxMsg ? `\n\n... y ${nuevas.length - maxMsg} mas en data/ofertas.csv` : '';
  const text = `<b>Radar de empleo</b> — ${nuevas.length} oferta(s) nueva(s)\n\n` + lineas.join('\n\n') + extra;

  return [{ json: { chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true } }];
}
