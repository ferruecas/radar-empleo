# Fase 2 — Adaptación de CV por oferta (documento de traspaso)

> Este documento resume TODO el contexto necesario para trabajar la Fase 2 en una sesión nueva.
> Léelo antes de tocar archivos. La Fase 1 ya está en producción local.

## 1. Objetivo de la Fase 2

Para cada oferta que la Fase 1 marcó como `nueva` (score ≥ 70), generar una **versión adaptada del CV** que:

- Reordena y prioriza lo que ya existe (proyectos, experiencia, skills).
- Reformula bullets para alinear vocabulario con la oferta (mismas tecnologías, mismos verbos).
- **NUNCA** inventa experiencia, cargos, fechas, empresas, títulos, logros ni certificaciones.
- No cambia la veracidad: si la oferta pide algo que no está en el CV, se refleja como brecha (no como experiencia).

La Fase 3 (postulación autónoma) queda fuera; solo hay que dejar los datos listos.

## 2. Restricciones duras

1. No inventar ni modificar hechos del CV (fechas, cargos, empresas, logros, educación).
2. Solo reordenar, priorizar, reformular y seleccionar contenido existente.
3. Credenciales únicamente en `.env` o credenciales de n8n; nunca en código ni en el JSON del workflow.
4. Privacidad: el CV completo no se envía a terceros; al LLM se le manda el perfil técnico y fragmentos necesarios. Avisar si algo cambia.
5. Costo: usar caché y prefiltro; no regenerar CV para ofertas ya procesadas.
6. Sin sobreingeniería: uso personal, un solo usuario.

## 3. Estado actual de la Fase 1 (funcionando)

### Rutas

| Ruta | Contenido |
|---|---|
| `C:\Users\Fernando\radar-empleo\` | raíz del proyecto |
| `cv\Fernando_Rueda_Hoja_de_Vida.pdf` | CV original |
| `cv\cv-extraido.txt` | texto extraído del PDF |
| `profile.json` | perfil técnico (sin email/teléfono) |
| `config.json` | **único** lugar de configuración |
| `data\ofertas.csv` | ofertas + score + estado (fuente de verdad) |
| `data\ids.json` | IDs de workflows en n8n |
| `workflows\*.json` | workflows importables |
| `workflows\src\*.js` | código fuente que genera los workflows |
| `scripts\build.js` | ensambla JSON desde `src/` |
| `scripts\deploy.js` | build + limpieza + import + activación |
| `scripts\estado.js` | diagnóstico (health, activos, ejecuciones, CSV) |
| `.env` | `OPENCODE_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` |

### n8n

- Instalación nativa en `C:\Users\Fernando\n8n` con Node 24 portable (`C:\Users\Fernando\node24`). **No** usar el Node 26 del sistema (rompe `@confluentinc/kafka-javascript`).
- Arranque: `C:\Users\Fernando\n8n\iniciar-n8n.cmd` (carga `.env`, define `N8N_RESTRICT_FILE_ACCESS_TO=C:/Users/Fernando/radar-empleo`, `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`).
- UI: <http://localhost:5678>. Health: `/healthz`.
- Acceso automático al iniciar sesión (carpeta Inicio de Windows).

### Workflows (IDs actuales)

| Workflow | ID | Estado |
|---|---|---|
| `RADAR - 00 Orquestador` | `evMbz6f7teaxK1Ds` | activo, cron `0 * * * *` |
| `RADAR - 01 Computrabajo` | `obIAGSRthMSCcHTj` | activo |
| `RADAR - 02 El Empleo` | `2KdZspA2sUdQZpKX` | activo |
| `RADAR - 03 TIC Jobs` | `zrtqYOdvBL84ftqD` | activo |

> Los IDs cambian si se vuelve a ejecutar `scripts\deploy.js` (borra e importa). Revisar `data\ids.json` después de cada deploy.

### Flujo del orquestador

`Schedule 0 * * * *` → lee `config.json` y `profile.json` → 3 sub-flujos (Execute Workflow, `onError: continue`) → Merge → lee `ofertas.csv` → `Dedupe y prefiltro` (URL + hash, keywords, seniority, ubicación, salario) → `Evaluar con LLM` (lotes de 5, retry y partición) → `Preparar CSV` (binario) → `Escribir CSV` (append) → `Armar Telegram` → IF → Telegram. Error Trigger → alerta Telegram.

### Matching (Fase 1)

- Endpoint: `https://opencode.ai/inference/go/openai/v1/chat/completions`.
- Modelo: `deepseek-v4.1-flash` (plan Go). Es razonador: agrupar >6 ofertas agota `max_tokens`; por eso `llm.ofertas_por_lote = 5` con reintento que parte el lote.
- Salida JSON: `{"resultados":[{"id","score","justificacion","skills_match","skills_faltantes"}]}`.
- Regla de idioma: si la oferta exige inglés → score máx. 35.

### Esquema de `data/ofertas.csv` (en este orden)

```
id_unico, portal, titulo, empresa, ubicacion, modalidad, salario, descripcion,
requisitos, fecha_publicacion, url, fecha_captura, match_score,
match_justificacion, skills_match, skills_faltantes, estado,
cv_version_id, postulacion_estado, hash_dedupe, primera_vez_visto
```

- `estado`: `nueva` | `descartada` (la Fase 2 puede añadir `cv_generado`, `revisada`).
- `cv_version_id`: vacío hoy; lo llena la Fase 2.
- `postulacion_estado`: reservado para Fase 3.
- El CSV es la caché: toda oferta evaluada está ahí y no se reevalúa.

### Portales

- Computrabajo: listado HTML + `JobPosting` JSON-LD en detalle. 20/página.
- El Empleo: listado por área (`tecnologia`, `sistemas`) con `ItemList` + `JobPosting` en detalle.
- TIC Jobs: búsqueda server-rendered (`https://www.ticjob.co/buscar-empleo`); tablero pequeño (~8 ofertas).
- Descartados: Indeed (Cloudflare 403), Bumeran (señuelo), Magneto (TLS vencido), LinkedIn (robots; alternativa email), Torre (401), Revelo (US/inglés).

### Detalles operativos importantes

- n8n no permite ejecutar el CLI mientras el servidor corre (puerto 5679 ocupado). Para pruebas por CLI: detener el servidor y levantarlo después.
- n8n 2.x usa "publication service": un workflow solo ejecuta como sub-flujo si tiene versión publicada. `scripts\deploy.js` lo resuelve insertando filas en `workflow_published_version` + `active=1` (SQLite `C:\Users\Fernando\.n8n\database.sqlite`).
- Archivos locales: `N8N_RESTRICT_FILE_ACCESS_TO` debe incluir la carpeta del proyecto.
- Telegram aún **sin configurar** (`TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID` vacíos). El CSV funciona igual.

## 4. Diseño propuesto para la Fase 2 (a validar con el usuario)

### Entrada

- Ofertas con `estado = nueva` y `match_score >= umbral` en `ofertas.csv`.
- `profile.json`, `cv/cv-extraido.txt` (texto estructurado del CV) y `config.json`.

### Proceso

1. **Selección**: leer del CSV las ofertas nuevas no procesadas (`cv_version_id` vacío).
2. **Preparación**: construir un "paquete CV" con secciones etiquetadas del CV (perfil, proyectos, experiencia, formación, skills) y la oferta (título, requisitos, descripción).
3. **LLM con contrato estricto** (JSON):
   ```json
   {
     "resumen_adaptado": "...",
     "orden_secciones": ["experiencia","proyectos","skills"],
     "bullets": [{"seccion":"experiencia","original_id":"exp_1","texto_adaptado":"...","motivo":"..."}],
     "keywords_ats": ["..."],
     "brechas": ["..."],
     "advertencias": ["..."]
   }
   ```
   Reglas en el system prompt: prohibido crear hechos, IDs de origen obligatorios, si falta un requisito va a `brechas`.
4. **Validación determinista** (sin LLM): cada `original_id` existe; el texto adaptado no introduce entidades nuevas (empresas, fechas, títulos, tecnologías fuera del CV); longitudes y fechas intactas. Si falla → reintento o descarte.
5. **Render**: Markdown/HTML → PDF o DOCX (decidir herramienta) con nombre `cv/<slug-empresa>-<fecha>.pdf`.
6. **Registro**: escribir `cv_version_id` en `ofertas.csv` y un `data/cv_versions/<id>.json` con prompt, salida, validación y hash del CV base (auditoría).
7. **Aviso**: Telegram con enlace local a la versión generada y las brechas.

### Decisiones pendientes (preguntar al usuario)

- Formato final: PDF, DOCX o ambos.
- ¿Reescribir el CV completo o solo generar un "anexo/ajuste" por oferta?
- ¿Revisión manual obligatoria antes de marcar como lista? (recomendado sí)
- ¿Modelo para redacción? (deepseek-v4.1-flash vs uno con mejor escritura; impacto en costo)
- ¿Idioma del CV adaptado? (español por ahora)

### Criterios de aceptación Fase 2

- Genera una versión por oferta sin inventar hechos (validación + revisión).
- No reprocesa ofertas ya hechas (idempotencia por `cv_version_id`).
- El CV base (`cv/`) nunca se sobrescribe.
- Coste por CV bajo y medible.
- Un fallo en una oferta no detiene el lote.

## 5. Cómo probar (comandos)

```cmd
:: estado general
C:\Users\Fernando\radar-empleo\estado.cmd

:: regenerar workflows e importarlos a n8n (cambia IDs)
cd C:\Users\Fernando\radar-empleo
C:\Users\Fernando\node24\node.exe scripts\deploy.js

:: ejecutar un sub-flujo por CLI (requiere n8n detenido)
C:\Users\Fernando\node24\node.exe scripts\deploy.js --run "RADAR - 01 Computrabajo"
```

## 6. Riesgos conocidos

- **Alucinación**: mitigar con IDs de origen, validación determinista y revisión humana.
- **Formato**: ATS-friendly (sin tablas ni columnas múltiples, texto seleccionable).
- **PDF**: generar desde HTML con Chromium es pesado; alternativa DOCX + export manual.
- **Privacidad**: el CV completo es dato personal; enviar solo secciones necesarias y avisar.
- **n8n publication**: cualquier cambio requiere re-publicar (`deploy.js` ya lo hace) y reiniciar el servidor para registrar triggers.
