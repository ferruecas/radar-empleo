# Prompt para iniciar la Fase 2 en una sesión nueva

Copia el bloque de abajo tal cual. Abre la sesión nueva con el directorio de trabajo en `C:\Users\Fernando\radar-empleo` (así el agente ve los archivos sin rutas absolutas).

---

```
Actúa como ingeniero senior de automatización con n8n, experto en sistemas ATS/CV y en matching CV-vs-oferta. Es una herramienta de uso personal (un solo usuario): prioriza simplicidad y bajo costo.

CONTEXTO
Proyecto: C:\Users\Fernando\radar-empleo
La Fase 1 ya está en producción: cada hora descubre ofertas en Computrabajo, El Empleo y TIC Jobs, las deduplica, las puntúa con un LLM (deepseek-v4.1-flash vía OpenCode Go) y las guarda en data/ofertas.csv. n8n corre local en http://localhost:5678 (Node 24 portable en C:\Users\Fernando\node24).

ANTES DE PROPONER NADA, LEE:
- docs/FASE-2.md  (traspaso completo: arquitectura, IDs, esquema del CSV, riesgos, decisiones pendientes)
- README.md, config.json, profile.json
- workflows/src/*.js y scripts/build.js / deploy.js / estado.js
- cv/cv-extraido.txt (texto del CV, sin enviarlo a ningún servicio)
- data/ofertas.csv (solo cabecera + 2 filas de ejemplo)

OBJETIVO (Fase 2)
Para cada oferta con estado "nueva" y match_score >= umbral, generar una versión del CV adaptada a esa oferta.

REGLAS INNEGOCIABLES
1. NO inventar ni modificar experiencia, cargos, fechas, empresas, títulos, logros ni certificaciones. Solo reordenar, priorizar, reformular y seleccionar contenido que ya existe.
2. Si la oferta pide algo que no está en el CV, debe aparecer como brecha, nunca como experiencia.
3. No sobrescribir cv/ (el CV base es inmutable).
4. Credenciales solo en .env o credenciales de n8n; nunca en código ni en los JSON de workflow.
5. Privacidad: avisar si se envía texto del CV a un LLM y minimizar lo enviado.
6. Idempotencia: no regenerar CV para ofertas ya procesadas (cv_version_id).
7. Un fallo en una oferta no debe detener el lote.
8. Nada de autenticación, multiusuario, paneles ni sobreingeniería.

ENTREGABLES
- Diseño de la Fase 2 aprobado por mí antes de implementar.
- Workflow(s) n8n importables (mismos estándares que la Fase 1: código en workflows/src, build.js y deploy.js actualizados).
- Contrato de datos y validación determinista anti-alucinación (IDs de origen, entidades nuevas prohibidas).
- Render del CV adaptado (propón formato: PDF, DOCX o ambos) y registro en data/cv_versions/.
- Actualización de README + docs/FASE-2.md.
- Prueba real con 2-3 ofertas del CSV y salida mostrada.

FORMA DE TRABAJO
1. Primero un plan breve (archivos a tocar, diseño del prompt, validaciones, costo estimado) y espera mi OK.
2. Avanza por pasos y detente en cada confirmación indicada.
3. Prueba cada pieza antes de integrarla y muéstrame resultados reales.
4. Pregunta de a UNA decisión a la vez (formato de salida, revisión manual, modelo de redacción, enfoque completo vs anexo).
5. Ante ambigüedad, elige un default razonable y sigue.

NO HACER AÚN
- No implementes postulación automática (Fase 3), solo deja los campos listos (postulacion_estado).
- No cambies el matching de la Fase 1 salvo que sea imprescindible.

Empieza leyendo docs/FASE-2.md y luego dame el plan.
```

## Notas

- Si prefieres un prompt corto, mantén al menos: ruta del proyecto, “lee docs/FASE-2.md”, las 8 reglas y “plan primero”.
- Las decisiones que el agente te pedirá están listadas en la sección 4 de `docs/FASE-2.md`; puedes adelantarlas en el prompt si ya las tienes claras.
