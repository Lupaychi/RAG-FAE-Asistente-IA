# Desarrollo Dirigido por Intención (IDSD): Decisiones, Trazabilidad y Plan Incremental

**Interpretación adoptada:** En este repositorio, `idsd.md` corresponde al documento de **Desarrollo Dirigido por Intención (*Intent-Driven Software Development*)**: el puente operativo entre la intención del producto ([`intent.md`](./intent.md)) y la especificación técnica y funcional ([`spec.md`](./spec.md)). Reúne los Registros de Decisiones de Arquitectura (ADR), la matriz de trazabilidad, el análisis de brecha frente al prototipo real, el plan por incrementos, la gestión de riesgos, el seguimiento de historias y las preguntas abiertas a la contraparte. Si el equipo o el curso adoptaran una convención distinta para `idsd.md`, prevalecerá la definición del equipo y deberá actualizarse esta cabecera.  
**Versión:** 1.0 · **Estado:** Activo — Fase de consolidación previa al Incremento 0  
**Fecha de referencia del levantamiento:** 27 de octubre de 2026 · **Hito normativo crítico:** 1 de diciembre de 2026 (entrada en vigencia Ley N.° 21.719)  
**Cadena documental:** [`intent.md`](./intent.md) → [`spec.md`](./spec.md) → `idsd.md` (este documento) → [`README.md`](./README.md)

---

## 1. Registros de Decisiones de Arquitectura (ADR)

Ninguna divergencia detectada entre el prototipo actual y el levantamiento formal se resuelve en silencio. Cada decisión clave queda documentada a continuación con su contexto verificado en código, alternativas evaluadas, decisión recomendada, consecuencias y estado de aprobación.

### ADR-01 — Modelo de embeddings: reconciliación del prototipo y migración a `BAAI/bge-m3`

**Estado:** Propuesto (requiere validación de infraestructura `S-08` antes del Incremento 1)  
**Contexto:** La inspección del repositorio reveló una divergencia doble. Por una parte, el prototipo de búsqueda en vivo (`scripts/query_rag.py` y `server_rag.py`) consulta el índice documental de Pinecone usando embeddings integrados de OpenAI `text-embedding-3-small` (1536 dimensiones, similitud coseno). Por otra parte, la inspección de `scripts/pipeline_rag.py` (líneas 359–369) mostró que los 925 vectores almacenados actualmente en PostgreSQL (`sql/insert_vectores_rag_fae.sql`) **no** provienen de `text-embedding-3-small`, sino de `llama-text-embed-v2` vía Pinecone Inference (2048 dimensiones truncadas a 1536 por Matryoshka y normalizadas L2). En contraste, el supuesto `S-08` del levantamiento establece `BAAI/bge-m3` (1024 dimensiones, multilingüe) alojado por el propio proyecto, y `RNF-17` exige intercambiabilidad detrás de una capa de abstracción.  
**Opciones consideradas:** (A) Mantener `text-embedding-3-small` vía API externa (1536 dims), implicando dependencia continua de OpenAI/Pinecone, costo por consulta y revisión contractual `PRI-08`; (B) Migrar íntegramente a `BAAI/bge-m3` (1024 dims) alojado localmente por el proyecto, generando todos los vectores desde un único espacio vectorial para PostgreSQL `pgvector`; (C) Mantener una interfaz abstracta `EmbeddingProvider` que opere inicialmente con el modelo disponible en desarrollo y migre de forma controlada a `BAAI/bge-m3` al confirmar infraestructura `S-08`.  
**Decisión:** Adoptar la **Opción C convergiendo hacia la Opción B (`BAAI/bge-m3`, 1024 dimensiones)** como modelo objetivo oficial del sistema. En el Incremento 0 se implementará la interfaz `EmbeddingProvider` (`RNF-17`) y un script reproducible de revectorización; una vez confirmada la infraestructura de cómputo (`S-08`), se regenerarán los 925+ fragmentos en un único espacio de 1024 dimensiones, actualizando la columna `embedding VECTOR(1024)` y reconstruyendo el índice HNSW.  
**Consecuencias:** Elimina la incoherencia actual entre Pinecone (`text-embedding-3-small`) y PostgreSQL (`llama-text-embed-v2`), elimina costos variables por embedding, fortalece `PRI-08` al no enviar consultas a un proveedor externo de embeddings y exige recalibrar `umbral_similitud_minimo` con el set de evaluación tras revectorizar.

### ADR-02 — Motor vectorial oficial: consolidación en PostgreSQL 17 + `pgvector`

**Estado:** Aceptado (alineado con Solemne II; retiro de Pinecone sujeto a confirmación del equipo)  
**Contexto:** Actualmente el sistema mantiene dos bases vectoriales en paralelo: Pinecone Serverless (donde realmente consulta `server_rag.py`) y PostgreSQL 17 con `pgvector` (donde existe `sql/setup_db.sql` e `insert_vectores_rag_fae.sql`, hoy sin uso desde la aplicación web). Además, el producto final requiere una base relacional PostgreSQL para cuentas, duplas, invitaciones, consentimientos, perfiles, canales, auditoría y métricas.  
**Opciones consideradas:** (A) Mantener sincronización dual Pinecone + PostgreSQL; (B) Consolidar PostgreSQL 17 con `pgvector` (índice HNSW `vector_cosine_ops`) como motor único transaccional y vectorial, retirando Pinecone del camino crítico y dejándolo opcionalmente como adaptador de referencia comparativa detrás de la abstracción de repositorio.  
**Decisión:** **Opción B — PostgreSQL 17 + `pgvector` como único motor vectorial de producción.**  
**Consecuencias:** Permite ejecutar pre-filtrado relacional y JSONB atómico en una sola transacción SQL (excluyendo documentos retirados o derogados y aplicando `HU-37` sin revectorizar), elimina la doble escritura y el riesgo de desincronización, simplifica respaldo y cifrado en reposo (`PRI-10`), y reduce dependencias externas y costos. Para un corpus de 925 a 20.000 fragmentos, `pgvector` con HNSW responde en milisegundos sobradamente por debajo de `RNF-03` y `RNF-15`.

### ADR-03 — Proveedor y modelo de generación LLM frente a `PRI-08` y `RNF-17`

**Estado:** Propuesto (requiere verificación formal de cláusula ZDR para `PRI-08` antes del Incremento 1)  
**Contexto:** El prototipo utiliza Groq API (`https://api.groq.com/openai/v1`) con el modelo open-weights `openai/gpt-oss-120b` vía SDK de OpenAI, logrando baja latencia y buena redacción en español. Sin embargo, `PRI-08` exige que las conversaciones no se utilicen para entrenar modelos y que el proveedor cuente con retención cero o mínima (ZDR), mientras `RNF-17` y `R-09` prohíben depender de un único proveedor.  
**Opciones consideradas:** (A) Continuar con Groq en el plan con política de retención cero (Zero Data Retention) activada y documentada, detrás de la interfaz `LLMProvider`; (B) Migrar a un proveedor empresarial con acuerdo de procesamiento de datos (DPA) institucional USS (por ejemplo, Azure OpenAI / Vertex AI / Bedrock con ZDR contractual); (C) Autoalojar un modelo open-weights en infraestructura USS.  
**Decisión:** Implementar desde el Incremento 0 la capa `LLMProvider` compatible con streaming SSE (`RNF-03`, `RNF-17`) soportando múltiples conectores configurables en `parametros_sistema` (Groq con ZDR verificado para desarrollo y piloto, más conector compatible OpenAI/Vertex/Azure para producción si la USS dispone de convenio institucional con DPA bajo Ley 21.719). En todos los casos se bloquea el uso de cuentas gratuitas sin garantía de no-entrenamiento en producción.  
**Consecuencias:** Mitiga `R-09` (vendor lock-in), habilita control de costos y alertas al 80 % (`RNF-19`, `R-08`) y deja trazabilidad auditable para `PRI-08`.

### ADR-04 — Framework web y arquitectura frontend/backend

**Estado:** Aceptado e implementado en el primer despliegue  
**Contexto:** El prototipo inicial (`server_rag.py`) usaba `http.server.HTTPServer` monohilo y un archivo HTML monolítico con 4 CDNs externos, incompatible con concurrencia (`RNF-15`), streaming (`RNF-03`), carga rápida en 3G (`RNF-04`), autenticación con 2FA (`RNF-12`) y múltiples vistas de backoffice. Además, el equipo adoptó como stack web estándar **React + Node.js + Express + PostgreSQL + Prisma**.  
**Opciones consideradas:** (A) Mantener Python + FastAPI para el servidor web; (B) **Stack unificado JavaScript/TypeScript: React (Vite) en `frontend/`, Node.js + Express en `backend/` con ORM Prisma (`backend/prisma/schema.prisma`) sobre PostgreSQL 17 + `pgvector`**, conservando Python únicamente en `pipeline/` para la ingesta offline del corpus.  
**Decisión:** **Opción B — React (Vite) + Node.js + Express + PostgreSQL + Prisma**, desplegado en Vercel con `api/index.js` (Express en Fluid Compute) y activos compilados en `public/`.  
**Consecuencias:** Unifica el lenguaje del desarrollo full-stack, habilita tipado y migraciones declarativas con Prisma sobre PostgreSQL (`pgvector`), elimina la dependencia de CDNs externos (`RNF-02`, `RNF-04`) y facilita la construcción modular del modo abierto, modo familia y backoffice.

### ADR-05 — Estrategia del clasificador de riesgo (Semáforo pre-RAG)

**Estado:** Aceptado  
**Contexto:** El riesgo `R-02` (caso grave no derivado) es crítico y `RNF-09` exige **cero falsos negativos en rojo**. Además, una conversación puede escalar a rojo a lo largo de varios turnos y el semáforo debe seguir protegiendo incluso si el LLM falla (`RNF-02`).  
**Opciones consideradas:** (A) Clasificar con el mismo prompt del generador RAG (inaceptable: viola la invariante de no tocar el corpus ni el generador ante casos rojo y es vulnerable a prompt injection); (B) Solo reglas por palabras clave (insuficiente ante paráfrasis o relatos indirectos en varios turnos); (C) **Clasificador híbrido en dos capas con sesgo conservador** previo al recuperador.  
**Decisión:** **Opción C.** Capa 1 determinista local (< 15 ms, sin red, normalizada para español de Chile) que detecta señales críticas inmediatas de abuso, maltrato, autolesión, violencia activa y riesgo vital; y Capa 2 contextual multi-turno (clasificador dedicado que analiza la ventana de turnos recientes bajo esquema estructurado estricto). Ante cualquier discrepancia o ambigüedad, rige la regla obligatoria del nivel más alto (`Rojo > Amarillo > Verde`). Si la Capa 2 falla por caída del proveedor externo, la Capa 1 sigue activa y cualquier duda se resuelve de forma conservadora mostrando la tarjeta de ayuda.  
**Consecuencias:** Cumple estrictamente la invariante de aislamiento pre-corpus, resiste `RNF-13` y asegura 0 falsos negativos en el golden set (`RNF-09`), aceptando una tasa acotada de falsos positivos como costo de seguridad deliberado.

### ADR-06 — Autenticación, invitaciones de un solo uso y 2FA del backoffice

**Estado:** Aceptado  
**Contexto:** El sistema diferencia visitantes anónimos, familias invitadas por su dupla (`HU-21`) y tres roles de backoffice con requisitos reforzados (`RNF-10`, `RNF-11`, `RNF-12`).  
**Opciones consideradas:** (A) JWT almacenados en `localStorage` (mayor exposición XSS y revocación compleja tras desvinculación o inactividad); (B) **Sesiones firmadas respaldadas en servidor con cookies `HttpOnly`, `Secure` y `SameSite=Lax` + protección CSRF**, contraseñas con **Argon2id**, tokens de invitación (30 días) y recuperación (60 minutos) almacenados como hashes SHA-256 de un solo uso, y **2FA TOTP (RFC 6238)** obligatorio en backoffice con cierre automático a los 30 minutos de inactividad.  
**Decisión:** **Opción B.**  
**Consecuencias:** Permite revocación inmediata de sesiones ante incidentes (`PRI-12`) o baja de una dupla (`HU-42`), garantiza expiración exacta a los 30 minutos de inactividad en backoffice (`RNF-12`) y elimina el riesgo de robo de tokens mediante scripts en el navegador.

### ADR-07 — Cálculo geográfico y buscador de urgencias exclusivamente en el navegador

**Estado:** Aceptado  
**Contexto:** `HU-54` exige ubicar las tres urgencias de salud más cercanas (SAPU, SAR, SUR u hospital) y canales regionales, mientras `PRI-13` prohíbe de forma absoluta enviar o almacenar coordenadas geográficas del dispositivo en el servidor.  
**Opciones consideradas:** (A) Enviar `lat`/`lon` a un endpoint PostGIS en el servidor (rechazada: viola `PRI-13`); (B) Descargar un catálogo estático cacheable en JSON (comprimido con Brotli/gzip) con los establecimientos de urgencia de la capa pública Minsal y polígonos simplificados de regiones y comunas de Chile, ejecutando *point-in-polygon* y distancia Haversine 100 % en JavaScript dentro del navegador.  
**Decisión:** **Opción B.** La geolocalización (`navigator.geolocation`) solo se invoca tras clic explícito en «Ver canales de mi zona» o «Ver ayuda cercana», se computa en memoria del navegador, se construye el enlace «Cómo llegar» usando únicamente la dirección textual del establecimiento destino y la coordenada se descarta inmediatamente de la memoria.  
**Consecuencias:** Garantiza verificabilidad auditable de `PRI-13` inspeccionando el tráfico de red, permite operar incluso con conectividad degradada tras cachear el catálogo y exige que el curador actualice periódicamente la capa Minsal desde el backoffice (`HU-39`, `S-11`).

### ADR-08 — Alineación de taxonomía `CAT-01`–`CAT-05` y saneamiento del corpus

**Estado:** Aceptado (a ejecutar en Incremento 0)  
**Contexto:** La auditoría del repositorio arrojó cuatro brechas concretas sobre el corpus de 925 fragmentos: (1) leve diferencia de nombres en `CAT-03` y `CAT-04` respecto de la Solemne II; (2) ausencia en `metadata_json` de `pais`, `nivel_prioridad` (`COR-04`), `vigencia` (`vigente`/`diferida`/`derogada`, `HU-04`) y `fecha_ingesta` (`COR-06`); (3) **seis fragmentos vectorizados** (`EXT-01_s003_c003`, `EXT-02_s003_c003`, `EXT-04_s018_c018`, `EXT-04_s019_c019`, `EXT-04_s020_c020`, `EXT-04_s022_c022`) y el prompt de `scripts/query_rag.py` (línea 145) contienen menciones explícitas a líneas telefónicas de apoyo (Fonoinfancia `800 200 818`, Fono Familia Carabineros y Salud Responde), contraviniendo `COR-10`; y (4) ausencia de las cuatro obras obligatorias completas de `COR-05`.  
**Opciones consideradas:** (A) Mantener los fragmentos actuales tal cual y solo filtrar en el prompt (insuficiente: viola `COR-10`); (B) Adoptar los nombres oficiales de la Solemne II (`CAT-03`: «Transiciones y adopción»; `CAT-04`: «Preparación previa y formación»), enriquecer el 100 % de los documentos con los campos faltantes de `COR-06`, ejecutar un pase de saneamiento `COR-10` que remueva bloques con teléfonos de emergencia/apoyo de los fragmentos vectorizados y del prompt del LLM, y gestionar con el Observatorio la entrega de las obras `COR-05` (`S-05`).  
**Decisión:** **Opción B.**  
**Consecuencias:** Deja el corpus 100 % alineado con `COR-01` a `COR-11`, elimina contradicciones taxonómicas y asegura que ningún teléfono de emergencia pueda originarse en la base documental.

### ADR-09 — Partición geográfica por región y enlaces de destino Google Maps sin coordenadas del usuario (`HU-55`, `PRI-13`, `RNF-04`)

**Estado:** Aceptado (Incremento v2)  
**Contexto:** Ampliar el buscador local a un radio configurable de 2 km incluyendo establecimientos de salud (MINSAL), comisarías de Carabineros, cuarteles PDI y OPD implica miles de puntos en todo Chile. Descargar un JSON nacional monolítico excedería el presupuesto de carga en 3G (`RNF-04` < 5 s), mientras que consultar un servidor con `lat/lon` violaría `PRI-13`. Además, el equipo solicitó facilitar la navegación con Google Maps.  
**Opciones consideradas:** (A) Archivo nacional único (lento en 3G); (B) Endpoint con coordenadas del usuario (rechazado por `PRI-13`); (C) **Archivos JSON estáticos particionados por región** (`public/data/establecimientos/<slug_region>.json` + `regiones_index.json` ligero con cajas envolventes de cada región, servidos con compresión Brotli/gzip), más botón «Cómo llegar» mediante deep link de Google Maps (`https://www.google.com/maps/dir/?api=1&destination=LAT,LON` o dirección textual) enviando **solo el destino** y jamás el origen.  
**Decisión:** **Opción C.** El navegador descarga primero el índice liviano de regiones (< 3 KB), infiere localmente la región a partir de la coordenada en memoria (o usa la región elegida manualmente por la persona) y descarga únicamente el JSON de esa región. El servidor conoce a lo sumo una región solicitada y jamás recibe coordenadas. Las distancias se calculan con Haversine en cliente y la coordenada del dispositivo se descarta de memoria al renderizar.  
**Consecuencias:** Carga < 50 KB por región en 3G (`RNF-04`), cumplimiento auditable de `PRI-13` (0 coordenadas en tráfico HTTP), navegación familiar vía Google Maps sin exponer origen ni pagar API key de Directions, y actualización reproducible vía `scripts/build_establecimientos.py` + curador en backoffice.

### ADR-10 — Almacenamiento de conversaciones: familias cifradas a 90 días vs. invitado efímero en `sessionStorage`

**Estado:** Aceptado (Incremento v2 — requiere confirmación de equipo si se prefiere memoria volátil pura en invitado)  
**Contexto:** El equipo pidió guardar conversaciones (`HU-24`, `HU-25`), pero el levantamiento exige privacidad estricta: el modo abierto (invitado) no tiene cuenta ni debe persistirse en el servidor (`HU-20`, `PRI-05`), y la administración no tiene historial ni puede leer conversaciones ajenas (`PRI-09`).  
**Opciones consideradas:** (A) Persistir conversaciones de invitado en servidor por cookie anónima (rechazada: contradice `PRI-05` y `HU-20`); (B) Guardar conversaciones de invitado solo en estado React en memoria (se pierden al recargar); (C) **Modo familia cifrado en reposo (AES-256-GCM en capa de aplicación + PostgreSQL) con retención configurable de 90 días y purga automática; modo invitado almacenado exclusivamente en `sessionStorage` del navegador** (nunca enviado ni persistido en DB, se borra automáticamente al cerrar la pestaña o al pulsar «Borrar conversación»); cuentas de administración sin historial de asistente.  
**Decisión:** **Opción C.**  
**Consecuencias:** Permite al invitado releer su charla si recarga accidentalmente la pestaña sin violar `PRI-05`, garantiza cifrado en reposo y aislamiento estricto por `cuenta_id` para familias (`PRI-10`, `PRI-09`), y habilita exportación JSON + borrado total + purga automática al día 90.

### ADR-11 — Interpretación del acceso «Administración» en la pantalla de inicio de sesión (`HU-58`)

**Estado:** Propuesto (validar nomenclatura con el equipo y Observatorio — `S-12`)  
**Contexto:** El Incremento v2 solicita tres entradas claras en la pantalla de acceso: **Invitado**, **Familia** y **Administración**. El levantamiento define tres roles distintos de backoffice: `dupla`, `curador` y `admin_tecnico` con una matriz estricta de permisos (`RNF-11`).  
**Opciones consideradas:** (A) Mostrar cinco botones en el login (excesiva fricción visual); (B) **Unificar la puerta de entrada visual bajo «Administración»** y, tras autenticar correo + contraseña + 2FA TOTP obligatorio (`RNF-12`), dirigir automáticamente al panel correspondiente según el rol asignado en base de datos (`dupla`, `curador` o `admin_tecnico`), aplicando estrictamente la matriz RBAC en cada endpoint.  
**Decisión:** **Opción B.**  
**Consecuencias:** Mantiene la pantalla de acceso simple (3 entradas claras, con «Invitado» como opción más visible para `HU-16`) sin debilitar el principio de mínimo privilegio (`RNF-11`) ni mezclar capacidades entre dupla, curador y administrador técnico.

### ADR-12 — Mecanismo de sesión, rotación, 2FA y protección contra fuerza bruta (`HU-58`, `RNF-10`, `RNF-12`, `RNF-14`)

**Estado:** Aceptado (Incremento v2, extiende `ADR-06`)  
**Contexto:** Se requiere autenticación diferenciada sin exponer tokens a XSS, bloqueo ante fuerza bruta, recuperación de contraseña de un solo uso (60 min), 2FA obligatorio y cierre tras 30 min de inactividad en backoffice.  
**Opciones consideradas:** (A) JWT stateless en `localStorage` (rechazada por exposición XSS y dificultad de revocación por inactividad); (B) **Cookies firmadas `HttpOnly`, `Secure` (en producción HTTPS) y `SameSite=Lax` respaldadas por la tabla `sesiones` (hashes SHA-256), con rotación de identificador tras login y tras completar 2FA, token CSRF en cabeceras mutantes, contraseñas con `scrypt`/Argon2id (`crypto.scrypt` con salt aleatorio por usuario como estándar nativo sin binarios frágiles en Windows/Vercel), bloqueo temporal tras 5 intentos fallidos y timeout de 30 min en backoffice.**  
**Decisión:** **Opción B.**  
**Consecuencias:** Revocación inmediata en servidor ante logout, baja de cuenta o timeout de 30 min; cero exposición de tokens a JavaScript; operación portable tanto en Windows/Arch local como en Vercel Functions.

### ADR-13 — Método de extracción anónima de palabras clave y nube de preguntas (`HU-60`, `HU-61`, `PRI-06`, `PRI-07`)

**Estado:** Aceptado (Incremento v2)  
**Contexto:** El backoffice debe mostrar una nube de preguntas para curador y administrador técnico sin leer conversaciones ni almacenar texto completo, operando sobre consultas verdes y amarillas (nunca rojas) y respetando el umbral mínimo de 5 consultas (`PRI-07`).  
**Opciones consideradas:** (A) Invocar un LLM por cada consulta para etiquetar temas (costo extra, latencia y riesgo de enviar PII si falla el filtro); (B) spaCy `es_core_news_md` en microservicio Python aparte (peso > 150 MB, incompatible con despliegue serverless liviano en Vercel); (C) **Pipeline determinista local en Node.js (sin red ni costo LLM)** en cuatro fases: (1) remoción estricta de PII chileno (RUT, teléfonos `+56`, correos, direcciones y nombres tras marcadores); (2) normalización Unicode/minúsculas + eliminación de *stopwords* en español de Chile; (3) lematización ligera por reglas morfológicas + diccionario de dominio FAE (ej. `pataletas` → `pataleta`, `berrinches` → `pataleta`, `acogiendo` → `acogimiento`, `requisitos` → `requisito`) y detección de bigramas frecuentes del dominio (`familia de acogida`, `dupla psicosocial`, `manejo emocional`, `historia de vida`); (4) persistencia exclusivamente agregada en `palabras_clave_agregadas`.  
**Decisión:** **Opción C** (evaluada sobre una muestra del set de evaluación en el Paso 7).  
**Consecuencias:** Latencia < 5 ms por consulta, 100 % reproducible y auditable, cero dependencia de servicios externos, imposibilidad estructural de filtrar texto completo o consultas rojas, y soporte nativo para despliegue en Vercel y servidores locales.

### ADR-14 — Política de caché sin conexión (Service Worker) para ayuda cercana y contenidos de emergencia (`HU-55`, `HU-57`, `RNF-02`, `RNF-04`)

**Estado:** Aceptado (Incremento v2)  
**Contexto:** En sectores rurales con señal intermitente (persona Rosa, Ñuble) o ante caída del proveedor de IA, la pantalla de emergencia y el listado de establecimientos cercanos ya descargado deben seguir operando sin conexión.  
**Opciones consideradas:** (A) Sin Service Worker (falla al perder señal); (B) **Service Worker ligero (`public/sw.js`) con estrategia *Cache-First con revalidación en segundo plano*** exclusivamente para activos estáticos de la app, `contenidos_emergencia.json` (canales verificados y guiones fijos) y los archivos JSON regionales `public/data/establecimientos/*.json` que el navegador ya descargó; **nunca** cachea respuestas de `/api/query`, sesiones ni conversaciones privadas (`Cache-Control: no-store`).  
**Decisión:** **Opción B.**  
**Consecuencias:** Garantiza que la emergencia y los establecimientos de la región sigan disponibles incluso sin internet (`RNF-02`), sin arriesgar filtración de conversaciones ni datos de sesión en la caché compartida del navegador.

---

## 2. Matriz de trazabilidad (de la necesidad a la ejecución)

La tabla vincula cada necesidad surgida del levantamiento con la contraparte hacia su sustento en [`intent.md`](./intent.md), las épicas e historias de [`spec.md`](./spec.md), los requerimientos aplicables y el incremento de entrega.

| Necesidad levantada con la contraparte | Referencia en `intent.md` | Épicas e Historias (`spec.md`) | Requerimientos clave | Incremento |
|---|---|---|---|---|
| Falta de orientación en crisis de madrugada y fines de semana (2–4 AM) | §1 Problema, §2 Visión, §3 (Carolina) | `E1` (`HU-01`–`HU-05`, `HU-07`) | `RNF-01`, `RNF-03`, `RNF-08`, `COR-03` | Inc. 1 |
| Diversidad territorial, baja alfabetización digital y conectividad rural | §1 Problema, §3 (Rosa), §5 Principios | `E7` (`HU-32`–`HU-35`) | `RNF-04`, `RNF-05`, `RNF-06`, `RNF-07` | Inc. 6 |
| Detección de delitos, abuso, maltrato, violencia o sobrecarga severa del cuidador | §2 Objetivos, §5 Principios | `E2` (`HU-08`–`HU-11`), `E3` (`HU-12`–`HU-15`) | `RNF-02`, `RNF-09`, `COR-10`, `R-02` | Inc. 1 y 4 |
| Edad variable de los NNA y momentos distintos del acogimiento (sin culpa tras 18 meses) | §1 Problema, §2 Diferenciadores, §5 | `E6` (`HU-27`–`HU-31`) | `PRI-01`, `PRI-02`, `S-07`, `S-10` | Inc. 5 |
| Respuestas visuales comprensibles sin imágenes inventadas por IA | §2 Diferenciadores, §5 Principios | `E7` (`HU-32`, `HU-35`), `E8` (`HU-41`) | `RNF-06`, `S-09` | Inc. 6 y 7 |
| Beneficios, normativa vigente/diferida, captación y apoyo posterior al egreso | §1 Problema, §3 (Javier), §5 | `E1` (`HU-04`), `E4` (`HU-16`–`HU-20`), `E5` (`HU-26`), `E6` (`HU-31`) | `CAT-01`, `CAT-03`, `CAT-04`, `COR-06` | Inc. 1, 2 y 5 |
| Inicio de sesión controlado por duplas, privacidad Ley 21.719 y gestión backoffice | §3 (Daniela, María), §5 Privacidad | `E5` (`HU-21`–`HU-26`), `E8` (`HU-36`–`HU-41`), `E9` (`HU-42`–`HU-45`), `E10` (`HU-46`–`HU-50`) | `PRI-01`–`PRI-12`, `RNF-10`–`RNF-12`, `RNF-16`, `RNF-18` | Inc. 3, 7 y 8 |
| Ubicación de urgencias de salud cercanas y programas FAE sin exponer ubicación | §5 Privacidad, §7 (`S-11`) | `E2` (`HU-54`), `E4` (`HU-18`), `E8` (`HU-39`) | `PRI-13`, `RNF-02`, `S-11` | Inc. 2, 6 y 7 |
| Visibilidad agregada y anónima de brechas temáticas para el Observatorio | §1 Problema, §2 Objetivos, §3 (María) | `E11` (`HU-51`–`HU-53`), `E1` (`HU-03`, `HU-07`) | `PRI-06`, `PRI-07`, `PRI-09` | Inc. 9 |
| Evitar alucinaciones, prompt injection, sobrecostos y dependencia de proveedor | §4 Metas, §5 Principios | `E10` (`HU-48`–`HU-50`) | `RNF-08`, `RNF-13`, `RNF-14`, `RNF-17`, `RNF-19`, `R-01`, `R-07`–`R-09` | Inc. 0, 8 y 10 |

---

## 3. Análisis de brecha frente al prototipo actual

El análisis siguiente refleja el estado real verificado mediante inspección directa de los archivos del repositorio `d:\Documentos\Universidad\BDD_FAE\`.

| Componente del levantamiento | Estado en el prototipo | Acción requerida |
|---|---|---|
| **Corpus deduplicado 5 categorías (`CAT-01`–`CAT-05`)** | **Existe** (925 chunks, 0 duplicados, 100 % con encabezado `COR-07`) | Alinear nombres `CAT-03`/`CAT-04` (`ADR-08`), completar `pais`/`nivel_prioridad`/`vigencia`/`fecha_ingesta` (`COR-06`), sanear 6 chunks con teléfonos (`COR-10`) e incorporar obras `COR-05` (`S-05`). |
| **Base vectorial PostgreSQL 17 + `pgvector` (HNSW)** | **Parcial** (`sql/setup_db.sql` e `insert_vectores_rag_fae.sql` existen, pero usan vectores `llama-text-embed-v2` 1536d y no son consultados por `server_rag.py`) | Conectar el recuperador directamente a `pgvector` (`ADR-02`), migrar esquema relacional completo y unificar embeddings en `BAAI/bge-m3` 1024d (`ADR-01`). |
| **Pipeline de recuperación y generación con citas** | **Parcial** (`query_rag.py` consulta Pinecone y genera con Groq citando fuentes, pero sin umbral de similitud, sin desempate `COR-04`, sin advertencia de vigencia `HU-04`, sin historial multi-turno y sin streaming) | Incorporar abstracción `RNF-17`, streaming SSE (`RNF-03`), umbral configurable (`HU-03`), desempate `COR-04`, advertencia `HU-04` y limpieza del prompt (`COR-10`, `RNF-13`). |
| **Estructura del repositorio y gestión de secretos** | **Parcial** (sin `.git`/`.gitignore`, `.env` duplicado en raíz y `scripts/`, `server_rag.py` duplicado, contraseña fallback `"1234"` en `pipeline_rag.py`, rutas relativas apuntando a `scripts/`) | Consolidar estructura en Incremento 0, agregar `.gitignore`, eliminar secretos/fallbacks y centralizar configuración por entorno. |
| **Semáforo de derivación y canales configurables (`E2`)** | **Ausente** (el prototipo solo muestra Fonoinfancia fijo en una barra lateral oculta en móvil) | Construir clasificador híbrido pre-RAG (`ADR-05`), tabla `canales_derivacion`, botón persistente de ayuda (`HU-10`) y respaldo offline (`RNF-02`). |
| **Servidor web y frontend responsive accesible** | **Parcial** (`server_rag.py` usa `http.server` síncrono y `mvp_agente_rag_fae.html` depende de 4 CDNs externos, sin WCAG AA ni 360px completo) | Migrar a FastAPI + Uvicorn (`ADR-04`) y frontend modular sin CDNs con sello USS, mobile-first 360 px y WCAG 2.1 AA (`RNF-04`–`RNF-06`). |
| **Modo abierto completo y captación (`E4`)** | **Ausente** (solo chat simple sin ruta de postulación, buscador FAE, testimonios, borrado ni rate limit) | Implementar `HU-16` a `HU-20` con rate limiting y anti-bots (`RNF-14`). |
| **Cuentas, invitaciones, consentimiento e historial (`E5`, `E9`)** | **Ausente** | Implementar ciclo de vida completo de cuentas, Argon2id, 2FA backoffice, consentimiento versionado, historial 90 días y derechos `PRI-04` (`ADR-06`). |
| **Puente a la dupla (`E3`)** | **Ausente** | Implementar generador de resumen ≤ 120 palabras despersonalizado y acciones de copiar / WhatsApp / correo sin envío automático (`HU-12`–`HU-15`). |
| **Acompañamiento por etapa y línea de tiempo (`E6`)** | **Ausente** | Implementar perfil opcional de 3 preguntas (`PRI-01`/`PRI-02`), línea de tiempo sin alertas tras 18 meses (`HU-29`), ajuste de respuestas y apoyo post-egreso (`HU-27`–`HU-31`). |
| **Respuestas visuales, voz y geolocalización local (`E7`, `HU-54`)** | **Ausente** | Implementar tarjetas de hasta 6 pasos con citas, glosario, Web Speech API, infografías curadas y cálculo local de urgencias Minsal (`ADR-07`, `PRI-13`). |
| **Backoffice de contenido, administración y brechas (`E8`, `E10`, `E11`)** | **Ausente** | Construir paneles separados por rol con RBAC verificado (`RNF-11`), ingesta en caliente, auditoría inmutable, evaluación continua y panel de brechas con umbral ≥ 5 (`PRI-07`). |
| **Set de evaluación y pruebas automatizadas** | **Parcial** (existen 15 consultas en `reporte_fase6_validacion_embeddings.json`, sin casos rojo, sin pruebas adversarias ni suite `pytest`/Playwright) | Construir golden set ≥ 60 casos (incluyendo casos rojo y prompt injection) y suite automatizada completa (`spec.md` §11). |

---

## 4. Plan de implementación por incrementos

El desarrollo se ejecuta de manera estrictamente incremental, un incremento a la vez, respetando la Definición de Listo y la Definición de Hecho. Ningún incremento puede cerrarse si empeora el set de evaluación o introduce un falso negativo en casos rojo.

| Inc. | Objetivo principal | Historias y requisitos | Dependencias | Criterios de salida y pruebas obligatorias |
|---|---|---|---|---|
| **Inc. 0** | **Consolidación del repositorio, configuración y auditoría del corpus:** unificar estructura de carpetas, `.gitignore`, carga de secretos sin fallbacks, abstracción `EmbeddingProvider`/`LLMProvider` (`RNF-17`), saneamiento `COR-10` de los 6 chunks, completado `COR-06`, migración base a FastAPI + `pgvector` único (`ADR-01`–`ADR-04`, `ADR-08`). | Base técnica para todas las HU · `RNF-17`, `RNF-20`, `COR-01`–`COR-11`, `PRI-08` | Aprobación de `ADR-01` a `ADR-04` y `ADR-08` | `pytest` de contratos `EmbeddingProvider`/`LLMProvider`; 0 menciones de teléfonos de emergencia en `vectores_rag_fae`; 100 % de `COR-06` y `COR-07` validados en SQL; `/api/v1/health` operativo en Windows y Arch Linux. |
| **Inc. 1** | **Núcleo seguro RAG + Semáforo:** implementar clasificador híbrido pre-RAG (`ADR-05`), tarjeta de canales desde DB con respaldo offline (131 y 133 primero), botón de ayuda persistente, streaming SSE, citas obligatorias, advertencia de vigencia, contexto multi-turno, umbral de similitud, respuesta honesta y calificación; primer golden set con casos rojo. | `E1` (`HU-01`–`HU-05`, `HU-07`), `E2` (`HU-08`–`HU-11`) · `RNF-02`, `RNF-03`, `RNF-08`, `RNF-09`, `RNF-13`, `RNF-18` | Inc. 0 y canales base validados (`S-06`) | 0 falsos negativos en casos rojo del golden set (`RNF-09`); 100 % de respuestas con cita o falta de evidencia (`RNF-08`); prueba de caída del LLM manteniendo canales (`RNF-02`); prueba de logs sin texto de chat (`RNF-18`); p95 primer token < 3 s. |
| **Inc. 2** | **Modo abierto completo y captación:** habilitar uso sin registro, temas sugeridos, ruta «Quiero ser familia de acogida», buscador de programas FAE por región, testimonios autorizados, borrado en un toque, rate limiting y anti-bots. | `E1` (`HU-06`), `E4` (`HU-16`–`HU-20`) · `RNF-14`, `PRI-05` | Inc. 1 | Pruebas E2E en 360 px y escritorio; verificación de 0 filas guardadas en DB tras chatear en modo abierto (`PRI-05`); prueba de HTTP 429 ante ráfaga (`RNF-14`). |
| **Inc. 3** | **Cuentas, invitaciones, consentimiento, historial y gestión de duplas:** implementar ciclo de vida completo de cuentas familia, invitaciones de un solo uso con etiqueta, consentimiento versionado, recuperación 60 min, historial 90 días con purga automática, descarga y borrado de datos, y gestión de duplas con 2FA. | `E5` (`HU-21`–`HU-26`), `E9` (`HU-42`–`HU-45`) · `RNF-10`, `RNF-11`, `RNF-12`, `PRI-01`–`PRI-05`, `PRI-09` | Inc. 2 y confirmación `S-02`, `S-03` | Suite automática de matriz de permisos (5 roles × 15 capacidades, `RNF-11`); prueba de 2FA y expiración 30 min; verificación de esquema sin columnas `PRI-01`; pruebas de descarga JSON y borrado definitivo (`HU-25`). |
| **Inc. 4** | **Puente a la dupla:** implementar generador de resumen editable ≤ 120 palabras con filtro PII, vista de contacto/horario de la dupla y acciones de copiar / WhatsApp / correo desde el dispositivo del usuario (en modo familia y modo abierto). | `E3` (`HU-12`–`HU-15`) · `PRI-06`, `PRI-09` | Inc. 3 | Pruebas unitarias de límite ≤ 120 palabras y remoción de PII; prueba E2E verificando que el servidor nunca despacha mensajes automáticos (`HU-13`). |
| **Inc. 5** | **Acompañamiento por etapa:** implementar perfil opcional de 3 preguntas, personalización de recuperación y generación según tramo y tipo de acogimiento, línea de tiempo respetuosa (> 18 meses sin alertas), sugerencias por etapa y modo post-egreso. | `E6` (`HU-27`–`HU-31`) · `PRI-01`, `PRI-02`, `S-07`, `S-10` | Inc. 3 | Pruebas E2E verificando personalización por tramo `0-2`..`12-17` y ausencia total de alertas de incumplimiento al superar 18 meses (`HU-29`). |
| **Inc. 6** | **Respuestas visuales, accesibilidad y urgencias cercanas locales:** implementar tarjetas de pasos (máx. 6 con cita), glosario desplegable, síntesis/dictado de voz, infografías curadas, control de tamaño de letra, optimización 3G y cálculo geográfico local de urgencias Minsal. | `E7` (`HU-32`–`HU-35`), `E2` (`HU-54`) · `RNF-04`, `RNF-05`, `RNF-06`, `RNF-07`, `PRI-13`, `S-09`, `S-11` | Inc. 1, 2 y catálogo Minsal (`S-11`) | Auditoría `axe-core` WCAG 2.1 AA (0 errores críticos/serios); Lighthouse 3G < 5 s (`RNF-04`); interceptor de red Playwright verificando 0 coordenadas enviadas al servidor (`PRI-13`); Fernández Huerta ≥ 70 (`RNF-07`). |
| **Inc. 7** | **Backoffice de contenido, canales e ingesta en caliente:** construir panel del curador para cargar documentos con metadatos `COR-06`, editar categoría/prioridad/vigencia sin revectorizar, retirar/reemplazar, gestionar canales/capa Minsal, revisar cola anonimizada y administrar infografías/testimonios. | `E8` (`HU-36`–`HU-41`) · `RNF-16`, `PRI-06`, `PRI-09`, `COR-01`–`COR-11` | Inc. 3 y 6 | Pruebas E2E de carga con rechazo ante metadato faltante o teléfono `COR-10`; verificación de cambio de vigencia inmediato sin revectorizar (`HU-37`); prueba de anonimización en cola (`HU-40`). |
| **Inc. 8** | **Administración técnica, auditoría y evaluación continua:** construir panel del administrador técnico para usuarios/roles/2FA, auditoría inmutable, parámetros sin despliegue, corridas del set de evaluación y monitoreo de disponibilidad y presupuesto (alerta 80 %). | `E10` (`HU-46`–`HU-50`) · `RNF-01`, `RNF-12`, `RNF-16`, `RNF-18`, `RNF-19` | Inc. 3 y 7 | Prueba de trigger de inmutabilidad en `auditoria_inmutable`; corrida automatizada de `HU-49` con métricas históricas; simulación de alerta al 80 % de presupuesto (`RNF-19`). |
| **Inc. 9** | **Panel de brechas y exportaciones anónimas:** construir agregación de temas consultados y clústeres semánticos de preguntas sin respuesta aplicando estrictamente umbral mínimo de 5 y exportación CSV anónima. | `E11` (`HU-51`–`HU-53`) · `PRI-06`, `PRI-07`, `PRI-09` | Inc. 7 y 8 | Pruebas de integración verificando supresión de grupos con n < 5 en vistas y CSV (`PRI-07`) y 0 PII en exportaciones (`PRI-06`). |
| **Inc. 10** | **Endurecimiento y salida a producción (antes del 1 de diciembre de 2026):** batería adversaria prompt injection (≥ 20 casos), prueba de carga con 50 usuarios concurrentes, revisión OWASP Top 10, cifrado en reposo y respaldos, runbook de incidentes (`PRI-12`), verificación jurídica final Ley 21.719 y checklist de liberación. | Cierre transversal de `RNF-01`–`RNF-20` y `PRI-01`–`PRI-13` | Inc. 0 a 9 completos | 0 vulnerabilidades altas/críticas OWASP; 50 sesiones concurrentes cumpliendo `RNF-03`; 0 fugas en pruebas adversarias `RNF-13`; 0 FN rojo; checklist firmado antes del 01-12-2026. |

---

## 5. Gestión de riesgos y mitigaciones

Se integran los nueve riesgos del levantamiento oficial (`R-01` a `R-09`) junto con cuatro riesgos técnicos específicos detectados durante la inspección del repositorio (`R-10` a `R-13`).

| ID | Riesgo | Impacto | Mitigación incorporada en arquitectura y plan |
|---|---|---|---|
| **R-01** | Alucinación del modelo de lenguaje | Alto | Generación condicionada estrictamente a fragmentos recuperados, cita obligatoria, umbral mínimo de similitud, respuesta honesta sin evidencia (`HU-03`) y evaluación continua (`HU-49`). |
| **R-02** | Caso grave no derivado (falso negativo en rojo) | **Crítico** | Clasificador híbrido previo al corpus (`ADR-05`), política de escalada multi-turno, regla del nivel más alto, botón de ayuda persistente offline (`HU-10`, `RNF-02`) y compuerta de 0 FN rojo (`RNF-09`). |
| **R-03** | Corpus sin cobertura práctica suficiente de crianza cotidiana | Alto | Refuerzo ya iniciado en `CAT-04` (161 fragmentos), incorporación pendiente de obras `COR-05` (`S-05`) y monitoreo continuo vía panel de brechas (`E11`). |
| **R-04** | Exposición de datos sensibles de familias o NNA | **Crítico** | Privacidad estructural sin columnas para datos del NNA (`PRI-01`), anonimización automática (`PRI-06`), umbral mínimo 5 (`PRI-07`), separación total del backoffice (`PRI-09`), TLS y cifrado en reposo (`PRI-10`), revisión OWASP y validación jurídica Ley 21.719. |
| **R-05** | Baja adopción por fricción de registro o complejidad técnica | Medio-Alto | Modo abierto sin cuenta (`E4`), activación en pocos pasos por invitación (`HU-21`), perfil de solo 3 preguntas opcionales (`HU-27`), tarjetas visuales y voz (`E7`). |
| **R-06** | Desactualización de normativa chilena o canales de ayuda | Alto | Metadatos de vigencia editables sin revectorizar (`HU-37`), advertencia automática de vigencia diferida/derogada (`HU-04`) y gestión directa de canales desde backoffice (`HU-39`). |
| **R-07** | Ataques de *prompt injection* (directos o vía documentos) | Alto | Semáforo ejecutado antes del LLM con capa determinista, delimitación estricta de evidencia en el prompt, validación en ingesta y batería adversaria obligatoria (`RNF-13`). |
| **R-08** | Sobrecosto del proveedor de modelos LLM | Medio | Embeddings autoalojados (`S-08`), rate limiting y anti-bots en modo abierto (`RNF-14`), límite mensual configurable con alerta automática al 80 % (`RNF-19`, `HU-50`). |
| **R-09** | Dependencia de un único proveedor de IA (vendor lock-in) | Medio | Capa de abstracción `EmbeddingProvider` y `LLMProvider` configurable sin desplegar código (`RNF-17`, `ADR-01`, `ADR-03`). |
| **R-10** | *(Detectado en repo)* Espacios vectoriales desalineados entre Pinecone (`text-embedding-3-small`) y PostgreSQL (`llama-text-embed-v2`) | Alto | Unificación obligatoria en `pgvector` con un único modelo de embeddings y revectorización reproducible en Incremento 0 (`ADR-01`, `ADR-02`). |
| **R-11** | *(Detectado en repo)* Exposición accidental de claves `.env` al inicializar Git (sin `.gitignore` y con `.env` duplicado en `scripts/` + fallback `"1234"`) | **Crítico** | Creación inmediata de `.gitignore`, rotación preventiva de llaves actuales en `.env` si se compartieron, eliminación de fallbacks de contraseña en `pipeline_rag.py` y consolidación en un único `.env` local en Incremento 0. |
| **R-12** | *(Detectado en repo)* Dependencia de 4 CDNs externos en `mvp_agente_rag_fae.html` (viola `RNF-02` y degrada `RNF-04` en 3G) | Medio-Alto | Compilación y servicio local de todos los estilos, íconos y vistas críticas en el nuevo frontend (`ADR-04`). |
| **R-13** | *(Detectado en repo)* Presencia de teléfonos de apoyo en 6 chunks del corpus y en el prompt de `query_rag.py` (viola `COR-10`) | Alto | Saneamiento explícito del corpus y del prompt en Incremento 0 y validador automático en ingesta `HU-36` (`ADR-08`). |

---

## 6. Seguimiento de historias de usuario (`HU-01` a `HU-54`)

Estados válidos: `pendiente`, `en curso`, `hecha`, `verificada`. Ninguna historia del prototipo puede marcarse como `hecha` o `verificada` mientras no satisfaga la Definición de Hecho completa (`spec.md` §9 y §11). Las notas indican cuando el prototipo actual ofrece un avance parcial de partida.

| Historia | Épica | Incremento | Estado | Observación respecto del estado actual del repositorio |
|---|---|---|---|---|
| **HU-01** | E1 | Inc. 1 | `pendiente` | Prototipo responde en texto sin streaming ni semáforo previo. |
| **HU-02** | E1 | Inc. 1 | `pendiente` | Prototipo muestra citas de Pinecone; falta integrar `pgvector` y vigencia. |
| **HU-03** | E1 | Inc. 1 | `pendiente` | Prototipo carece de umbral mínimo de similitud y registro de brecha. |
| **HU-04** | E1 | Inc. 1 / 7 | `pendiente` | Falta campo `vigencia` en metadatos del corpus (`COR-06`). |
| **HU-05** | E1 | Inc. 1 | `pendiente` | `server_rag.py` actual es sin estado (un solo turno por consulta). |
| **HU-06** | E1 | Inc. 2 | `pendiente` | Prototipo tiene 5 botones rápidos en escritorio (ocultos en móvil). |
| **HU-07** | E1 | Inc. 1 / 7 | `pendiente` | No existe en el prototipo actual. |
| **HU-08** | E2 | Inc. 1 | `pendiente` | No existe clasificador rojo pre-corpus en el prototipo. |
| **HU-09** | E2 | Inc. 1 | `pendiente` | No existe clasificación amarilla ni banner de dupla. |
| **HU-10** | E2 | Inc. 1 | `pendiente` | Falta botón persistente global con 131 y 133 y respaldo offline. |
| **HU-11** | E2 | Inc. 1 | `pendiente` | Falta aviso formal de límites en la interfaz. |
| **HU-12** | E3 | Inc. 4 | `pendiente` | No existe en el prototipo actual. |
| **HU-13** | E3 | Inc. 4 | `pendiente` | No existe en el prototipo actual. |
| **HU-14** | E3 | Inc. 4 | `pendiente` | No existe en el prototipo actual. |
| **HU-15** | E3 | Inc. 4 | `pendiente` | No existe en el prototipo actual. |
| **HU-16** | E4 | Inc. 2 | `pendiente` | Chat actual no tiene cuenta pero carece de rate limit y anti-bots. |
| **HU-17** | E4 | Inc. 2 | `pendiente` | No existe ruta «Quiero ser familia de acogida». |
| **HU-18** | E4 | Inc. 2 | `pendiente` | No existe buscador de programas FAE por región. |
| **HU-19** | E4 | Inc. 2 / 7 | `pendiente` | No existe módulo de testimonios (requiere `S-09`). |
| **HU-20** | E4 | Inc. 2 | `pendiente` | Falta botón de borrado inmediato de conversación efímera. |
| **HU-21** | E5 | Inc. 3 | `pendiente` | No existe sistema de cuentas ni invitaciones. |
| **HU-22** | E5 | Inc. 3 | `pendiente` | No existe consentimiento informado versionado. |
| **HU-23** | E5 | Inc. 3 | `pendiente` | No existe autenticación ni recuperación de contraseña. |
| **HU-24** | E5 | Inc. 3 | `pendiente` | No existe persistencia de historial ni purga a 90 días. |
| **HU-25** | E5 | Inc. 3 | `pendiente` | No existe exportación ni borrado de datos del titular. |
| **HU-26** | E5 | Inc. 3 / 5 | `pendiente` | No existe flujo de desvinculación conservando cuenta. |
| **HU-27** | E6 | Inc. 5 | `pendiente` | No existe perfil de etapa de 3 preguntas. |
| **HU-28** | E6 | Inc. 5 | `pendiente` | No existe adaptación por perfil en recuperador/generador. |
| **HU-29** | E6 | Inc. 5 | `pendiente` | No existe línea de tiempo de acogimiento. |
| **HU-30** | E6 | Inc. 5 | `pendiente` | No existen sugerencias dinámicas por etapa. |
| **HU-31** | E6 | Inc. 5 | `pendiente` | No existe flujo específico posterior al egreso. |
| **HU-32** | E7 | Inc. 6 | `pendiente` | Prototipo renderiza Markdown plano, no tarjetas de pasos con cita individual. |
| **HU-33** | E7 | Inc. 6 | `pendiente` | No existe glosario desplegable ni medición Fernández Huerta. |
| **HU-34** | E7 | Inc. 6 | `pendiente` | No existe lectura en voz alta ni dictado Web Speech API. |
| **HU-35** | E7 | Inc. 6 / 7 | `pendiente` | No existe despliegue de infografías curadas (requiere `S-09`). |
| **HU-36** | E8 | Inc. 7 | `pendiente` | Existen scripts CLI (`fase1`–`fase5`), pero no carga vía backoffice. |
| **HU-37** | E8 | Inc. 7 | `pendiente` | No existe edición de metadatos en caliente sin revectorizar. |
| **HU-38** | E8 | Inc. 7 | `pendiente` | No existe retiro ni reemplazo desde backoffice. |
| **HU-39** | E8 | Inc. 7 | `pendiente` | No existe gestión de canales ni actualización de capa Minsal. |
| **HU-40** | E8 | Inc. 7 | `pendiente` | No existe cola de revisión anonimizada. |
| **HU-41** | E8 | Inc. 7 | `pendiente` | No existe gestión de infografías ni testimonios. |
| **HU-42** | E9 | Inc. 3 | `pendiente` | No existe módulo de administración de duplas. |
| **HU-43** | E9 | Inc. 3 | `pendiente` | No existe edición de contacto y horario por la dupla. |
| **HU-44** | E9 | Inc. 3 | `pendiente` | No existe generación ni revocación de enlaces de invitación. |
| **HU-45** | E9 | Inc. 3 | `pendiente` | No existe desvinculación de familias por la dupla. |
| **HU-46** | E10 | Inc. 8 | `pendiente` | No existe gestión de usuarios/roles ni 2FA. |
| **HU-47** | E10 | Inc. 8 | `pendiente` | No existe registro de auditoría inmutable. |
| **HU-48** | E10 | Inc. 8 | `pendiente` | No existe configuración de parámetros sin despliegue. |
| **HU-49** | E10 | Inc. 8 | `pendiente` | Existen 15 consultas de validación en `pipeline_rag.py`; falta UI y golden set formal. |
| **HU-50** | E10 | Inc. 8 | `pendiente` | No existe panel de disponibilidad ni control de presupuesto 80 %. |
| **HU-51** | E11 | Inc. 9 | `pendiente` | No existe panel de temas más consultados con umbral ≥ 5. |
| **HU-52** | E11 | Inc. 9 | `pendiente` | No existe agrupamiento semántico de brechas sin evidencia. |
| **HU-53** | E11 | Inc. 9 | `pendiente` | No existe exportación CSV agregada y anónima. |
| **HU-54** | E2 | Inc. 6 | `pendiente` | No existe buscador local de urgencias Minsal (`ADR-07`). |
| **HU-55** | E12 | Inc. v2 (Paso 4) | `verificada` | Georreferenciación 2 km en navegador (salud + comisarías + PDI + OPD), fallback rural, enlaces destino Google Maps y SW offline (`ADR-09`, `ADR-14`). |
| **HU-56** | E12 | Inc. v2 (Paso 2) | `verificada` | Botón persistente «Inicio» en encabezado + «Volver a mi conversación» sin perder hilo activo. |
| **HU-57** | E12 | Inc. v2 (Paso 3) | `verificada` | Pantalla de emergencia serena (< 1 s, sin LLM) cargada desde `data/contenidos_emergencia.json` filtrando `por_validar`. |
| **HU-58** | E12 | Inc. v2 (Paso 5) | `verificada` | Pantalla de acceso 3 entradas (Invitado, Familia, Administración) con RBAC, 2FA TOTP, timeout 30 min y fuerza bruta (`ADR-11`, `ADR-12`). |
| **HU-59** | E12 | Inc. v2 (Paso 2) | `verificada` | Logo oficial USS desde `assets/branding/` (marcador de posición si no existe) y favicon + tokens centrales (`tokens.css`). |
| **HU-60** | E12 | Inc. v2 (Paso 7) | `verificada` | Extracción anónima de palabras clave en español (solo verde/amarillo, nunca rojo) (`ADR-13`). |
| **HU-61** | E12 | Inc. v2 (Paso 7) | `verificada` | Nube de preguntas accesible + tabla alternativa y exportación CSV para curador y admin con umbral ≥ 5 (`PRI-07`). |

---

## 7. Preguntas abiertas para la contraparte (`S-01` a `S-15`)

Cada pregunta requiere respuesta formal del Observatorio de Familias de Acogida (María Moyano / Maite Cereceda), del equipo docente o de las direcciones jurídica y de TI de la Universidad San Sebastián, debido a su impacto directo en la arquitectura y el cronograma.

| Supuesto | Pregunta concreta | Impacto si la respuesta cambia o se retrasa |
|---|---|---|
| **S-01** | ¿Se ratifica que la versión 1.0 será exclusivamente aplicación web responsive (sin app nativa ni bot WhatsApp)? | Cambiar a app nativa o WhatsApp alteraría la arquitectura frontend, la seguridad de canales y haría inviable el hito de diciembre de 2026. |
| **S-02** | ¿Qué programas FAE y duplas participarán en el piloto inicial y confirman disposición para emitir enlaces de invitación y actualizar su contacto? | Bloquea pruebas con usuarios reales del Incremento 3 y la utilidad práctica del Puente a la dupla (Incremento 4). |
| **S-03** | ¿Cuál será el texto definitivo de política de privacidad, la identificación formal del responsable del tratamiento en la USS y el canal oficial para ejercer derechos de la Ley 21.719? | **Bloqueante legal** para habilitar el modo familia y el registro de cuentas antes del 1 de diciembre de 2026 (`PRI-03`, `PRI-11`). |
| **S-04** | ¿Quiénes operarán como curadores del Observatorio en producción y qué cuentas iniciales requieren acceso con 2FA? | Condiciona la validación operativa del Incremento 7 y la sostenibilidad del corpus y los canales (`R-06`). |
| **S-05** | ¿Puede el Observatorio entregar los archivos públicos o autorizados a texto completo de las 4 obras obligatorias de `COR-05` (Cereceda et al. 2024, Blanco-Castro et al. 2026, consideraciones de transición respetuosa y estudio de familias sin vínculo previo)? | Sin estos archivos, el corpus incumple `COR-05` y algunas preguntas prioritarias del golden set no alcanzarán la meta de recuperación Top-5 ≥ 80 %. |
| **S-06** | ¿Cuándo estará disponible la lista oficial validada de canales nacionales y regionales de emergencia y denuncia para cargar en `canales_derivacion`? | **Bloqueante de seguridad** para el Incremento 1 y para el cumplimiento estricto de `COR-10` y `RNF-09`. |
| **S-07** | ¿Valida el Observatorio los textos e hitos exactos de la línea de tiempo (manteniendo los 18 meses únicamente como referencia)? | Afecta el diseño de contenido del Incremento 5 (`HU-29`, `HU-30`). |
| **S-08** | ¿Qué servidor o infraestructura USS alojará el modelo `BAAI/bge-m3` (1024 dims) y qué proveedor LLM con política ZDR (`PRI-08`) y tope presupuestario mensual financiará el proyecto? | **Bloqueante arquitectónico** para cerrar `ADR-01` y `ADR-03` y revectorizar definitivamente `vectores_rag_fae` en el Incremento 0. |
| **S-09** | ¿Qué paquete inicial de infografías curadas (con licencia/autoría) y testimonios con autorización expresa entregará el Observatorio para el lanzamiento? | Define la completitud visual del Incremento 2 (`HU-19`) y del Incremento 6 (`HU-35`). |
| **S-10** | ¿Se confirman los cuatro tramos de edad (`0-2`, `3-5`, `6-11`, `12-17`) y las dos modalidades (`externa`, `extensa`) como únicos atributos del perfil de etapa? | Congela el esquema SQL de `perfiles_etapa` y el filtrado del Incremento 5 (`PRI-02`). |
| **S-11** | ¿Se aprueba la versión actual de la capa «Establecimientos de Salud» del geoportal Minsal y la periodicidad semestral/anual de actualización por parte del curador? | Habilita la preparación del catálogo JSON estático y los polígonos comunales del Incremento 6 (`HU-54`, `PRI-13`). |
| **S-12** | *(Incremento v2)* ¿Confirma el equipo que la entrada «Administración» unifica el acceso al backoffice y enruta internamente por rol (`dupla`, `curador`, `admin_tecnico`) según `ADR-11`? | Define el flujo de login del backoffice sin multiplicar botones en la portada (`HU-58`). |
| **S-13** | *(Incremento v2)* ¿Cuándo entregará el equipo el archivo oficial del logo USS (SVG y PNG respaldo) para colocarlo en `assets/branding/`? | Permite reemplazar el marcador de posición por el emblema oficial en todas las pantallas y favicon (`HU-59`). |
| **S-14** | *(Incremento v2)* ¿Valida el Observatorio los cuatro guiones de contención (`guiones_contencion`) y los horarios pendientes de los canales `147`, `600 360 7777`, `1455` y `canales_por_validar` en `data/contenidos_emergencia.json`? | Requerido antes de publicar canales actualmente marcados como `fuente_secundaria` o `por_validar` (`S-06`, `HU-57`). |
| **S-15** | *(Incremento v2)* ¿Confirma el equipo el uso de `sessionStorage` para que el modo invitado conserve la conversación únicamente mientras la pestaña siga abierta (`ADR-10`), o prefiere memoria volátil que se borre incluso al recargar? | Define la experiencia de lectura del visitante anónimo manteniendo 0 persistencia en servidor (`PRI-05`, `HU-20`). |
