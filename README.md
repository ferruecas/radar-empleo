# Radar de empleo (n8n)

Automatización personal: cada hora busca ofertas en portales de empleo de Colombia, las deduplica, las puntúa contra mi perfil con un LLM y avisa por Telegram las que superan el umbral.

## Estado

- **Fase 1 implementada:** descubrimiento, normalización, deduplicación, matching y notificación.
- Fases 2 (adaptar CV) y 3 (postular) **no implementadas**; el esquema de datos ya trae los campos para acoplarlas.
- **Fase 2:** el diseño y el contexto de traspaso están en [`docs/FASE-2.md`](docs/FASE-2.md); el prompt para la sesión nueva, en [`docs/PROMPT-FASE-2.md`](docs/PROMPT-FASE-2.md).

## Estructura

```
radar-empleo/
  cv/                     CV original + texto extraído
  profile.json            Perfil derivado del CV (sin datos de contacto)
  config.json             UNICO lugar de configuración editable
  data/ofertas.csv        Persistencia y caché (todas las ofertas evaluadas)
  data/ids.json           IDs de workflows (generado)
  workflows/              JSON importables de n8n
  scripts/                build / deploy de workflows
  .env                    Secretos (no versionar)
```

## Requisitos

- n8n local ya instalado en `C:\Users\Fernando\n8n` con Node 24 portable (`C:\Users\Fernando\node24`).
- API key de OpenCode Go (modelo `deepseek-v4.1-flash`).
- Bot de Telegram + chat id (opcional; sin esto solo se escribe el CSV).

## Instalación

1. Copia `.env.example` a `.env` y completa:
   ```
   OPENCODE_API_KEY=...
   TELEGRAM_BOT_TOKEN=...
   TELEGRAM_CHAT_ID=...
   ```
2. Arranca n8n con `C:\Users\Fernando\n8n\iniciar-n8n.cmd` (carga `.env`).
3. Abre <http://localhost:5678> y revisa **RADAR - 00 Orquestador**. El horario ya está activo (`0 * * * *`).
4. Prueba manual: abre el workflow y pulsa **Execute workflow** (o usa el trigger "Probar ahora").

Alternativa con Docker: `docker compose up -d` (n8n ya corre nativo; el compose es opcional).

## Cómo cambiar parámetros

Todo en `config.json`:

| Clave | Uso |
|---|---|
| `busqueda.modalidades` | remoto / hibrido / presencial |
| `busqueda.reglas_ubicacion` | remoto en toda Colombia; presencial/híbrido en Santander |
| `busqueda.salario_minimo_cop` | 0 = sin filtro |
| `busqueda.umbral_matching` | puntaje mínimo para notificar (70) |
| `busqueda.max_ofertas_al_llm_por_ejecucion` | control de costo (25) |
| `keywords.inclusion` / `keywords.exclusion` | prefiltro sin costo |
| `llm.modelo` | modelo de matching |
| `notificacion.telegram_chat_id` | destino del resumen |

`profile.json` describe el perfil; si cambias el CV, regénéralo (Fase 2 usará el mismo archivo).

## Portales

| Portal | Método | Estado |
|---|---|---|
| Computrabajo | listado HTML + `JobPosting` JSON-LD en detalle | estable |
| El Empleo | listado por área (`ItemList`) + `JobPosting` en detalle | estable |
| TIC Jobs | listado HTML server-rendered + detalle | estable (poco volumen: ~8 ofertas en el tablero) |

Descartados por bloqueo real: Indeed (Cloudflare 403), Bumeran (señuelo anti-bot), Magneto (TLS expirado), LinkedIn (robots prohíbe `/jobs-guest`; alternativa: alertas por email).

Cada portal es un sub-flujo independiente; si uno falla, el orquestador continúa con los demás.

## Deduplicación y caché

- `id_unico` = portal + hash de la URL.
- `hash_dedupe` = hash(título + empresa + ubicación), también entre portales.
- Toda oferta evaluada se escribe en `ofertas.csv` (estado `nueva` o `descartada`), así el LLM nunca reevalúa lo ya visto.

## Comprobar que está corriendo

- **Doble clic en `estado.cmd`** (o `node scripts\estado.js`): muestra si n8n responde, si cada workflow está activo y publicado, las últimas ejecuciones y las filas del CSV.
- **Navegador:** <http://localhost:5678/healthz> debe devolver `{"status":"ok"}`.
- **Interfaz:** <http://localhost:5678> → **Overview → Executions**; ahí ves cada corrida horaria con su estado. El workflow abierto muestra el interruptor **Active** en verde.
- **CSV:** `data/ofertas.csv` solo crece cuando aparecen ofertas nuevas; si no hay filas nuevas, mira las ejecuciones (es normal: la caché evita reevaluar lo ya visto).
- **Arranque automático:** hay un acceso en la carpeta Inicio de Windows (`n8n.lnk`) que lanza n8n al iniciar sesión. Si cierras su ventana minimizada, el proceso se detiene.

## Pruebas

```cmd
cd C:\Users\Fernando\radar-empleo
C:\Users\Fernando\node24\node.exe scripts\deploy.js --run "RADAR - 01 Computrabajo"
```

`data/last-exec.json` guarda la última ejecución. Para ver el CSV: ábrelo con Excel (ciérralo antes de cada ejecución) o `type data\ofertas.csv`.

## Costos

Prefiltro + caché dejan ~10–30 ofertas/día al LLM. Con `deepseek-v4.1-flash` el costo es de centavos al mes; el plan Go lo cubre con su cupo mensual.

## Privacidad

Solo se envía al LLM el perfil técnico (sin email/teléfono) y el texto de la oferta. El CV completo nunca sale del equipo.
