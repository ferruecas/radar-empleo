// Paso 4: convertir filas a CSV binario para escribir en disco (append)

async function main(helpers, rows) {
  const orden = rows.slice().sort((a, b) => b.match_score - a.match_score);
  const text = rowsToCsv(orden, CSV_COLS);
  const binary = await helpers.prepareBinaryData(Buffer.from(text, 'utf8'), 'ofertas.csv', 'text/csv');
  return {
    json: {
      escritas: orden.length,
      nuevas: orden.filter((r) => r.estado === 'nueva').length,
    },
    binary: { data: binary },
  };
}
