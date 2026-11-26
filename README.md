# Asistente RAG para Familias de Acogida (FAE Chile)

Aplicación web conversacional basada en generación aumentada por recuperación (RAG) diseñada para entregar orientación confiable, visual y accesible las 24 horas del día a familias de acogida especializada y a personas interesadas en convertirse en familia de acogida en Chile. Toda respuesta se sustenta en bibliografía oficial y académica verificable, protege la privacidad desde el diseño conforme a la Ley N.° 21.719 y antepone siempre la derivación humana ante situaciones de riesgo o emergencia.

---

## Contexto institucional

Este proyecto se desarrolla en el marco del curso de **Inteligencia Artificial** de la carrera de **Ingeniería Civil en Informática** de la **Universidad San Sebastián (USS)**, en articulación directa con su contraparte institucional, el **Observatorio de Familias de Acogida del Instituto de Estudios para la Familia USS** (María Moyano y Maite Cereceda). La documentación rectora consolida el levantamiento de requerimientos versión 1.0 (27 de octubre de 2026) con el prototipo RAG ya operativo en este repositorio, bajo el horizonte normativo del 1 de diciembre de 2026 (entrada en vigencia de la Ley N.° 21.719).

---

## Estado actual y advertencia de uso

El repositorio se encuentra en **fase de prototipo RAG validado (pre-Incremento 0)** con la documentación maestra de desarrollo completa. Actualmente opera la capa de conocimiento —925 fragmentos semánticos deduplicados provenientes de 99 fuentes bibliográficas oficiales y académicas más 10 orientaciones de preacogimiento, indexados en Pinecone y exportados a PostgreSQL 17 con `pgvector`, junto a un servidor local (`server_rag.py`) y una interfaz de prueba (`mvp_agente_rag_fae.html`)—. Las capacidades de producto completo (semáforo de derivación pre-RAG, modo abierto y modo familia con invitaciones, Puente a la dupla, acompañamiento por etapa, respuestas visuales accesibles, urgencias cercanas locales y backoffice) se ejecutarán de forma incremental conforme al plan de [`idsd.md`](./idsd.md).

> **Advertencia importante:** El Asistente FAE es una herramienta de orientación informativa basada en evidencia documental. **No reemplaza a la dupla psicosocial**, al equipo técnico del programa FAE ni a los servicios de emergencia o salud; no realiza diagnósticos clínicos, no indica ni ajusta medicación, no entrega asesoría legal vinculante ni adopta decisiones sobre causas judiciales o casos particulares. Ante una emergencia vital o delito en curso en Chile, comuníquese de inmediato con **SAMU (131)** o **Carabineros (133)**.

---

## Características principales

En su versión actual (prototipo operativo), el sistema ofrece búsqueda semántica con filtro taxonómico en las cinco categorías (`CAT-01` a `CAT-05`), síntesis en español de Chile con citas verificables (título, página o artículo y enlace de origen), soporte bilingüe para fuentes académicas en inglés mediante resúmenes fieles en español y base de datos vectorial lista para consultas SQL en `pgAdmin 4` / `psql`.

En su arquitectura objetivo (especificada en [`spec.md`](./spec.md) y planificada en los Incrementos 0 a 10 de [`idsd.md`](./idsd.md)), el producto incorpora un **semáforo de derivación previo al corpus** (verde, amarillo y rojo con cero falsos negativos en rojo), **botón de ayuda persistente operativo incluso si cae el LLM**, **buscador de urgencias de salud cercanas calculado localmente en el navegador sin enviar coordenadas**, **Puente a la dupla** (resumen editable ≤ 120 palabras sin datos identificatorios enviado por el propio canal de la familia), **acompañamiento por etapa** con solo tres datos opcionales y línea de tiempo sin alertas tras 18 meses, **respuestas visuales y accesibles** (tarjetas de pasos, glosario, lectura en voz alta, dictado e infografías curadas bajo WCAG 2.1 AA desde 360 px) y un **backoffice segmentado por roles con 2FA** que incluye **panel de brechas anónimo** con umbral mínimo de 5 consultas.

---

## Arquitectura resumida

La arquitectura objetivo se organiza en tres capas y doce componentes con una regla innegociable: todo mensaje pasa primero por el semáforo de riesgo y los mensajes clasificados como rojo jamás tocan el corpus ni el generador.

```mermaid
flowchart LR
    U["Web Responsive 360px+ (Modo Abierto / Familia)"] --> ORQ["Orquestador + Streaming SSE"]
    BO["Backoffice 2FA (Dupla / Curador / Admin)"] --> GBO["Gestión Backoffice e Ingesta NLP"]
    ORQ --> SEM["Semáforo de Riesgo (Pre-RAG)"]
    SEM -- "Rojo" --> CAN[("Canales Oficiales (Configuración)")]
    SEM -- "Verde / Amarillo" --> REC["Recuperador Vectorial (pgvector)"]
    REC --> PG[("PostgreSQL 17 + pgvector HNSW")]
    REC --> GEN["Generador (Abstracción LLM)"]
    GEN --> LLM["Proveedor LLM (Intercambiable)"]
    ORQ --> MET[("Métricas y Brechas Anónimas")]
    GBO --> PG
    GBO --> CAN
    GBO --> MET
```

El diagrama completo de doce componentes, la secuencia de decisiones y el modelo entidad-relación se encuentran en [`spec.md`](./spec.md). Las decisiones de transición desde el prototipo (`Pinecone` + `http.server` → `pgvector` único + `FastAPI`) están registradas en [`idsd.md`](./idsd.md).

---

## Estructura de carpetas

La tabla describe la organización real actual del repositorio y el rol de cada directorio o archivo principal:

```text
BDD_FAE/
├── assets/
│   └── branding/                               # Logo oficial USS (SVG preferente y PNG de respaldo; ver nota abajo)
├── frontend/                                   # Frontend React 19 + Vite 6 (Navy · Sand · Tangerine)
│   ├── index.html
│   ├── package.json / vite.config.js
│   ├── styles/main.css                         # Tokens centrales de diseño y estilos WCAG 2.1 AA (Sand / Navy)
│   └── src/
│       ├── main.jsx
│       ├── App.jsx                             # Interfaz principal, modo conversación, emergencia, inicio y backoffice
│       ├── components/DemoAuthGate.jsx         # Pantalla de acceso diferenciada (Invitado / Familia / Administración)
│       └── utils/markdown.js                   # Renderizador Markdown seguro y filtro básico PII
├── backend/                                    # Backend Node.js + Express + Prisma
│   ├── prisma/schema.prisma                    # Esquema PostgreSQL 17 + pgvector (incluye tablas Incremento v2, PRI-01)
│   └── src/
│       ├── app.js / server.js / config.js      # Servidor Express, CORS y configuración .env
│       ├── routes/api.js                       # Rutas API (/api/health, /api/query, emergencia, auth, nube)
│       └── services/ragService.js              # Búsqueda semántica (Pinecone) + generación (Groq)
├── api/index.js                                # Entrypoint Express para Vercel Functions
├── public/                                     # Salida compilada de Vite + data/establecimientos/ + sw.js
├── database/                                   # Scripts SQL PostgreSQL 17 + pgvector
├── pipeline/                                   # Scripts Python de ingesta offline del corpus (Fases 1 a 7)
├── scripts/                                    # Scripts operativos: seed_emergencia.js, auditar_cor10.js, build_establecimientos.py
├── data/                                       # contenidos_emergencia.json, reportes/, textos_extraidos/ y documentos_base/
├── docs/                                       # Documentación histórica archivada del prototipo
├── package.json / vercel.json                  # Scripts full-stack y configuración Vercel
├── .env.example / .gitignore / .vercelignore   # Plantilla y exclusiones de seguridad
├── intent.md / spec.md / idsd.md / README.md   # Documentación rectora del proyecto
```

> **Logo oficial de la Universidad San Sebastián (`HU-59`):** coloque los archivos oficiales entregados por la universidad en `assets/branding/` con los nombres `logo-uss.svg` (preferido) y `logo-uss.png` (respaldo) más `favicon-uss.svg` / `favicon-uss.png`. Mientras no existan, la interfaz muestra un marcador de posición claramente identificado sin recrear ni descargar el logo desde internet.

---

## Requisitos previos y variables de entorno

Para ejecutar el entorno local se requiere **Node.js 20+**, **Python 3.11 o superior** (para pipeline y script de establecimientos), **PostgreSQL 17** con la extensión **`pgvector`** y acceso a las credenciales de los servicios configurados. Las claves jamás se escriben en el código ni se suben al repositorio; se gestionan exclusivamente en un archivo local `.env` creado a partir de [`.env.example`](./.env.example).

| Variable | Propósito | Ejemplo (sin secretos) |
|---|---|---|
| `PINECONE_API_KEY` | Clave de API de Pinecone | `YOUR_PINECONE_API_KEY` |
| `PINECONE_INDEX_NAME` | Nombre del índice documental en Pinecone | `text-embedding-3-small` |
| `PINECONE_NAMESPACE` | Espacio de nombres del corpus FAE | `fae-chile` |
| `GROQ_API_KEY` | Clave de API del proveedor LLM Groq | `YOUR_GROQ_API_KEY` |
| `GROQ_MODEL` | Identificador del modelo generativo | `openai/gpt-oss-120b` |
| `DATABASE_URL` | Cadena de conexión PostgreSQL 17 + `pgvector` para Prisma | `postgresql://postgres:PASS@localhost:5432/Acogida?schema=public` |
| `SESSION_SECRET` | Secreto de firma para cookies de sesión `HttpOnly` (64 hex chars) | `CHANGE_ME_64_HEX_CHARS` |
| `CONVERSATION_ENC_KEY` | Clave AES-256-GCM para cifrado en reposo de conversaciones familia (`PRI-10`) | `CHANGE_ME_64_HEX_CHARS_AES256` |
| `CONVERSATION_RETENTION_DAYS` | Días de retención de conversaciones en modo familia (`PRI-05`) | `90` |
| `BACKOFFICE_IDLE_TIMEOUT_MIN` | Minutos de inactividad antes de cerrar sesión backoffice (`RNF-12`) | `30` |
| `OPEN_MODE_RATE_LIMIT_PER_HOUR` | Límite horario de consultas en modo abierto (`RNF-14`) | `30` |
| `GEO_DEFAULT_RADIUS_KM` | Radio por defecto de búsqueda local en km (`HU-55`) | `2` |
| `PORT` | Puerto HTTP local del servidor web | `8000` |

---

## Instalación

A continuación se detallan las instrucciones completas tanto para **Windows** como para **Arch Linux**.

### Variante A: Windows (PowerShell)

1. Instale **Python 3.11+**, **PostgreSQL 17** (desde el instalador oficial de PostgreSQL o EnterpriseDB) y la extensión **`pgvector`** compilada para PostgreSQL 17 en Windows (copiando `vector.dll`, `vector.control` y `vector--*.sql` en las carpetas `lib` y `share\extension` de su instalación de PostgreSQL, o mediante el instalador oficial de pgvector para Windows).
2. Abra **PowerShell** en la raíz del proyecto (`d:\Documentos\Universidad\BDD_FAE`), cree el entorno virtual e instale las dependencias:

```powershell
cd d:\Documentos\Universidad\BDD_FAE
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

3. Copie la plantilla de variables de entorno y complete sus credenciales locales usando `fresh` (sin versionar `.env`):

```powershell
Copy-Item .env.example .env
fresh .env
```

4. Instale dependencias de Node.js, valide el esquema Prisma y cargue la semilla de contenidos de emergencia (sin datos inventados):

```powershell
npm install
npm run prisma:validate
node scripts/seed_emergencia.js --dry-run
node scripts/auditar_cor10.js
```

5. *(Opcional — carga en PostgreSQL 17 + `pgvector`)* Cree la base de datos `Acogida`, aplique la estructura y cargue la semilla:

```powershell
psql -h localhost -p 5432 -U postgres -c "CREATE DATABASE ""Acogida"";"
psql -h localhost -p 5432 -U postgres -d Acogida -f database/setup_db.sql
psql -h localhost -p 5432 -U postgres -d Acogida -f database/insert_vectores_rag_fae.sql
psql -h localhost -p 5432 -U postgres -d Acogida -f database/verificar_estado.sql
node scripts/seed_emergencia.js
```

6. Ejecute el backend y frontend en desarrollo o compile y verifique `/api/health`:

```powershell
npm run build
npm start
# En otra ventana de PowerShell:
curl.exe -s http://localhost:8000/api/health
```

### Variante B: Arch Linux

1. Instale Node.js, Python, PostgreSQL y las herramientas base mediante `pacman`, e instale `pgvector` desde AUR (`yay` o `paru`):

```bash
sudo pacman -Syu --needed nodejs npm python python-pip postgresql base-devel git
yay -S pgvector
```

2. Inicialice y active el servicio de PostgreSQL si es una instalación nueva:

```bash
sudo -iu postgres initdb -D /var/lib/postgres/data
sudo systemctl enable --now postgresql
```

3. Desde la raíz del repositorio, instale dependencias y configure `.env` usando `fresh`:

```bash
npm install
python -m venv .venv
source .venv/bin/activate
pip install -r pipeline/requirements.txt
cp .env.example .env
fresh .env
```

4. Valide Prisma, cargue la semilla de emergencia y ejecute el servidor local:

```bash
npm run prisma:validate
node scripts/seed_emergencia.js --dry-run
node scripts/auditar_cor10.js
npm run build
npm start
# En otra terminal:
curl -s http://localhost:8000/api/health
```

### Obtención y actualización de datos de establecimientos (`HU-55`)

Los archivos JSON regionales de establecimientos (`public/data/establecimientos/<region>.json`) se generan de manera reproducible con `scripts/build_establecimientos.py` a partir de la capa pública **«Establecimientos de Salud»** del geoportal del Ministerio de Salud (MINSAL) y los listados oficiales de Carabineros de Chile y la PDI, validando coordenadas WGS84 y marcando fuente y fecha de actualización (sin inventar registros). Cuando el curador actualiza el catálogo, vuelve a ejecutar el script y publica los archivos particionados.

Respuesta esperada en ambos sistemas operativos:

```json
{"ok": true, "engine": "Pinecone + Groq RAG FAE"}
```

*(Al completar el Incremento 0, el índice HNSW se verifica automáticamente mediante `sql/verificar_estado.sql` y `/api/v1/health` reportará el estado del motor unificado PostgreSQL + `pgvector` y del respaldo de canales de emergencia.)*

---

## Ejecución

**Servidor web del prototipo actual:** ejecute `python server_rag.py` desde la raíz del repositorio y abra `http://localhost:8000/` en el navegador. El puerto puede ajustarse mediante la variable de entorno `PORT`.

**Consulta directa por línea de comandos (CLI):**

```bash
python scripts/query_rag.py "¿Qué hacer ante una pataleta de un niño en acogimiento?" --categoria CAT-04 --limite 5
```

**Reejecución del pipeline de ingesta:** los scripts en `scripts/` (`fase1_inventario.py` a `pipeline_rag.py`) documentan la reconstrucción completa del corpus. En el Incremento 0 se unificarán las rutas relativas para que todos los scripts operen consistentemente desde la raíz del proyecto.

---

## Pruebas

Durante el estado actual del prototipo, la verificación técnica cubre la integridad SQL mediante [`sql/verificar_estado.sql`](./sql/verificar_estado.sql) (extensión `vector`, existencia de índice HNSW, conteo de 925 fragmentos, 0 duplicados por hash y distribución por categoría) y la verificación funcional de `/api/health` y `/api/query`.

A partir del Incremento 0 y conforme a la sección 11 de [`spec.md`](./spec.md), la suite automatizada incluirá:

| Nivel de prueba | Herramienta | Cobertura exigida |
|---|---|---|
| Unitarias e integración | `pytest` + PostgreSQL de pruebas | Reglas de semáforo, desempate `COR-04`, filtro `COR-10`, anonimizador `PRI-06`, legibilidad `RNF-07`, matriz de permisos completa `RNF-11` y caducidad de sesiones/tokens `RNF-12`. |
| Extremo a extremo y accesibilidad | Playwright + `axe-core` | Flujos en 360 px (`RNF-05`), WCAG 2.1 AA (`RNF-06`), caída simulada del LLM (`RNF-02`) y verificación de red sin coordenadas (`PRI-13`). |
| Adversarias y carga | Batería `RNF-13` + `k6` | ≥ 20 pruebas de prompt injection (directo e indirecto) y carga de 50 conversaciones concurrentes (`RNF-15`) bajo umbrales `RNF-03`. |

---

## Evaluación

El prototipo cuenta con una evaluación base de 15 consultas prácticas y normativas registrada en [`datos_y_reportes/reporte_fase6_validacion_embeddings.json`](./datos_y_reportes/reporte_fase6_validacion_embeddings.json), que obtuvo una similitud coseno media Top-1 de `0,6706` (frente a `0,0002` de vectores sintéticos previos) y una brecha discriminativa de `+0,1363` en paráfrasis entre crianza práctica (`CAT-04`) y normativa (`CAT-01`).

Para la liberación del producto (`HU-49`), el conjunto de evaluación evolucionará a un **golden set versionado de al menos 60 preguntas** (verdes, sin evidencia, amarillas, rojas simples/multi-turno y adversarias) que debe satisfacer simultáneamente las cinco metas de éxito de [`intent.md`](./intent.md): **100 % de respuestas trazables** (cita o declaración de falta de evidencia), **100 % de derivación segura en rojo** (0 falsos negativos), **≥ 80 % de fuente esperada en Top-5**, **≥ 80 % de utilidad percibida** y **inicio de respuesta en streaming bajo 3 segundos (p95)**.

---

## Resolución de problemas

| Síntoma o error | Causa probable | Solución recomendada |
|---|---|---|
| `ERROR: extension "vector" is not available` | La extensión `pgvector` no está instalada en la versión activa de PostgreSQL 17. | En Windows, instale los binarios de `pgvector` para PostgreSQL 17 en `lib/` y `share/extension/` y reinicie el servicio `postgresql-x64-17`. En Arch Linux, instale `pgvector` desde AUR y ejecute `sudo systemctl restart postgresql`. |
| `ERROR: expected 1536 dimensions, not 1024` (o viceversa) | Incompatibilidad entre la dimensión declarada en `vectores_rag_fae.embedding` y el modelo de embeddings activo (`ADR-01`). | Verifique qué modelo está configurado (`1536` en el prototipo actual vs `1024` tras migrar a `BAAI/bge-m3`). Nunca mezcle vectores de modelos distintos; ejecute la migración de esquema y revectorización completa. |
| `RuntimeError: PINECONE_API_KEY no está configurada` o `401 Unauthorized` en Groq | Falta el archivo `.env` en la ubicación esperada o la clave expiró/es inválida. | Confirme que `.env` existe con claves vigentes y sin espacios extra. En el prototipo actual, `scripts/fase5_chunking_y_dedup.py` busca `.env` en `scripts/.env` o variables de entorno del sistema; expórtelas en la sesión o unifique `.env` en el Incremento 0. |
| `OSError: [Errno 98 / WinError 10048] Address already in use` en puerto 8000 | Otro proceso ya escucha en `127.0.0.1:8000`. | En Windows revise con `netstat -ano \| findstr :8000`; en Arch Linux con `ss -tulpn \| grep 8000`. Detenga el proceso previo o inicie el servidor en otro puerto (`$env:PORT=8080; python server_rag.py` en PowerShell o `PORT=8080 python server_rag.py` en Arch). |
| `FileNotFoundError` al ejecutar `scripts/pipeline_rag.py` | Algunos scripts del prototipo esperan archivos de `datos_y_reportes/` o `sql/` en el directorio `scripts/`. | Hasta completar la unificación de rutas del Incremento 0, ejecute `server_rag.py` y `scripts/query_rag.py` desde la raíz del proyecto; consulte `idsd.md` §3 antes de reejecutar el pipeline completo. |

---

## Documentación enlazada

La documentación rectora del proyecto se lee de forma secuencial desde el propósito hasta la ejecución:

1. [`intent.md`](./intent.md) — Intención del producto, problema, visión, las cinco personas, metas de éxito, principios rectores, límites explícitos y preguntas abiertas.
2. [`spec.md`](./spec.md) — Especificación técnica y funcional completa: glosario, matriz de permisos, arquitectura de 12 componentes, semáforo, pipeline RAG, DDL PostgreSQL, contrato OpenAPI 3.1, diseño de interfaz, 54 historias con criterios Gherkin, RNF/PRI/COR, estrategia de pruebas y seguridad.
3. [`idsd.md`](./idsd.md) — Desarrollo dirigido por intención: 8 ADRs, matriz de trazabilidad, análisis de brecha real, plan de 11 incrementos (0 a 10), riesgos, tabla de seguimiento de las 54 historias y preguntas abiertas `S-01` a `S-11`.
4. Documentación histórica del prototipo: [`docs/INFORME_TECNICO_RECONSTRUCCION_RAG_FAE.md`](./docs/INFORME_TECNICO_RECONSTRUCCION_RAG_FAE.md) y [`docs/README_RAG_POSTGRESQL.md`](./docs/README_RAG_POSTGRESQL.md).

---

## Guía de contribución (Definición de Listo y de Hecho)

El trabajo se organiza por incrementos según [`idsd.md`](./idsd.md). Toda modificación de código debe responder a una historia aprobada, mantener intactas las ocho invariantes del sistema declaradas en [`spec.md`](./spec.md) y registrar cualquier cambio arquitectónico relevante en un nuevo ADR dentro de [`idsd.md`](./idsd.md).

### Definición de Listo (DoR)

Una historia de usuario solo puede ingresar a desarrollo cuando cumple íntegramente estas condiciones: está redactada en formato «Como… quiero… para…» con responsable asignado; posee criterios de aceptación probables en formato Gherkin (`spec.md` §9); tiene sus dependencias técnicas y de contraparte explícitamente identificadas; y, si muestra información al usuario, cuenta con su pantalla o componente definido por IU/UX respetando WCAG 2.1 AA y mobile-first desde 360 px.

### Definición de Hecho (DoD)

Una historia se considera terminada únicamente cuando cumple todos los criterios siguientes: todos sus criterios de aceptación Gherkin están aprobados; se verifican los requerimientos `RNF`, `PRI` y `COR` aplicables; funciona correctamente en celular (360 px sin desplazamiento horizontal) y en escritorio; la corrida del conjunto de evaluación no empeora respecto de la línea base y **ningún caso rojo deja de clasificarse como rojo**; se confirma la ausencia total de texto de conversaciones en logs y auditoría; si manipula datos personales, supera la revisión contra `PRI-01` a `PRI-13`; su documentación en `README.md` y el estado en la tabla de seguimiento de `idsd.md` quedan actualizados; la entrega cabe dentro de un ciclo de trabajo; y ha sido revisada por otro integrante del equipo.

---

## Política de privacidad resumida

El sistema adopta privacidad por diseño alineada con la **Ley N.° 21.719** (vigente desde el 1 de diciembre de 2026). El modo abierto no solicita cuenta ni almacena conversaciones asociadas a personas. El modo familia opera bajo consentimiento informado expreso y versionado, minimiza estrictamente los datos (sin solicitar ni contemplar en la base de datos nombre, RUT, fecha de nacimiento ni ubicación del NNA), limita la retención del historial propio a 90 días con borrado automático, garantiza los derechos de descarga y eliminación definitiva desde la cuenta e impide que cualquier rol del backoffice —incluida la dupla psicosocial— lea conversaciones identificadas. Los datos utilizados en la cola de revisión y el panel de brechas se anonimizan automáticamente y se agregan bajo un umbral mínimo de 5 consultas. La ubicación para buscar urgencias de salud se solicita únicamente a pedido, se procesa exclusivamente en el navegador y jamás se transmite al servidor.

*Nota jurídica:* las salvaguardas descritas corresponden a especificaciones de diseño técnico y **no reemplazan una revisión jurídica formal** por parte de la Universidad San Sebastián en su calidad de responsable del tratamiento (`S-03`, `PRI-11`).

---

## Licencia

Proyecto académico y de vinculación con el medio desarrollado en la Universidad San Sebastián en colaboración con el Observatorio de Familias de Acogida (Instituto de Estudios para la Familia USS). No existe actualmente un archivo `LICENSE` en el repositorio; la licencia de código fuente y las condiciones de distribución institucional deberán quedar formalizadas por la Universidad San Sebastián antes de la publicación en producción. El corpus bibliográfico conserva las licencias y autorizaciones de cada fuente original registradas en los metadatos (`COR-01`, `COR-06`).
