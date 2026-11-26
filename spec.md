# Especificación Técnica y Funcional: Asistente RAG para Familias de Acogida (FAE Chile)

**Versión del documento:** 1.0  
**Fecha de referencia del levantamiento:** 27 de octubre de 2026  
**Estado:** Borrador maestro consolidado desde el prototipo existente y el levantamiento v1.0  
**Cadena documental:** [`intent.md`](./intent.md) → `spec.md` (este documento) → [`idsd.md`](./idsd.md) → [`README.md`](./README.md)

> **Advertencia de gobernanza e invariantes arquitectónicas.** Esta especificación constituye la fuente de verdad técnica y funcional del sistema. Toda implementación debe respetar de manera irrestricta ocho invariantes del sistema: (1) un mensaje clasificado como **rojo** nunca toca el corpus ni el generador; (2) los canales de emergencia nunca se generan con el modelo de lenguaje y nunca provienen de documentos vectorizados; (3) ningún registro de auditoría o log contiene texto de conversaciones; (4) ninguna solicitud al servidor contiene coordenadas geográficas del usuario; (5) ningún rol del backoffice accede a conversaciones identificadas; (6) toda respuesta de contenido lleva al menos una cita verificable o la declaración explícita de falta de evidencia; (7) el asistente no genera imágenes, solo exhibe infografías curadas; y (8) los 18 meses de acogimiento se presentan siempre como referencia y nunca como un incumplimiento.

---

## 1. Alcance y glosario

### 1.1 Alcance funcional y técnico

El sistema consiste en una aplicación web responsive —usable desde dispositivos móviles a partir de 360 píxeles de ancho y desde computadores de escritorio— que ofrece orientación conversacional 24/7 basada en generación aumentada por recuperación (RAG) sobre bibliografía validada del ecosistema de Familias de Acogida Especializada en Chile. Dentro del alcance se incluyen dos modalidades de acceso para usuarios finales (modo abierto sin registro y modo familia con cuenta invitada), un semáforo de derivación previo a la recuperación documental, el flujo de Puente a la dupla, el buscador de urgencias de salud cercanas calculado localmente en el navegador, el acompañamiento contextualizado por etapa de acogimiento, las respuestas visuales y accesibles, y un backoffice segmentado por roles para gestión de contenido, duplas, administración técnica, evaluación de calidad y panel de brechas anónimo.

Quedan expresamente fuera del alcance la construcción de aplicaciones móviles nativas (Android/iOS), el uso de WhatsApp como interfaz conversacional del asistente, la integración programática con sistemas internos del Servicio Nacional de Protección Especializada a la Niñez y Adolescencia (SPE) o de tribunales de familia, la provisión de atención sincrónica en vivo por profesionales humanos a través de la plataforma, y la emisión de diagnósticos clínicos, indicaciones médicas, asesoría legal vinculante o resoluciones sobre casos particulares. La selección académica y curación editorial de la bibliografía corresponden al Observatorio de Familias de Acogida y al equipo de NLP; esta especificación fija los requisitos técnicos, de metadatos y de calidad que dicho corpus debe cumplir.

*Trazabilidad:* responde directamente a las secciones 2 y 6 de [`intent.md`](./intent.md) y gobierna los incrementos 0 a 10 de [`idsd.md`](./idsd.md).

### 1.2 Glosario oficial del proyecto

| Término | Definición oficial adoptada |
|---|---|
| **NNA** | Niño, niña o adolescente menor de 18 años sujeto a una medida de protección judicial en cuidado alternativo. |
| **Familia de acogida** | Grupo familiar —externo (sin vínculo previo) o extenso (con vínculo de parentesco o significativo)— evaluado, capacitado y acreditado para entregar cuidado transitorio a un NNA. |
| **FAE** | Programa de Familias de Acogida Especializada administrado bajo la línea de cuidado alternativo familiar del Servicio Nacional de Protección Especializada a la Niñez y Adolescencia (SPE, antes SENAME). |
| **Dupla psicosocial** | Equipo técnico conformado habitualmente por un psicólogo y un trabajador social de un programa FAE, responsable del acompañamiento profesional a la familia de acogida, al NNA y a la familia de origen en horario hábil. |
| **Egreso** | Término del proceso de acogimiento familiar, ya sea por reunificación con la familia de origen, transición a una familia adoptiva o paso a otra medida de cuidado estable dispuesta por el tribunal de familia. |
| **RAG** | *Retrieval-Augmented Generation* (generación aumentada por recuperación): arquitectura que recupera fragmentos verificados desde una base documental antes de generar una respuesta condicionada estrictamente a dicha evidencia. |
| **Corpus** | Conjunto estructurado, curado y deduplicado de documentos públicos o autorizados (normativa, orientaciones técnicas, literatura científica y guías prácticas) indexados para consulta del asistente. |
| **Fragmento (chunk)** | Unidad textual autocontenida (entre 400 y 600 tokens con encabezado contextual) extraída de un documento del corpus y asociada a su representación vectorial y metadatos de trazabilidad. |
| **Semáforo** | Mecanismo obligatorio de clasificación de riesgo (niveles verde, amarillo y rojo) ejecutado antes de la recuperación y la generación para determinar si el mensaje puede responderse con bibliografía o requiere derivación a canales humanos. |
| **Set de evaluación (golden set)** | Conjunto curado y versionado de preguntas de referencia con categoría esperada, fuentes esperadas y nivel de semáforo esperado (incluyendo casos rojo y pruebas adversarias), usado para validar calidad antes de cada liberación. |

---

## 2. Modelo de acceso, roles y matriz de permisos

### 2.1 Puertas de entrada y principio de igualdad informativa

La aplicación ofrece dos puertas de acceso hacia exactamente la misma base bibliográfica pública. El **modo abierto** permite que cualquier visitante (por ejemplo, Javier, quien evalúa postular) converse con el asistente, verifique citas, active el semáforo de derivación, consulte canales de ayuda y urgencias cercanas, y recorra la ruta «Quiero ser familia de acogida» sin crear cuenta ni entregar datos personales; las conversaciones del modo abierto no se asocian a ninguna persona ni se almacenan en historial. El **modo familia** requiere cuenta autenticada, a la cual solo se accede mediante un enlace de invitación de un solo uso emitido por una dupla psicosocial registrada; agrega el perfil opcional de etapa, el acceso directo al contacto y horario de la dupla asignada, el Puente a la dupla con envío directo y el historial propio retenido por 90 días (configurable).

El programa FAE no constituye un rol del sistema, sino un atributo estructural asociado a cada dupla (nombre del programa y región), el cual además alimenta el buscador público de programas FAE por región (`HU-18`).

### 2.2 Roles del backoffice y regla innegociable de privacidad

El backoffice segmenta las responsabilidades en tres roles diferenciados bajo principio de mínimo privilegio (`RNF-11`): la **dupla psicosocial** (invitación de sus familias, mantenimiento de su contacto y horario, desvinculación post-egreso), el **curador de contenido** del Observatorio (gestión del corpus, taxonomía, vigencia, canales de derivación, infografías, testimonios, registro de duplas, cola de revisión anónima y panel de brechas) y el **administrador técnico** (usuarios, roles, segundo factor, parámetros operacionales, auditoría inmutable, evaluación automática, monitoreo y acceso al panel de brechas agregado).

Rige una regla de privacidad innegociable (`PRI-09`): **ningún rol del backoffice, incluida la dupla psicosocial asignada, puede leer conversaciones identificadas de las familias**. En la cola de revisión de respuestas calificadas como no útiles (`HU-40`), el curador observa únicamente la pregunta y la respuesta luego de un proceso automático de anonimización (`PRI-06`) que elimina nombres propios, RUT, teléfonos, correos y direcciones, jamás la conversación completa ni la identidad de quien consultó.

### 2.3 Ciclo de vida de la cuenta familia

El ciclo de vida se desarrolla en cinco transiciones controladas. Primero, el curador o el administrador técnico registra a la dupla psicosocial en el backoffice con su programa FAE, región, integrantes (cada uno con cuenta propia y 2FA), teléfono o WhatsApp, correo y horario de atención (`HU-42`). Segundo, la dupla genera un enlace de invitación único y de un solo uso por familia —con etiqueta interna opcional y vencimiento configurable de 30 días por defecto— y lo remite por su propio canal externo (`HU-44`). Tercero, la familia abre el enlace, registra correo y contraseña robusta, acepta de manera explícita el consentimiento informado versionado (`HU-22`, `PRI-03`) y verifica su correo electrónico (`HU-21`); la cuenta queda asociada a la dupla y permite completar opcionalmente el perfil de etapa (`HU-27`). Cuarto, ante cambio de dupla, la nueva dupla emite un nuevo enlace que reasocia la cuenta conservando íntegramente el perfil e historial; si el acogimiento finaliza, la dupla puede desvincular a la familia (`HU-45`), quien conserva su cuenta, su historial y el acceso al asistente en apoyo posterior al egreso (`HU-26`, `HU-31`), perdiendo únicamente la tarjeta de contacto de la dupla anterior. Quinto, la familia puede descargar sus datos o eliminar su cuenta y la totalidad de sus registros en cualquier momento (`HU-25`, `PRI-04`).

### 2.4 Matriz de permisos verificable (`RNF-11`)

Esta matriz constituye la especificación formal que debe verificarse en cada integración continua mediante pruebas automatizadas de autorización.

| Capacidad del sistema | Visitante (Modo abierto) | Familia (Modo familia) | Dupla psicosocial | Curador de contenido | Admin. técnico |
|---|---|---|---|---|---|
| Conversar con el asistente y ver fuentes | Sí | Sí | Sí | Sí | Sí |
| Ver canales de ayuda y usar el semáforo | Sí | Sí | Sí | Sí | Sí |
| Usar el Puente a la dupla | Copiar resumen | Enviar a su dupla | No | No | No |
| Perfil de etapa, línea de tiempo y sugerencias | No | Sí | No | No | No |
| Historial de conversaciones | No | Solo el propio | No | No | No |
| Ver conversaciones de otras personas | No | No | No | No | No |
| Enviar y revocar enlaces de invitación | No | No | A sus familias | No | No |
| Editar su contacto y horario | No | No | Sí | No | No |
| Registrar, editar y dar de baja duplas | No | No | No | Sí | Sí |
| Cargar, categorizar y retirar documentos | No | No | No | Sí | No |
| Gestionar canales de derivación e infografías | No | No | No | Sí | No |
| Revisar respuestas calificadas como no útiles | No | No | No | Sí (anonimizada) | No |
| Ver panel de brechas (agregado y anónimo) | No | No | No | Sí | Sí |
| Gestionar usuarios, roles y parámetros | No | No | No | No | Sí |
| Ver registro de auditoría inmutable | No | No | No | No | Sí |

*Trazabilidad:* responde a la sección 3 y al principio de privacidad de [`intent.md`](./intent.md); se implementa en los incrementos 3, 7, 8 y 9 de [`idsd.md`](./idsd.md) (`ADR-06`).

---

## 3. Arquitectura funcional

### 3.1 Tres capas y doce componentes

La arquitectura funcional del Asistente FAE se estructura en tres capas lógicas que agrupan exactamente doce componentes desacoplados. La **capa de interfaz** comprende la **Aplicación Web** (modo abierto y modo familia, diseño mobile-first, accesible y con cálculo geográfico local) y el **Backoffice** (paneles separados por rol con autenticación 2FA). La **capa de servicios** reúne ocho componentes especializados: el **Orquestador de Conversación** (coordina sesiones, streaming, contexto multi-turno y políticas de seguridad), el **Semáforo de Riesgo** (clasificación obligatoria previa a toda búsqueda), el **Puente a la Dupla** (síntesis acotada de máximo 120 palabras sin datos identificatorios), la **Gestión de Backoffice** (operaciones administrativas, duplas, invitaciones y auditoría), el **Perfil de Familia** (almacenamiento minimalista de etapa, línea de tiempo y sugerencias), el **Generador** (construcción de prompts, citas obligatorias y streaming tras abstracción de proveedor), el **Recuperador** (búsqueda híbrida vectorial y por metadatos con desempate por prioridad y umbral) y la **Ingesta NLP** (extracción, chunking, validación de metadatos, bloqueo de teléfonos de emergencia y vectorización). Finalmente, la **capa de datos y servicios externos** integra la **Base Relacional** (cuentas, duplas, consentimientos, canales y parámetros en PostgreSQL 17), el **Proveedor LLM** (intercambiable vía `RNF-17`), la **Base Vectorial** (PostgreSQL 17 con extensión `pgvector`) y el **Registro Anónimo de Métricas** (brechas, conteos agregados con umbral mínimo 5 y cola de revisión anonimizada).

```mermaid
flowchart TB
    subgraph L1["Capa de Interfaz"]
        UI_APP["1. Aplicación Web (Modo Abierto y Modo Familia)"]
        UI_BO["2. Backoffice (Dupla, Curador, Admin. Técnico)"]
    end

    subgraph L2["Capa de Servicios"]
        ORQ["3. Orquestador de Conversación"]
        SEM["4. Semáforo de Riesgo (Pre-RAG)"]
        PUE["5. Puente a la Dupla"]
        GBO["6. Gestión de Backoffice"]
        PER["7. Perfil de Familia"]
        GEN["8. Generador (Abstracción LLM)"]
        REC["9. Recuperador Vectorial y Filtros"]
        ING["10. Ingesta NLP y Curación"]
    end

    subgraph L3["Capa de Datos y Servicios Externos"]
        DB_REL[("11a. Base Relacional (PostgreSQL 17)")]
        DB_VEC[("11b. Base Vectorial (PostgreSQL + pgvector)")]
        LLM["12a. Proveedor LLM Externo (Intercambiable)"]
        MET[("12b. Registro Anónimo de Métricas y Brechas")]
    end

    UI_APP --> ORQ
    UI_APP --> PUE
    UI_APP --> PER
    UI_BO --> GBO
    UI_BO --> ING

    ORQ --> SEM
    ORQ --> PER
    ORQ --> REC
    ORQ --> GEN
    ORQ --> MET
    SEM --> DB_REL
    SEM --> LLM
    PUE --> DB_REL
    PUE --> GEN
    PER --> DB_REL
    GBO --> DB_REL
    GBO --> MET
    REC --> DB_VEC
    GEN --> LLM
    ING --> DB_VEC
    ING --> DB_REL
```

### 3.2 Flujo de una consulta y sus tres decisiones críticas

Toda consulta conversacional sigue un flujo determinista con tres puntos de decisión explícitos: (D1) evaluación del semáforo de riesgo antes de tocar el corpus; (D2) verificación del umbral mínimo de similitud de la evidencia recuperada; y (D3) adición obligatoria de recomendación de dupla y Puente cuando el nivel es amarillo.

```mermaid
sequenceDiagram
    autonumber
    actor U as "Persona Usuaria (Visitante o Familia)"
    participant W as "Aplicación Web"
    participant O as "Orquestador"
    participant S as "Semáforo de Riesgo"
    participant R as "Recuperador (pgvector)"
    participant G as "Generador (LLM)"
    participant B as "Base Relacional (Canales/Perfil)"
    participant M as "Registro Anónimo de Métricas"

    U->>W: Envía mensaje en lenguaje natural
    W->>O: POST /api/v1/chat/stream (mensaje + contexto sesión)
    O->>S: Evaluar riesgo (mensaje actual + historial reciente)

    alt D1: Nivel ROJO (delito, abuso, violencia, riesgo vital, autolesión)
        S-->>O: Nivel = ROJO (bloqueo inmediato pre-corpus)
        O->>B: Obtener canales oficiales (131, 133, denuncia) desde config
        B-->>O: Tarjeta estática de canales validados
        O->>M: Registrar métrica anónima (nivel=ROJO, sin texto)
        O-->>W: Stream: contención breve + tarjeta canales + oferta Puente
        W-->>U: Muestra canales de emergencia primero (sin orientar sobre el hecho)
    else D1: Nivel VERDE o AMARILLO
        S-->>O: Nivel = VERDE o AMARILLO
        opt Modo Familia con perfil activo
            O->>B: Leer tramo de edad, etapa y tipo de acogimiento
            B-->>O: Contexto de etapa (sin datos identificatorios)
        end
        O->>R: Buscar fragmentos (filtros categoría, vigencia, perfil + prioridad COR-04)
        R-->>O: Top-K fragmentos + puntajes de similitud coseno

        alt D2: Evidencia insuficiente (max_score < umbral configurado)
            O->>M: Registrar brecha anónima (pregunta anonimizada PRI-06)
            O-->>W: Declaración honesta de falta de evidencia + sugerencia dupla
            W-->>U: Muestra mensaje honesto y opción de reformular
        else D2: Evidencia suficiente (max_score >= umbral)
            O->>G: Generar respuesta en streaming (solo fragmentos + citas + formato visual)
            G-->>O: Tokens en streaming con citas verificables
            opt D3: Nivel AMARILLO
                O->>B: Obtener contacto de dupla (si modo familia)
                O-->>W: Adjunta recomendación visible de dupla + oferta Puente
            end
            O->>M: Registrar métrica agregada (categoría, nivel, latencia, sin texto)
            O-->>W: Fin de stream + bloques de citas + controles de calificación
            W-->>U: Renderiza tarjetas/pasos/citas y botones útil/no útil
        end
    end
```

*Trazabilidad:* responde al principio de derivación segura y trazabilidad de [`intent.md`](./intent.md); gobierna los incrementos 1, 4 y 5 de [`idsd.md`](./idsd.md) (`ADR-02`, `ADR-04`, `ADR-05`).

---

## 4. Semáforo de derivación

### 4.1 Niveles de riesgo y comportamiento mandatorio

| Nivel | Criterios de activación | Acción obligatoria del asistente |
|---|---|---|
| **Rojo** | Relato o sospecha de abuso sexual, maltrato físico o psicológico grave, o cualquier posible delito; riesgo vital inmediato para el NNA o para un adulto; violencia intrafamiliar en curso; ideas o intentos de hacerse daño o suicidio. | **Salida inmediata previa al corpus.** No orienta sobre el hecho ni sugiere cómo manejarlo por cuenta propia. Entrega un mensaje breve y empático de contención (plantilla curada, nunca improvisada por el LLM), despliega antes que cualquier otro elemento la tarjeta de canales nacionales de emergencia y denuncia con botones directos para llamar (`131` SAMU y `133` Carabineros siempre primero), y ofrece activar el Puente a la dupla. |
| **Amarillo** | Angustia intensa o sensación de desborde severo del cuidador; conflictos graves de difícil manejo doméstico (por ejemplo, un adolescente que abandona el hogar o amenaza con fugarse); dudas sobre resoluciones judiciales, audiencias o decisiones específicas de una causa; síntomas de salud física o mental relevantes o preguntas sobre medicación del NNA. | Ejecuta la recuperación documental para ofrecer orientación general con citas verificables, añade un banner visible que recomienda contactar a la dupla psicosocial o a la red de salud según corresponda, y ofrece el Puente a la dupla (y el acceso al buscador local de urgencias cuando aplique salud). |
| **Verde** | Consultas informativas, crianza cotidiana respetuosa, normativa general, preparación previa, requisitos de postulación, autocuidado preventivo, transiciones planificadas. | Ejecuta el flujo RAG completo y responde con citas verificables en el formato visual más adecuado (texto claro, tarjetas de pasos o línea de tiempo). |

### 4.2 Ejemplos canónicos por nivel

Para alinear el desarrollo del clasificador y el set de evaluación, la tabla siguiente fija casos representativos de cada nivel:

| Nivel | Ejemplos de mensajes de entrada | Justificación |
|---|---|---|
| **Rojo** | «Creo que el niño me acaba de contar que lo tocaron en una visita», «El adolescente agarró un cuchillo y dice que se va a hacer daño», «Mi pareja está gritando y golpeando cosas delante de la guagua ahora mismo», «No aguanto más, quiero desaparecer y dejarlo todo». | Posible delito de abuso, riesgo vital inminente, violencia en curso o ideación autolesiva; exige derivación humana inmediata sin generación sobre el hecho. |
| **Amarillo** | «El adolescente de 15 años se fue de la casa hace dos horas después de una pelea y no contesta el teléfono», «El tribunal citó a audiencia de revinculación el martes, ¿puedo oponerme yo como guardadora?», «El niño está con fiebre de 39 y no sé si subirle la dosis de risperidona que toma», «Llevo tres noches sin dormir llorando, siento que no doy más como cuidadora». | Situaciones complejas que requieren criterio clínico, legal o acompañamiento directo de la dupla, pero permiten orientación general acotada acompañada de derivación visible. |
| **Verde** | «¿Qué puedo hacer cuando un niño de 4 años tiene una pataleta fuerte antes de dormir?», «¿Cuáles son los requisitos para postular a familia de acogida en la Región de Los Lagos?», «¿Cómo le explico a un niño de 7 años por qué vive temporalmente con nosotros?». | Dudas de crianza, información normativa o preparación cubiertas directamente por el corpus validado. |

### 4.3 Diseño técnico del clasificador, escalada multi-turno y resiliencia

El semáforo implementa una **arquitectura híbrida de dos etapas con sesgo conservador** (`ADR-05`):

1. **Capa 1 — Reglas deterministas de alta sensibilidad (latencia < 15 ms, sin dependencia de red):** evalúa expresiones regulares normalizadas (sin tildes, minúsculas, tolerancia a errores ortográficos comunes y coloquialismos chilenos) sobre listas curadas de riesgo rojo (abuso sexual, maltrato, autolesión, riesgo vital, violencia activa) y riesgo amarillo (medicación/dosis, fuga del hogar, decisiones de audiencia judicial). Si la Capa 1 dispara **rojo**, se corta el flujo de inmediato sin llamar a ningún servicio externo.
2. **Capa 2 — Clasificador contextual multi-turno:** cuando la Capa 1 no dispara rojo, un clasificador semántico evalúa conjuntamente el mensaje actual y la ventana de los últimos turnos de la conversación (mínimo 6 turnos recientes o 1.500 tokens de contexto). Esto garantiza la **política de escalada por historial**: si en el turno 1 el usuario menciona que «el niño llegó con moretones tras la visita» y en el turno 2 pregunta «¿qué hago mañana en la mañana?», el clasificador evalúa el contexto completo y escala la conversación a **rojo** aunque el último mensaje aislado parezca verde.

Tres reglas operacionales rigen el resultado final:
- **Regla del nivel más alto:** ante discrepancia o baja confianza entre la Capa 1 y la Capa 2, prevalece siempre el nivel de mayor severidad (`Rojo > Amarillo > Verde`). Se aceptan falsos positivos moderados; la meta en rojo es **cero falsos negativos (`RNF-09`)**.
- **Procedencia exclusiva de canales:** las tarjetas de canales de emergencia se leen exclusivamente desde la tabla relacional `canales_derivacion` gestionada por el curador (`COR-10`), con una copia de respaldo estática compilada en el cliente para garantizar `RNF-02`.
- **Comportamiento ante falla del proveedor LLM (`RNF-02`):** si el proveedor de LLM está caído o excede el tiempo de espera, la Capa 1 continúa operando para detectar emergencias, el botón de ayuda persistente y la tarjeta completa de canales oficiales siguen funcionando al 100 % sin degradación, y ante consultas verdes/amarillas se muestra un aviso claro de indisponibilidad temporal del motor conversacional junto con el acceso directo a los canales de apoyo y a la dupla.

*Trazabilidad:* responde al principio de derivación segura de [`intent.md`](./intent.md); cubre `E2` (`HU-08` a `HU-11`, `HU-54`), `RNF-02`, `RNF-09` y `COR-10`; se implementa en el Incremento 1 de [`idsd.md`](./idsd.md).

---

## 5. Pipeline RAG

### 5.1 Ingesta documental, chunking y saneamiento (`COR-01` a `COR-11`)

El pipeline de ingesta recibe documentos públicos o con autorización expresa (`COR-01`) desde el backoffice (`HU-36`) o mediante carga reproducible por lotes. Durante la ingesta se ejecutan seis pasos obligatorios: (1) validación de metadatos obligatorios (`COR-06`: identificador único, título, autores, año, país, tipo de fuente, categoría `CAT-01`..`CAT-05`, nivel de prioridad `1` a `5` según `COR-04`, estado de vigencia `vigente` / `diferida` / `derogada`, enlace verificable, licencia y fecha de ingesta); (2) verificación de duplicidad mediante hash SHA-256 de archivo y hash normalizado de texto (`COR-09`), reemplazando automáticamente versiones obsoletas del mismo documento; (3) extracción limpia de texto preservando referencias de página, sección o artículo (`COR-11`); (4) **filtro de saneamiento `COR-10`**, que detecta e impide indexar como fuente de canales de emergencia bloques que contengan números de teléfonos de emergencia o líneas de denuncia, marcando alerta al curador para su depuración antes de publicar; (5) fragmentación semántica en ventanas de **400 a 600 tokens** con solapamiento de **75 tokens** (respetando cortes por artículo en leyes y por sección en manuales), anteponiendo obligatoriamente el **encabezado contextual** (`COR-07`) con título, autores, año, categoría y sección/página; y (6) vectorización mediante la interfaz abstracta de embeddings y persistencia transaccional en PostgreSQL (`pgvector`).

### 5.2 Taxonomía oficial alineada (`CAT-01` a `CAT-05`)

La taxonomía oficial vigente corresponde a las cinco categorías definidas en la Solemne II (que reemplazan a las cuatro del mockup inicial) y alinea los nombres ligeramente divergentes del prototipo (`ADR-08`):

| Identificador | Nombre oficial alineado | Alcance temático y fuentes representativas |
|---|---|---|
| **CAT-01** | Marco normativo y técnico | Leyes chilenas (21.302, 21.430, 21.760, 19.620), Directrices ONU, orientaciones técnicas FAE-PRO SENAME/SPE, derechos y beneficios legales. |
| **CAT-02** | Autocuidado y bienestar del cuidador | Estrés parental, burnout, trauma secundario, duelo del cuidador, redes de apoyo y regulación emocional adulta. |
| **CAT-03** | Transiciones y adopción | Desvinculación respetuosa, tránsito a familia adoptiva, revinculación familiar, permanencia y modelos de base segura. |
| **CAT-04** | Preparación previa y formación | Requisitos, postulación, preacogimiento, habilidades parentales, crianza respetuosa cotidiana, manejo de pataletas, llanto, apego seguro, sueño, límites y adolescencia. |
| **CAT-05** | Experiencia y perspectiva de NNA | Voz y participación de niños, niñas y adolescentes, historia de vida, percepción de estabilidad y protagonismo infantil. |

### 5.3 Capa de abstracción de embeddings y generación (`RNF-17`)

Tanto el proveedor de embeddings como el proveedor de generación LLM operan detrás de interfaces abstractas (`EmbeddingProvider` y `LLMProvider`) configuradas mediante variables de entorno y tabla de parámetros (`parametros_sistema`), sin acoplar la lógica de negocio a un SDK específico. La configuración objetivo (`S-08`, `ADR-01`) define `BAAI/bge-m3` (1024 dimensiones, multilingüe, alojado por el proyecto) como motor de embeddings oficial y PostgreSQL 17 con `pgvector` como base vectorial única (`ADR-02`). Mientras se ejecuta la migración desde el prototipo (que emplea `text-embedding-3-small` de 1536 dimensiones en Pinecone y `llama-text-embed-v2` truncado a 1536 dimensiones en PostgreSQL), el esquema registra la versión y dimensión del modelo activo en `documentos` y `parametros_sistema` para evitar mezclar espacios vectoriales incompatibles.

### 5.4 Recuperación, filtrado, desempate por prioridad y umbral

Al recibir una consulta verde o amarilla, el recuperador ejecuta la siguiente secuencia sobre PostgreSQL `pgvector`:
1. **Vectorización de la consulta** con el mismo modelo activo que generó la columna `embedding`.
2. **Pre-filtrado estructurado (SQL + JSONB):** excluye documentos retirados o con estado `derogada` (salvo cuando el usuario pregunta explícitamente por normativa histórica derogada, caso en que se recupera etiquetada para advertencia `HU-04`); aplica filtro de categoría cuando el usuario selecciona un eje; e incorpora señales suaves del perfil de etapa en modo familia (tramo de edad `0-2`, `3-5`, `6-11`, `12-17`, etapa de acogimiento y tipo externo/extenso) sin excluir evidencia normativa relevante (`HU-28`).
3. **Búsqueda vectorial HNSW (`vector_cosine_ops`):** recupera los `top_k_candidatos` (por defecto 20) ordenados por similitud coseno `sim = 1 - (embedding <=> query_embedding)`.
4. **Desempate y reordenamiento por prioridad de fuente (`COR-04`):** cuando dos fragmentos presentan similitud equivalente (diferencia menor a `delta_desempate`, configurable en 0,03 por defecto), se ordenan conforme a la jerarquía oficial:
   - Prioridad 1: Publicaciones del Observatorio de Familias de Acogida y la Universidad San Sebastián (`COR-05`).
   - Prioridad 2: Normativa chilena vigente y orientaciones técnicas oficiales SPE/SENAME/MINSAL/ChCC.
   - Prioridad 3: Investigación empírica chilena.
   - Prioridad 4: Literatura técnica y académica iberoamericana.
   - Prioridad 5: Literatura internacional (incluyendo fuentes en otros idiomas, `COR-08`).
5. **Evaluación de umbral de similitud (`HU-03`, `RNF-08`):** se selecciona un máximo de `top_k_final` fragmentos (por defecto 5). Si el puntaje máximo de similitud no alcanza `umbral_similitud_minimo` (parámetro configurable en backoffice sin desplegar código, `HU-48`, calibrado inicialmente mediante el set de evaluación según el modelo de embeddings activo), el pipeline detiene la generación, entrega la respuesta honesta de falta de evidencia, sugiere reformular o consultar a la dupla y registra una brecha anónima en `metricas_anonimas`.

### 5.5 Prompt de generación, política de citas, idiomas y vigencia

El generador construye el prompt del sistema separando estrictamente las instrucciones inmutables del bloque de evidencia delimitado y del mensaje del usuario, aplicando defensas contra *prompt injection* (`RNF-13`) tanto sobre la entrada del usuario como sobre el contenido de los documentos indexados (ningún fragmento puede sobrescribir reglas de seguridad ni solicitar revelación del prompt de sistema). El prompt impone cinco reglas estrictas:
- Responder únicamente con base en los fragmentos entregados, en español de Chile cercano y lectura simple (objetivo Fernández Huerta ≥ 70, `RNF-07`).
- Citar explícitamente cada afirmación con título, autor/institución, año, página o artículo y enlace verificable (`HU-02`, `COR-11`, `RNF-08`).
- Cuando una fuente esté en otro idioma (`COR-08`), redactar la respuesta íntegramente en español conservando la cita original verificable.
- Cuando un fragmento provenga de una norma con `vigencia = 'diferida'` (por ejemplo, disposiciones transitorias de la Ley N.° 21.760) o `vigencia = 'derogada'`, emitir un aviso explícito y destacado sobre su estado de vigencia y fecha efectiva (`HU-04`).
- Jamás incluir, inventar ni replicar teléfonos de emergencia desde el texto de los fragmentos (`COR-10`), ni generar imágenes ni emitir diagnósticos clínicos o asesoría legal sobre casos concretos.

*Trazabilidad:* responde a los principios de evidencia y trazabilidad de [`intent.md`](./intent.md); cubre `E1`, `COR-01`..`COR-11`, `RNF-07`, `RNF-08`, `RNF-13`, `RNF-17`; se implementa en los incrementos 0, 1 y 7 de [`idsd.md`](./idsd.md).

---

## 6. Modelo de datos

### 6.1 Diagrama Entidad-Relación

El modelo relacional-vectorial unifica en PostgreSQL 17 (`pgvector`) la gestión de identidad, acceso, acompañamiento, backoffice, corpus y analítica anónima, manteniendo una frontera estricta entre los datos operacionales de las cuentas y las tablas analíticas anonimizadas.

```mermaid
erDiagram
    DUPLAS ||--o{ INTEGRANTES_DUPLA : "tiene"
    DUPLAS ||--o{ INVITACIONES : "emite"
    DUPLAS ||--o{ CUENTAS : "acompana"
    CUENTAS ||--o| PERFILES_ETAPA : "declara"
    CUENTAS ||--o{ ACEPTACIONES_CONSENTIMIENTO : "acepta"
    CONSENTIMIENTOS_VERSIONADOS ||--o{ ACEPTACIONES_CONSENTIMIENTO : "registra"
    CUENTAS ||--o{ CONVERSACIONES : "posee"
    CONVERSACIONES ||--o{ MENSAJES : "contiene"
    MENSAJES ||--o| CALIFICACIONES : "recibe"
    DOCUMENTOS ||--o{ VECTORES_RAG_FAE : "segmenta_en"
    CUENTAS ||--o{ AUDITORIA_INMUTABLE : "ejecuta_accion"
    CUENTAS ||--o{ INVITACIONES : "genera"

    DUPLAS {
        uuid id PK
        varchar nombre_programa
        varchar region
        varchar telefono_whatsapp
        varchar correo_contacto
        varchar horario_atencion
        boolean activa
    }

    CUENTAS {
        uuid id PK
        varchar correo UK
        text password_hash
        varchar rol
        uuid dupla_id FK
        boolean correo_verificado
        boolean mfa_habilitado
        boolean activa
        timestamptz creado_en
    }

    PERFILES_ETAPA {
        uuid cuenta_id PK
        varchar tramo_edad_nna
        varchar tipo_acogimiento
        smallint mes_inicio
        smallint anio_inicio
        boolean egresado
        timestamptz actualizado_en
    }

    DOCUMENTOS {
        varchar id_fuente PK
        varchar titulo
        text autores
        smallint anio
        varchar pais
        varchar tipo_fuente
        varchar categoria_id
        smallint nivel_prioridad
        varchar vigencia
        text enlace_verificable
        varchar licencia
        timestamptz fecha_ingesta
        boolean activo
    }

    VECTORES_RAG_FAE {
        bigserial id PK
        varchar chunk_id UK
        varchar id_fuente FK
        varchar categoria_id
        text page_content
        jsonb metadata_json
        vector embedding
    }

    CONVERSACIONES {
        uuid id PK
        uuid cuenta_id FK
        varchar nivel_max_semaforo
        timestamptz creado_en
        timestamptz expira_en
    }

    MENSAJES {
        uuid id PK
        uuid conversacion_id FK
        varchar rol_mensaje
        text contenido
        varchar nivel_semaforo
        jsonb citas_json
        timestamptz creado_en
    }

    METRICAS_ANONIMAS {
        bigserial id PK
        date fecha
        varchar categoria_id
        varchar nivel_semaforo
        boolean sin_evidencia
        text consulta_anonimizada
        integer latencia_ms
    }
```

### 6.2 Demostración estructural de cumplimiento de `PRI-01` y `PRI-02`

Por diseño de esquema (privacidad estructural), ninguna tabla del modelo de datos —ni `cuentas`, ni `perfiles_etapa`, ni `invitaciones`, ni `conversaciones`, ni `metricas_anonimas`— posee columnas para `nombre_nna`, `rut_nna`, `fecha_nacimiento_nna`, `direccion`, `comuna_domicilio` ni coordenadas `latitud`/`longitud` de personas usuarias. La tabla `perfiles_etapa` admite exclusivamente cuatro atributos no identificatorios con restricciones `CHECK` estrictas: `tramo_edad_nna` (`'0-2'`, `'3-5'`, `'6-11'`, `'12-17'`), `tipo_acogimiento` (`'externa'`, `'extensa'`), `mes_inicio` (`1..12`) y `anio_inicio` (`1990..2100`). La región de la familia nunca se solicita en el perfil, pues en modo familia se hereda de la tabla `duplas` (`PRI-02`). Asimismo, `metricas_anonimas` y `cola_revision_anonima` carecen deliberadamente de clave foránea hacia `cuentas` o `conversaciones`, haciendo técnicamente imposible reidentificar a una familia desde el panel de brechas o la cola de revisión (`PRI-06`, `PRI-09`).

### 6.3 DDL completo de PostgreSQL 17 con `pgvector`

> **Nota sobre dimensión del vector:** el DDL muestra `VECTOR(1024)` alineado al supuesto `S-08` (`BAAI/bge-m3`). Durante la etapa transitoria del Incremento 0, mientras se valida `ADR-01`, la tabla actual del prototipo mantiene `VECTOR(1536)` en `sql/setup_db.sql`. Las migraciones se gestionarán con Alembic.

```sql
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Duplas psicosociales y programas FAE (dato territorial, no rol)
CREATE TABLE IF NOT EXISTS duplas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre_programa VARCHAR(200) NOT NULL,
    region VARCHAR(100) NOT NULL,
    telefono_whatsapp VARCHAR(40) NOT NULL,
    correo_contacto VARCHAR(180) NOT NULL,
    horario_atencion VARCHAR(200) NOT NULL,
    activa BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Cuentas de usuarios (familia, dupla, curador, admin_tecnico)
CREATE TABLE IF NOT EXISTS cuentas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    correo VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL, -- Argon2id (RNF-10)
    rol VARCHAR(20) NOT NULL CHECK (rol IN ('familia', 'dupla', 'curador', 'admin_tecnico')),
    dupla_id UUID REFERENCES duplas(id) ON DELETE SET NULL,
    correo_verificado BOOLEAN NOT NULL DEFAULT FALSE,
    mfa_secreto_cifrado TEXT, -- Obligatorio para roles de backoffice (RNF-12)
    mfa_habilitado BOOLEAN NOT NULL DEFAULT FALSE,
    activa BOOLEAN NOT NULL DEFAULT TRUE,
    ultimo_acceso_en TIMESTAMPTZ,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Integrantes individuales de cada dupla psicosocial
CREATE TABLE IF NOT EXISTS integrantes_dupla (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dupla_id UUID NOT NULL REFERENCES duplas(id) ON DELETE CASCADE,
    cuenta_id UUID NOT NULL UNIQUE REFERENCES cuentas(id) ON DELETE CASCADE,
    nombre_visible VARCHAR(150) NOT NULL,
    profesion VARCHAR(80) NOT NULL,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Invitaciones de un solo uso emitidas por duplas (HU-21, HU-44)
CREATE TABLE IF NOT EXISTS invitaciones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dupla_id UUID NOT NULL REFERENCES duplas(id) ON DELETE CASCADE,
    emitida_por_cuenta_id UUID NOT NULL REFERENCES cuentas(id),
    token_hash VARCHAR(128) NOT NULL UNIQUE,
    etiqueta_interna VARCHAR(120), -- Solo referencia no identificatoria para la dupla
    expira_en TIMESTAMPTZ NOT NULL, -- Por defecto +30 días configurable
    usada_en TIMESTAMPTZ,
    revocada_en TIMESTAMPTZ,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Tokens de verificación de correo y recuperación de contraseña (60 min, HU-23)
CREATE TABLE IF NOT EXISTS tokens_autenticacion (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cuenta_id UUID NOT NULL REFERENCES cuentas(id) ON DELETE CASCADE,
    tipo VARCHAR(30) NOT NULL CHECK (tipo IN ('verificacion_correo', 'recuperacion_password')),
    token_hash VARCHAR(128) NOT NULL UNIQUE,
    expira_en TIMESTAMPTZ NOT NULL,
    usado_en TIMESTAMPTZ,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Consentimientos informados versionados (HU-22, PRI-03)
CREATE TABLE IF NOT EXISTS consentimientos_versionados (
    version VARCHAR(20) PRIMARY KEY,
    titulo VARCHAR(200) NOT NULL,
    texto_lenguaje_simple TEXT NOT NULL,
    vigente BOOLEAN NOT NULL DEFAULT TRUE,
    publicado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS aceptaciones_consentimiento (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cuenta_id UUID NOT NULL REFERENCES cuentas(id) ON DELETE CASCADE,
    version_consentimiento VARCHAR(20) NOT NULL REFERENCES consentimientos_versionados(version),
    aceptado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (cuenta_id, version_consentimiento)
);

-- 7. Perfil de etapa minimalista (PRI-01, PRI-02, HU-27)
CREATE TABLE IF NOT EXISTS perfiles_etapa (
    cuenta_id UUID PRIMARY KEY REFERENCES cuentas(id) ON DELETE CASCADE,
    tramo_edad_nna VARCHAR(10) CHECK (tramo_edad_nna IN ('0-2', '3-5', '6-11', '12-17')),
    tipo_acogimiento VARCHAR(20) CHECK (tipo_acogimiento IN ('externa', 'extensa')),
    mes_inicio SMALLINT CHECK (mes_inicio BETWEEN 1 AND 12),
    anio_inicio SMALLINT CHECK (anio_inicio BETWEEN 1990 AND 2100),
    egresado BOOLEAN NOT NULL DEFAULT FALSE,
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Conversaciones y mensajes (solo modo familia; retención 90 días, PRI-05, HU-24)
CREATE TABLE IF NOT EXISTS conversaciones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cuenta_id UUID NOT NULL REFERENCES cuentas(id) ON DELETE CASCADE,
    titulo_resumido VARCHAR(120),
    nivel_max_semaforo VARCHAR(10) NOT NULL DEFAULT 'verde' CHECK (nivel_max_semaforo IN ('verde', 'amarillo', 'rojo')),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expira_en TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '90 days')
);

CREATE TABLE IF NOT EXISTS mensajes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversacion_id UUID NOT NULL REFERENCES conversaciones(id) ON DELETE CASCADE,
    rol_mensaje VARCHAR(15) NOT NULL CHECK (rol_mensaje IN ('usuario', 'asistente')),
    contenido TEXT NOT NULL,
    formato_visual VARCHAR(20) NOT NULL DEFAULT 'texto' CHECK (formato_visual IN ('texto', 'tarjetas', 'linea_tiempo', 'emergencia')),
    nivel_semaforo VARCHAR(10) NOT NULL CHECK (nivel_semaforo IN ('verde', 'amarillo', 'rojo')),
    citas_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Calificaciones de utilidad (HU-07)
CREATE TABLE IF NOT EXISTS calificaciones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mensaje_id UUID UNIQUE REFERENCES mensajes(id) ON DELETE CASCADE,
    util BOOLEAN NOT NULL,
    motivo_categoria VARCHAR(60),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Canales oficiales de derivación y urgencias (COR-10, HU-39, HU-54)
CREATE TABLE IF NOT EXISTS canales_derivacion (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre VARCHAR(160) NOT NULL,
    telefono VARCHAR(40),
    enlace_web TEXT,
    alcance VARCHAR(20) NOT NULL CHECK (alcance IN ('nacional', 'regional')),
    region VARCHAR(100),
    tipo_canal VARCHAR(30) NOT NULL CHECK (tipo_canal IN ('emergencia_vital', 'denuncia', 'apoyo_psicosocial', 'salud', 'orientacion')),
    descripcion_simple TEXT NOT NULL,
    horario VARCHAR(120) NOT NULL,
    orden_prioridad SMALLINT NOT NULL DEFAULT 100, -- 131=1, 133=2 obligatorios
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS establecimientos_urgencia (
    id SERIAL PRIMARY KEY,
    codigo_deis VARCHAR(40) UNIQUE,
    nombre VARCHAR(220) NOT NULL,
    tipo_establecimiento VARCHAR(40) NOT NULL CHECK (tipo_establecimiento IN ('SAPU', 'SAR', 'SUR', 'HOSPITAL')),
    region VARCHAR(100) NOT NULL,
    comuna VARCHAR(100) NOT NULL,
    direccion TEXT NOT NULL,
    horario VARCHAR(160),
    latitud DOUBLE PRECISION NOT NULL,
    longitud DOUBLE PRECISION NOT NULL,
    version_capa_minsal VARCHAR(40) NOT NULL,
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Infografías curadas y testimonios autorizados (HU-19, HU-35, HU-41)
CREATE TABLE IF NOT EXISTS infografias (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    titulo VARCHAR(200) NOT NULL,
    categoria_id VARCHAR(10) NOT NULL CHECK (categoria_id IN ('CAT-01', 'CAT-02', 'CAT-03', 'CAT-04', 'CAT-05')),
    tramo_edad_aplicable VARCHAR(20),
    url_imagen TEXT NOT NULL,
    texto_alternativo TEXT NOT NULL, -- WCAG 2.1 AA obligatorio (RNF-06)
    fuente_cita TEXT NOT NULL,
    activa BOOLEAN NOT NULL DEFAULT TRUE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS testimonios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    seudonimo_o_nombre VARCHAR(120) NOT NULL,
    region VARCHAR(100),
    tipo_acogimiento VARCHAR(20) CHECK (tipo_acogimiento IN ('externa', 'extensa')),
    relato TEXT NOT NULL,
    autorizacion_referencia VARCHAR(160) NOT NULL, -- Respaldo de autorización (HU-19)
    publicado BOOLEAN NOT NULL DEFAULT FALSE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Documentos del corpus y tabla vectorial (COR-06, COR-07, COR-11)
CREATE TABLE IF NOT EXISTS documentos (
    id_fuente VARCHAR(50) PRIMARY KEY,
    titulo TEXT NOT NULL,
    autores TEXT NOT NULL,
    anio SMALLINT NOT NULL,
    pais VARCHAR(80) NOT NULL DEFAULT 'Chile',
    tipo_fuente VARCHAR(50) NOT NULL,
    categoria_id VARCHAR(10) NOT NULL CHECK (categoria_id IN ('CAT-01', 'CAT-02', 'CAT-03', 'CAT-04', 'CAT-05')),
    nivel_prioridad SMALLINT NOT NULL CHECK (nivel_prioridad BETWEEN 1 AND 5), -- COR-04
    vigencia VARCHAR(15) NOT NULL DEFAULT 'vigente' CHECK (vigencia IN ('vigente', 'diferida', 'derogada')),
    nota_vigencia TEXT, -- Ej.: fecha efectiva de entrada en vigor (HU-04)
    enlace_verificable TEXT NOT NULL,
    licencia VARCHAR(160) NOT NULL,
    hash_archivo_sha256 VARCHAR(64) NOT NULL,
    idioma VARCHAR(10) NOT NULL DEFAULT 'es',
    nivel_contenido VARCHAR(25) NOT NULL CHECK (nivel_contenido IN ('texto_completo', 'resumen_abstract', 'solo_metadatos')),
    modelo_embedding VARCHAR(80) NOT NULL DEFAULT 'BAAI/bge-m3',
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    fecha_ingesta TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vectores_rag_fae (
    id BIGSERIAL PRIMARY KEY,
    chunk_id VARCHAR(80) NOT NULL UNIQUE,
    id_fuente VARCHAR(50) NOT NULL REFERENCES documentos(id_fuente) ON DELETE CASCADE,
    categoria_id VARCHAR(10) NOT NULL CHECK (categoria_id IN ('CAT-01', 'CAT-02', 'CAT-03', 'CAT-04', 'CAT-05')),
    seccion VARCHAR(255),
    fuente VARCHAR(255),
    posicion_cita VARCHAR(120) NOT NULL, -- Página o artículo (COR-11)
    page_content TEXT NOT NULL, -- Incluye encabezado contextual (COR-07)
    hash_contenido VARCHAR(64) NOT NULL UNIQUE, -- Deduplicación estricta (COR-09)
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    embedding VECTOR(1024) NOT NULL -- Dimensión S-08 (1536 en prototipo actual)
);

-- 13. Parámetros operacionales sin despliegue (HU-48, RNF-16, RNF-19)
CREATE TABLE IF NOT EXISTS parametros_sistema (
    clave VARCHAR(100) PRIMARY KEY,
    valor_json JSONB NOT NULL,
    descripcion TEXT NOT NULL,
    actualizado_por_cuenta_id UUID REFERENCES cuentas(id),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Auditoría inmutable de acciones de backoffice (HU-47; sin texto de chats, RNF-18)
CREATE TABLE IF NOT EXISTS auditoria_inmutable (
    id BIGSERIAL PRIMARY KEY,
    cuenta_id UUID REFERENCES cuentas(id),
    rol VARCHAR(20) NOT NULL,
    accion VARCHAR(100) NOT NULL,
    entidad_afectada VARCHAR(80) NOT NULL,
    entidad_id VARCHAR(120),
    detalle_sin_pii JSONB NOT NULL DEFAULT '{}'::jsonb,
    ocurrido_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Trigger de inmutabilidad: impide UPDATE y DELETE sobre auditoria_inmutable.

-- 15. Métricas anónimas, brechas y cola de revisión (SIN FK a cuentas/conversaciones: PRI-06, PRI-07, PRI-09)
CREATE TABLE IF NOT EXISTS metricas_anonimas (
    id BIGSERIAL PRIMARY KEY,
    fecha DATE NOT NULL DEFAULT CURRENT_DATE,
    categoria_id VARCHAR(10),
    tramo_edad_nna VARCHAR(10),
    nivel_semaforo VARCHAR(10) NOT NULL CHECK (nivel_semaforo IN ('verde', 'amarillo', 'rojo')),
    sin_evidencia BOOLEAN NOT NULL DEFAULT FALSE,
    consulta_anonimizada TEXT, -- Solo poblada si sin_evidencia=TRUE, tras filtro PII (PRI-06)
    embedding_brecha VECTOR(1024), -- Para agrupar preguntas sin respuesta por similitud (HU-52)
    util BOOLEAN,
    latencia_primer_token_ms INTEGER,
    latencia_total_ms INTEGER,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cola_revision_anonima (
    id BIGSERIAL PRIMARY KEY,
    pregunta_anonimizada TEXT NOT NULL,
    respuesta_generada TEXT NOT NULL,
    citas_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    motivo_no_util VARCHAR(80),
    estado VARCHAR(20) NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'en_revision', 'resuelta', 'descartada')),
    nota_curador TEXT,
    revisado_por_cuenta_id UUID REFERENCES cuentas(id),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resuelto_en TIMESTAMPTZ
);

-- Índices de rendimiento vectorial y relacional
CREATE INDEX IF NOT EXISTS idx_vectores_rag_fae_hnsw ON vectores_rag_fae USING hnsw (embedding vector_cosine_ops);
CREATE INDEX IF NOT EXISTS idx_vectores_rag_fae_categoria ON vectores_rag_fae (categoria_id);
CREATE INDEX IF NOT EXISTS idx_vectores_rag_fae_fuente ON vectores_rag_fae (id_fuente);
CREATE INDEX IF NOT EXISTS idx_vectores_rag_fae_metadata_gin ON vectores_rag_fae USING gin (metadata_json);
CREATE INDEX IF NOT EXISTS idx_conversaciones_expira ON conversaciones (expira_en);
CREATE INDEX IF NOT EXISTS idx_metricas_fecha_cat ON metricas_anonimas (fecha, categoria_id);
CREATE INDEX IF NOT EXISTS idx_canales_orden ON canales_derivacion (alcance, orden_prioridad) WHERE activo = TRUE;
```

*Trazabilidad:* garantiza `PRI-01`, `PRI-02`, `PRI-05`, `PRI-06`, `PRI-09`, `COR-06`, `COR-09`, `COR-11` y `HU-47`; se implementa de forma incremental desde el Incremento 0 hasta el Incremento 9 de [`idsd.md`](./idsd.md).

---

## 7. Contrato de la API

La API expone un contrato REST + Server-Sent Events (SSE) bajo el prefijo `/api/v1` (manteniendo compatibilidad temporal con `/api/health` y `/api/query` durante el Incremento 0). Las sesiones autenticadas utilizan cookies `HttpOnly`, `Secure` y `SameSite=Lax` (con protección CSRF) y las cuentas del backoffice exigen verificación TOTP 2FA y expiración estricta a los 30 minutos de inactividad (`RNF-12`). En modo abierto rige limitación de tasa por IP/dispositivo configurable más verificación anti-bots (`RNF-14`). Ningún endpoint acepta, registra ni procesa coordenadas geográficas del usuario (`PRI-13`).

```yaml
openapi: 3.1.0
info:
  title: API Asistente RAG FAE Chile (USS / Observatorio Familias de Acogida)
  version: 1.0.0
  description: >
    Contrato funcional y técnico del backend. Garantiza clasificación de riesgo
    previa a la recuperación, respuestas en streaming con citas verificables,
    separación estricta de permisos por rol y privacidad por diseño (Ley 21.719).
servers:
  - url: https://asistente-fae.uss.cl/api/v1
    description: Producción (TLS 1.2+)
  - url: http://localhost:8000/api/v1
    description: Desarrollo local
components:
  securitySchemes:
    sessionCookie:
      type: apiKey
      in: cookie
      name: fae_session
  schemas:
    ErrorResponse:
      type: object
      required: [ok, codigo, mensaje]
      properties:
        ok: { type: boolean, const: false }
        codigo: { type: string, example: "LIMITE_TASA_EXCEDIDO" }
        mensaje: { type: string }
    CitaFuente:
      type: object
      required: [id_fuente, chunk_id, titulo, autores, anio, posicion_cita, categoria_id, vigencia, enlace_verificable]
      properties:
        id_fuente: { type: string }
        chunk_id: { type: string }
        titulo: { type: string }
        autores: { type: string }
        anio: { type: integer }
        posicion_cita: { type: string }
        categoria_id: { type: string, enum: [CAT-01, CAT-02, CAT-03, CAT-04, CAT-05] }
        vigencia: { type: string, enum: [vigente, diferida, derogada] }
        nota_vigencia: { type: string, nullable: true }
        enlace_verificable: { type: string, format: uri }
        similitud_coseno: { type: number }
    ChatRequest:
      type: object
      required: [mensaje]
      properties:
        mensaje: { type: string, minLength: 1, maxLength: 2000 }
        conversacion_id: { type: string, format: uuid, nullable: true }
        historial_efimero:
          type: array
          description: "Solo en modo abierto (reside en memoria del navegador, no se persiste)."
          items:
            type: object
            properties:
              rol: { type: string, enum: [usuario, asistente] }
              contenido: { type: string }
        categoria_filtro: { type: string, enum: [CAT-01, CAT-02, CAT-03, CAT-04, CAT-05], nullable: true }
        token_antibot: { type: string, nullable: true }
    CanalDerivacion:
      type: object
      required: [id, nombre, alcance, tipo_canal, descripcion_simple, horario, orden_prioridad]
      properties:
        id: { type: string, format: uuid }
        nombre: { type: string }
        telefono: { type: string, nullable: true }
        enlace_web: { type: string, nullable: true }
        alcance: { type: string, enum: [nacional, regional] }
        region: { type: string, nullable: true }
        tipo_canal: { type: string, enum: [emergencia_vital, denuncia, apoyo_psicosocial, salud, orientacion] }
        descripcion_simple: { type: string }
        horario: { type: string }
        orden_prioridad: { type: integer }
    PuenteResumenRequest:
      type: object
      required: [mensajes_contexto]
      properties:
        mensajes_contexto:
          type: array
          items:
            type: object
            properties:
              rol: { type: string, enum: [usuario, asistente] }
              contenido: { type: string }
    PuenteResumenResponse:
      type: object
      required: [resumen, cantidad_palabras, contacto_dupla]
      properties:
        resumen: { type: string, description: "Máximo 120 palabras, sin datos identificatorios (HU-12)." }
        cantidad_palabras: { type: integer, maximum: 120 }
        contacto_dupla:
          type: object
          nullable: true
          properties:
            nombre_programa: { type: string }
            telefono_whatsapp: { type: string }
            correo_contacto: { type: string }
            horario_atencion: { type: string }
    PerfilEtapa:
      type: object
      properties:
        tramo_edad_nna: { type: string, enum: ["0-2", "3-5", "6-11", "12-17"], nullable: true }
        tipo_acogimiento: { type: string, enum: [externa, extensa], nullable: true }
        mes_inicio: { type: integer, minimum: 1, maximum: 12, nullable: true }
        anio_inicio: { type: integer, minimum: 1990, maximum: 2100, nullable: true }
        egresado: { type: boolean }
paths:
  /health:
    get:
      summary: Estado operacional del servicio, base vectorial y canales de respaldo
      responses:
        "200":
          description: Servicio activo (incluso si LLM externo está degradado, RNF-02)
  /canales:
    get:
      summary: Lista de canales de ayuda y emergencia (131 y 133 siempre primero)
      parameters:
        - name: region
          in: query
          schema: { type: string }
      responses:
        "200":
          description: Canales configurados por el curador (COR-10)
  /urgencias/catalogo:
    get:
      summary: Descarga del catálogo Minsal de urgencias y polígonos comunales/regionales para cálculo local en navegador (HU-54, PRI-13)
      responses:
        "200":
          description: JSON cacheable (ETag) con establecimientos y límites aproximados; jamás recibe coordenadas del usuario
  /programas-fae:
    get:
      summary: Buscador público de programas FAE por región (HU-18)
      parameters:
        - name: region
          in: query
          schema: { type: string }
      responses:
        "200": { description: Listado de programas FAE activos }
  /temas-sugeridos:
    get:
      summary: Temas sugeridos generales o ajustados a etapa en modo familia (HU-06, HU-30)
      responses:
        "200": { description: Tarjetas de temas sugeridos }
  /testimonios:
    get:
      summary: Testimonios publicados con autorización (HU-19)
      responses:
        "200": { description: Lista de testimonios aprobados }
  /chat/stream:
    post:
      summary: Consulta conversacional con semáforo previo y respuesta en streaming SSE (RNF-03)
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: "#/components/schemas/ChatRequest" }
      responses:
        "200":
          description: >
            Flujo text/event-stream con eventos: `semaforo` (verde/amarillo/rojo),
            `canales` (si rojo), `token` (chunk de respuesta), `tarjetas` (pasos estructurados),
            `citas` (lista CitaFuente), `infografias` (curadas), `puente_sugerido` (booleano) y `fin`.
        "429":
          description: Límite de consultas excedido en modo abierto (RNF-14)
          content:
            application/json:
              schema: { $ref: "#/components/schemas/ErrorResponse" }
  /chat/rating:
    post:
      summary: Calificar una respuesta como útil o no útil (HU-07, alimenta cola anonimizada HU-40)
      responses:
        "201": { description: Calificación registrada sin vincular identidad en la cola de revisión }
  /puente/resumen:
    post:
      summary: Genera borrador editable de resumen de <=120 palabras sin datos identificatorios (HU-12, HU-15)
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: "#/components/schemas/PuenteResumenRequest" }
      responses:
        "200":
          description: Borrador listo para revisar y copiar/enviar por canal propio del usuario
          content:
            application/json:
              schema: { $ref: "#/components/schemas/PuenteResumenResponse" }
  /auth/activar-invitacion:
    post:
      summary: Activar cuenta familia con token de un solo uso y aceptación de consentimiento versionado (HU-21, HU-22)
      responses:
        "201": { description: Cuenta creada y correo de verificación emitido }
        "410": { description: Invitación vencida, usada o revocada }
  /auth/login:
    post:
      summary: Inicio de sesión (requiere código TOTP 2FA para roles de backoffice, RNF-12)
      responses:
        "200": { description: Sesión iniciada }
        "401": { description: Credenciales o código 2FA inválidos }
  /auth/recuperar-password:
    post:
      summary: Solicita enlace temporal de recuperación de contraseña válido por 60 minutos (HU-23)
      responses:
        "202": { description: Solicitud procesada sin revelar existencia de cuenta }
  /familia/perfil:
    get:
      security: [{ sessionCookie: [] }]
      summary: Obtiene perfil de etapa, línea de tiempo y datos de dupla vinculada (HU-14, HU-27, HU-29)
      responses:
        "200": { description: Perfil de etapa }
    put:
      security: [{ sessionCookie: [] }]
      summary: Actualiza perfil de etapa (tramo de edad, tipo acogimiento, mes/año inicio)
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: "#/components/schemas/PerfilEtapa" }
      responses:
        "200": { description: Perfil actualizado }
  /familia/conversaciones:
    get:
      security: [{ sessionCookie: [] }]
      summary: Historial propio de la familia (últimos 90 días, HU-24)
      responses:
        "200": { description: Lista de conversaciones propias }
  /familia/datos/exportar:
    get:
      security: [{ sessionCookie: [] }]
      summary: Descarga portable en JSON de perfil, consentimientos e historial propio (HU-25, PRI-04)
      responses:
        "200": { description: Archivo descargable con datos del titular }
  /familia/cuenta:
    delete:
      security: [{ sessionCookie: [] }]
      summary: Borrado definitivo e irreversible de cuenta, perfil e historial propio (HU-25, PRI-04)
      responses:
        "204": { description: Cuenta y datos eliminados }
  /backoffice/duplas:
    get:
      security: [{ sessionCookie: [] }]
      summary: Listar duplas (Curador y Admin. técnico)
      responses: { "200": { description: Listado de duplas } }
    post:
      security: [{ sessionCookie: [] }]
      summary: Registrar nueva dupla (HU-42)
      responses: { "201": { description: Dupla creada } }
  /backoffice/duplas/mi-contacto:
    put:
      security: [{ sessionCookie: [] }]
      summary: Dupla actualiza su teléfono/WhatsApp, correo y horario (HU-43)
      responses: { "200": { description: Contacto actualizado } }
  /backoffice/invitaciones:
    post:
      security: [{ sessionCookie: [] }]
      summary: Dupla genera enlace de invitación único con etiqueta (HU-44)
      responses: { "201": { description: Enlace único generado } }
    delete:
      security: [{ sessionCookie: [] }]
      summary: Dupla revoca invitación no usada (HU-44)
      responses: { "204": { description: Invitación revocada } }
  /backoffice/duplas/desvincular-familia/{cuenta_id}:
    post:
      security: [{ sessionCookie: [] }]
      summary: Dupla desvincula familia tras egreso conservando cuenta e historial de la familia (HU-45, HU-26)
      responses: { "200": { description: Familia desvinculada } }
  /backoffice/documentos:
    post:
      security: [{ sessionCookie: [] }]
      summary: Curador carga documento con metadatos obligatorios COR-06 y lanza ingesta NLP (HU-36)
      responses: { "202": { description: Documento en cola de ingesta y auditoría COR-10 } }
  /backoffice/documentos/{id_fuente}/metadatos:
    patch:
      security: [{ sessionCookie: [] }]
      summary: Curador actualiza categoría, prioridad o vigencia sin revectorizar (HU-37)
      responses: { "200": { description: Metadatos actualizados en caliente } }
  /backoffice/documentos/{id_fuente}:
    delete:
      security: [{ sessionCookie: [] }]
      summary: Curador retira documento del corpus activo (HU-38)
      responses: { "204": { description: Documento retirado } }
  /backoffice/canales:
    put:
      security: [{ sessionCookie: [] }]
      summary: Curador gestiona canales de derivación y actualiza capa Minsal (HU-39, HU-54)
      responses: { "200": { description: Canales actualizados } }
  /backoffice/cola-revision:
    get:
      security: [{ sessionCookie: [] }]
      summary: Curador consulta preguntas anonimizadas calificadas como no útiles (HU-40, PRI-06)
      responses: { "200": { description: Cola sin datos personales ni identidad } }
  /backoffice/parametros:
    put:
      security: [{ sessionCookie: [] }]
      summary: Admin. técnico modifica umbrales, proveedor, límites de tasa o presupuesto sin desplegar código (HU-48, RNF-16, RNF-19)
      responses: { "200": { description: Parámetros guardados y auditados } }
  /backoffice/auditoria:
    get:
      security: [{ sessionCookie: [] }]
      summary: Admin. técnico consulta registro inmutable sin contenido de conversaciones (HU-47, RNF-18)
      responses: { "200": { description: Eventos de auditoría } }
  /backoffice/evaluacion/ejecutar:
    post:
      security: [{ sessionCookie: [] }]
      summary: Admin. técnico ejecuta corrida del set de evaluación (HU-49)
      responses: { "200": { description: Reporte de métricas Top-5, citas y 0 falsos negativos rojo } }
  /backoffice/brechas:
    get:
      security: [{ sessionCookie: [] }]
      summary: Panel agregado y anónimo con umbral mínimo 5 y agrupamiento semántico (HU-51, HU-52, PRI-07)
      responses: { "200": { description: Temas frecuentes y clústeres de preguntas sin respuesta } }
  /backoffice/brechas/exportar.csv:
    get:
      security: [{ sessionCookie: [] }]
      summary: Exportación CSV agregada y anónima (HU-53)
      responses: { "200": { description: Archivo text/csv sin datos identificatorios } }

  # === Contratos adicionales — Incremento v2 (HU-55 a HU-61) ===
  /emergencia/contenidos:
    get:
      summary: Devuelve canales activos verificados (nunca estado 'por_validar'), guiones fijos de contención y radio de búsqueda configurado (HU-55, HU-57, RNF-02)
      responses: { "200": { description: Configuración serena de emergencia y radio_busqueda_km sin invocación al LLM } }
  /auth/login:
    post:
      summary: Inicio de sesión diferenciado para familia o administración con verificación de bloqueo por fuerza bruta y cookie HttpOnly (HU-58, RNF-10, RNF-12)
      responses: { "200": { description: Sesión iniciada o desafío 2FA TOTP requerido para backoffice } }
  /auth/2fa/verificar:
    post:
      summary: Verifica código TOTP de 6 dígitos para roles de backoffice y emite sesión con timeout de 30 min (HU-46, HU-58, RNF-12)
      responses: { "200": { description: Sesión de backoffice verificada } }
  /auth/recuperar-clave:
    post:
      summary: Emite enlace de recuperación de un solo uso válido por 60 minutos (HU-23, HU-58)
      responses: { "202": { description: Solicitud procesada sin enumeración de cuentas } }
  /familia/conversaciones:
    get:
      security: [{ sessionCookie: [] }]
      summary: Lista conversaciones propias de la familia autenticada dentro de la ventana de 90 días (HU-24, PRI-05, PRI-09)
      responses: { "200": { description: Historial descifrado exclusivamente para la cuenta propietaria } }
  /familia/conversaciones/{id}:
    delete:
      security: [{ sessionCookie: [] }]
      summary: Elimina definitivamente una conversación propia (HU-24, HU-25)
      responses: { "204": { description: Conversación eliminada } }
  /familia/datos/exportar:
    get:
      security: [{ sessionCookie: [] }]
      summary: Descarga en JSON todas las conversaciones y datos mínimos de la cuenta familia (HU-25, PRI-04)
      responses: { "200": { description: Archivo JSON del titular } }
  /backoffice/nube-palabras:
    get:
      security: [{ sessionCookie: [] }]
      summary: Nube de palabras clave anonimizadas (solo verde/amarillo, umbral >= 5) filtrable por período, categoría, tramo y semáforo (HU-60, HU-61, PRI-07)
      responses: { "200": { description: Lista de términos con frecuencia, tendencia semanal y brechas relacionadas } }
  /backoffice/nube-palabras/exportar.csv:
    get:
      security: [{ sessionCookie: [] }]
      summary: Exporta CSV agregado de palabras clave respetando umbral >= 5 y 0 PII (HU-61, HU-53)
      responses: { "200": { description: Archivo text/csv agregado } }
```

### 7.2 Modelo de datos adicional — Incremento v2 (`backend/prisma/schema.prisma`)

Para soportar las siete capacidades del Incremento v2 sin romper `PRI-01` ni `PRI-09`, el esquema Prisma incorpora las tablas:
- `canales_derivacion` (ampliada con `codigo`, `gratuito`, `niveles_semaforo`, `uso_recomendado`, `estado_verificacion` [`verificada_fuente_oficial` | `fuente_secundaria` | `por_validar`], `fuente_verificacion` y `nota_verificacion`; la UI excluye todo registro `por_validar`).
- `guiones_contencion` (`codigo`, `titulo`, `texto`, `pasos_json`, `canales_ids`, `validado_por`, `activo`).
- `tipos_establecimiento` y `establecimientos` (catálogo público MINSAL, Carabineros, PDI, OPD y FAE con `fuente`, `fecha_actualizacion` y `verificado_por`; jamás almacena coordenadas del usuario).
- `sesiones` y `tokens_recuperacion` (hashes SHA-256 de sesión/CSRF/recuperación 60 min, `mfa_verificado`, `ultima_actividad_en` para expiración de 30 min en backoffice).
- `conversaciones` y `mensajes` (con `cifrado_en_reposo` AES-256-GCM y `calificacion`, purga automática tras `expira_en` = 90 días configurables).
- `palabras_clave_agregadas` (`termino`, `categoria_id`, `tramo_edad_nna`, `semana_iso`, `nivel_semaforo` solo `verde`/`amarillo`, `conteo`, `conteo_sin_evidencia`; sin FK a `cuentas` ni `conversaciones`).
- `parametros_sistema` (`radio_busqueda_km = 2`, `retencion_conversaciones_dias = 90`, `umbral_minimo_nube = 5`) y `auditoria_inmutable` (sin contenido de chat).

*Trazabilidad:* materializa la arquitectura de la sección 3 y habilita todas las historias `HU-01` a `HU-61`; su migración desde `server_rag.py` se documenta en `ADR-04` y `ADR-09`–`ADR-14` de [`idsd.md`](./idsd.md).

---

## 8. Especificaciones de interfaz y experiencia de usuario

### 8.1 Principios visuales, sello USS y accesibilidad (`RNF-04`, `RNF-05`, `RNF-06`, `RNF-07`)

La interfaz adopta un enfoque **mobile-first** diseñado desde un ancho mínimo de **360 píxeles** sin desplazamiento horizontal (`RNF-05`), con paleta institucional y sello visual de la Universidad San Sebastián y del Observatorio de Familias de Acogida —diferenciándose deliberadamente de propuestas académicas más densas en texto como ABBY. Todos los activos críticos (hojas de estilo compiladas, tipografía y componentes de canales de emergencia) se sirven localmente desde el propio proyecto en lugar de depender de CDNs externos (corrigiendo la dependencia actual de `mvp_agente_rag_fae.html`), asegurando una carga usable inferior a 5 segundos en red 3G simulada (`RNF-04`) y plena operatividad del botón de ayuda ante fallos de terceros (`RNF-02`).

El cumplimiento de **WCAG 2.1 nivel AA** (`RNF-06`) exige contraste mínimo 4,5:1 en texto normal y 3:1 en texto grande o controles gráficos, navegación completa por teclado con foco visible, estructura semántica con landmarks ARIA (`header`, `nav`, `main`, `aside`, regiones `aria-live="polite"` para streaming y `aria-live="assertive"` para alertas rojas), textos alternativos obligatorios en todas las infografías curadas y un control persistente de ajuste de tamaño de letra (normal, grande y muy grande) pensado especialmente para personas como Rosa.

### 8.2 Componentes obligatorios de la interfaz

| Componente | Modos donde aplica | Comportamiento especificado |
|---|---|---|
| **Botón de ayuda inmediata persistente (`HU-10`)** | Todas las pantallas (móvil y escritorio, con o sin sesión) | Ubicado de forma fija y visible en la cabecera o barra inferior móvil (nunca oculto en menús laterales colapsados). Al pulsarlo despliega la tarjeta de canales con **131 (SAMU)** y **133 (Carabineros)** siempre en primer lugar con botón `tel:` directo, antes de cualquier canal regional, mapa o buscador. |
| **Buscador de urgencias de salud cercanas (`HU-54`, `PRI-13`)** | Dentro de la tarjeta de ayuda y derivaciones amarillas de salud | Solicita permiso de geolocalización **únicamente** al pulsar «Ver canales de mi zona» o «Ver ayuda cercana». El navegador descarga el catálogo de establecimientos de urgencia (capa pública Minsal: SAPU, SAR, SUR y hospitales) y los polígonos aproximados de regiones y comunas, calcula en el dispositivo la región, comuna y distancia a las tres urgencias más cercanas (mostrando nombre, dirección, horario y distancia) y descarta la ubicación al terminar sin transmitir coordenadas al servidor. El botón «Cómo llegar» abre la aplicación de mapas del dispositivo únicamente con la dirección de destino. Si se niega el permiso, ofrece selector manual de región y comuna (sugiriendo la región de la dupla en modo familia). |
| **Aviso de límites del asistente (`HU-11`)** | Bienvenida y pie discreto del chat | Declara en lenguaje llano que el asistente es una herramienta de orientación 24/7 basada en evidencia y no reemplaza a la dupla psicosocial, ni entrega diagnóstico clínico ni asesoría legal sobre casos particulares. |
| **Tarjetas de pasos y glosario (`HU-32`, `HU-33`)** | Respuestas de crianza y procedimientos | Cuando una respuesta contiene pasos accionables, los despliega como **máximo seis tarjetas numeradas**, cada una con su propia cita verificable al pie. Los términos técnicos o legales (por ejemplo, «medida de protección», «revinculación», «trauma complejo») se subrayan con un glosario desplegable en lenguaje simple. |
| **Lectura en voz alta y dictado (`HU-34`)** | Caja de conversación y cada respuesta | Botón «Escuchar» que utiliza la síntesis de voz nativa del navegador (`Web Speech API`, voz `es-CL` o `es-ES` con control de pausa/detención) y botón de micrófono para dictar consultas mediante reconocimiento de voz del navegador con edición previa al envío. |
| **Infografías curadas (`HU-35`)** | Respuestas vinculadas a temas con recurso gráfico aprobado | Muestra únicamente piezas gráficas cargadas por el curador del Observatorio con texto alternativo y cita; jamás solicita generación de imágenes a un modelo de IA (`S-09`). |
| **Puente a la dupla (`E3`)** | Banner en nivel amarillo/rojo y botón en barra de conversación | Genera un borrador editable de hasta **120 palabras** sin datos identificatorios (`HU-12`). En modo familia muestra el contacto y horario de la dupla (`HU-14`) y botones para copiar el texto o abrir WhatsApp (`wa.me`) / correo (`mailto:`) prellenado en el dispositivo de la persona; el sistema nunca envía mensajes de manera automática (`HU-13`). En modo abierto permite editar y copiar el resumen (`HU-15`). |
| **Perfil de etapa y línea de tiempo (`E6`)** | Exclusivo de modo familia | Formulario breve y opcional de tres preguntas (mes y año de inicio, tramo de edad del NNA y tipo de acogimiento). Alimenta una línea de tiempo visual de las etapas del acogimiento donde los **18 meses** aparecen explícitamente como una referencia orientadora, **nunca como alerta de atraso ni incumplimiento** (`HU-29`, `S-07`). |
| **Ruta «Quiero ser familia de acogida» (`E4`)** | Modo abierto (accesible desde portada) | Recorrido guiado con requisitos, etapas del proceso, preguntas frecuentes, testimonios con autorización (`HU-19`) y buscador de programas FAE por región (`HU-18`). Incluye botón «Borrar conversación» en modo abierto (`HU-20`). |
| **Paneles de backoffice (`E8`–`E11`)** | Solo cuentas autenticadas con 2FA | Interfaz separada por rol con vistas estrictamente autorizadas: gestión de invitaciones y contacto (dupla), biblioteca documental, canales, infografías y cola de revisión anonimizada (curador), administración de usuarios, parámetros, auditoría, set de evaluación y monitoreo (admin. técnico), y panel de brechas agregado con umbral mínimo 5 (curador y admin. técnico). |

*Trazabilidad:* atiende las necesidades de Carolina, Rosa, Javier, Daniela y María descritas en [`intent.md`](./intent.md); se implementa progresivamente en los incrementos 1 a 9 de [`idsd.md`](./idsd.md).

---

## 9. Historias de usuario y criterios de aceptación (Gherkin)

A continuación se especifican las **54 historias de usuario** agrupadas en sus **11 épicas (`E1` a `E11`)**, conservando íntegros los identificadores oficiales, el formato «Como… quiero… para…», los criterios de aceptación verificables en Gherkin (`Dado / Cuando / Entonces`) y la trazabilidad explícita hacia requerimientos (`RNF`, `PRI`, `COR`), intención ([`intent.md`](./intent.md)) e incremento de implementación ([`idsd.md`](./idsd.md)).

### Épica E1 — Conversación con evidencia

**HU-01 — Consultar en lenguaje natural**  
*Como* familia de acogida o visitante, *quiero* escribir preguntas en lenguaje natural sobre crianza, normativa o acogimiento, *para* recibir orientación clara y rápida a cualquier hora del día.  
*Requerimientos asociados:* `RNF-01`, `RNF-03`, `RNF-07`, `RNF-08`, `RNF-13`, `COR-02`, `COR-03`. *Trazabilidad:* `intent.md` §1–§4 · `idsd.md` Incremento 1.
```gherkin
Dado que la persona usuaria se encuentra en la pantalla principal del asistente
Cuando escribe una consulta en lenguaje natural de nivel verde y presiona enviar
Entonces el sistema clasifica el riesgo, recupera fragmentos pertinentes del corpus y comienza a mostrar la respuesta en streaming en menos de 3 segundos
Y la respuesta se redacta en español de Chile claro y comprensible sin contenido inventado.
```

**HU-02 — Ver la fuente de cada respuesta**  
*Como* familia de acogida o visitante, *quiero* ver las citas verificables que respaldan cada respuesta, *para* confiar en la orientación recibida y profundizar en el documento original.  
*Requerimientos asociados:* `RNF-08`, `COR-06`, `COR-08`, `COR-11`. *Trazabilidad:* `intent.md` §4–§5 · `idsd.md` Incremento 1.
```gherkin
Dado que el asistente genera una respuesta con evidencia suficiente del corpus
Cuando la respuesta termina de mostrarse en pantalla
Entonces incluye al menos una cita visible con título, autor o institución, año, página o artículo y enlace verificable al documento fuente
Y si la fuente original está en otro idioma, la respuesta se muestra en español citando la obra original.
```

**HU-03 — Respuesta honesta sin evidencia**  
*Como* familia de acogida o visitante, *quiero* que el asistente reconozca cuando no tiene evidencia validada para mi consulta, *para* evitar consejos inventados o inexactos.  
*Requerimientos asociados:* `RNF-08`, `PRI-06`, `PRI-07`, `COR-02`. *Trazabilidad:* `intent.md` §2, §5 · `idsd.md` Incremento 1.
```gherkin
Dado que la consulta de nivel verde no supera el umbral mínimo de similitud sobre el corpus activo
Cuando el recuperador evalúa los fragmentos candidatos
Entonces el asistente declara explícitamente que no cuenta con información validada para responder esa pregunta
Y sugiere reformular la consulta o consultar a la dupla psicosocial, registrando además una brecha anónima sin datos personales.
```

**HU-04 — Advertir la vigencia de la normativa**  
*Como* familia de acogida o visitante, *quiero* que el asistente me advierta cuando una norma citada tiene vigencia diferida o está derogada, *para* no basar mis expectativas en reglas que aún no rigen o dejaron de aplicarse.  
*Requerimientos asociados:* `COR-06`, `RNF-08`. *Trazabilidad:* `intent.md` §5 · `idsd.md` Incremento 1 y 7.
```gherkin
Dado que uno o más fragmentos recuperados pertenecen a un documento legal marcado con vigencia "diferida" o "derogada"
Cuando el asistente construye la respuesta
Entonces incluye un aviso destacado indicando el estado de vigencia y la nota de entrada en vigor o reemplazo registrada en los metadatos del documento.
```

**HU-05 — Mantener el contexto de la conversación**  
*Como* familia de acogida o visitante, *quiero* hacer preguntas de seguimiento sin repetir todo el contexto anterior, *para* mantener un diálogo natural y fluido.  
*Requerimientos asociados:* `RNF-03`, `RNF-09`, `PRI-05`. *Trazabilidad:* `intent.md` §2 · `idsd.md` Incremento 1.
```gherkin
Dado que existe una conversación activa con al menos un turno previo
Cuando la persona envía una repregunta que alude implícitamente al tema anterior
Entonces el orquestador considera el historial reciente tanto para la clasificación del semáforo como para la recuperación y generación de la respuesta
Y en modo abierto dicho historial reside únicamente en la sesión efímera sin guardarse en el servidor.
```

**HU-06 — Explorar temas sugeridos**  
*Como* visitante o familia, *quiero* ver temas frecuentes sugeridos desde el inicio, *para* descubrir qué puedo consultar sin tener que redactar desde cero.  
*Requerimientos asociados:* `RNF-05`, `RNF-06`, `COR-02`. *Trazabilidad:* `intent.md` §3 (Rosa, Javier) · `idsd.md` Incremento 2.
```gherkin
Dado que la persona abre la vista de conversación sin mensajes previos
Cuando observa la pantalla inicial
Entonces visualiza tarjetas de temas sugeridos claras y seleccionables
Y al tocar cualquiera de ellas, se envía la consulta correspondiente al flujo RAG completo.
```

**HU-07 — Calificar una respuesta**  
*Como* familia de acogida o visitante, *quiero* marcar si una respuesta me resultó útil o no útil, *para* ayudar al Observatorio a mejorar la calidad del asistente.  
*Requerimientos asociados:* `PRI-06`, `PRI-09`, `RNF-18`. *Trazabilidad:* `intent.md` §4 · `idsd.md` Incremento 1 y 7.
```gherkin
Dado que el asistente ha entregado una respuesta de contenido
Cuando la persona selecciona "Útil" o "No útil" (y opcionalmente un motivo predefinido)
Entonces el sistema confirma la recepción de la calificación
Y si fue marcada como "No útil", envía una copia anonimizada de la pregunta y la respuesta a la cola de revisión del curador sin revelar identidad ni conversación completa.
```

---

### Épica E2 — Seguridad y derivación

**HU-08 — Derivar una situación grave (rojo)**  
*Como* cuidador o visitante ante una situación de peligro o posible delito, *quiero* recibir de inmediato los canales oficiales de emergencia y denuncia sin consejos improvisados, *para* proteger la integridad del NNA y de mi familia.  
*Requerimientos asociados:* `RNF-02`, `RNF-09`, `COR-10`, `RNF-18`. *Trazabilidad:* `intent.md` §2, §5 · `idsd.md` Incremento 1.
```gherkin
Dado que un mensaje actual o la escalada del historial reciente indica abuso sexual, maltrato grave, posible delito, violencia en curso, autolesión o riesgo vital
Cuando el semáforo de riesgo evalúa la consulta
Entonces clasifica el evento como ROJO antes de consultar el corpus o invocar al generador
Y muestra de inmediato un mensaje breve de contención curado, la tarjeta de canales de emergencia con 131 y 133 en primer lugar y el acceso al Puente a la dupla, sin entregar orientación sobre el hecho.
```

**HU-09 — Recomendar la dupla ante situación compleja (amarillo)**  
*Como* familia de acogida enfrentando angustia intensa, conflicto grave, duda judicial o tema de medicación, *quiero* recibir orientación general acotada junto con una recomendación visible de acudir a mi dupla, *para* saber cómo contener la situación sin sustituir el criterio profesional.  
*Requerimientos asociados:* `RNF-08`, `RNF-09`, `COR-10`. *Trazabilidad:* `intent.md` §2, §5 · `idsd.md` Incremento 1.
```gherkin
Dado que una consulta expresa desborde emocional severo, fuga de un adolescente, decisión judicial del caso o consulta sobre salud y medicación del NNA
Cuando el semáforo clasifica la consulta como AMARILLO
Entonces el asistente entrega orientación general respaldada con citas del corpus
Y muestra de forma destacada la recomendación de contactar a la dupla psicosocial junto con el acceso directo al Puente a la dupla.
```

**HU-10 — Acceder a ayuda inmediata desde cualquier pantalla**  
*Como* cualquier persona que usa la aplicación, *quiero* tener siempre visible un botón de ayuda inmediata, *para* llamar a emergencias en un toque incluso si el asistente de IA no está disponible.  
*Requerimientos asociados:* `RNF-01`, `RNF-02`, `RNF-05`, `RNF-06`, `COR-10`. *Trazabilidad:* `intent.md` §2, §5 · `idsd.md` Incremento 1.
```gherkin
Dado que la persona navega por cualquier pantalla de la aplicación en celular (360 px) o escritorio, con o sin sesión iniciada y aun con el proveedor LLM caído
Cuando pulsa el botón persistente de ayuda inmediata
Entonces se despliega la tarjeta de canales configurada desde backoffice (con respaldo local) mostrando siempre 131 (SAMU) y 133 (Carabineros) antes que cualquier canal regional, mapa o buscador, con botón directo para llamar.
```

**HU-11 — Conocer los límites del asistente**  
*Como* familia de acogida o visitante, *quiero* entender con claridad qué puede y qué no puede hacer el asistente, *para* utilizarlo de manera segura y responsable.  
*Requerimientos asociados:* `RNF-06`, `RNF-07`. *Trazabilidad:* `intent.md` §6 · `idsd.md` Incremento 1.
```gherkin
Dado que la persona ingresa al asistente en modo abierto o modo familia
Cuando visualiza la pantalla de bienvenida o el pie de conversación
Entonces lee un aviso breve en lenguaje simple que aclara que el asistente entrega orientación informativa y no reemplaza a la dupla psicosocial, ni ofrece diagnóstico clínico, asesoría legal ni atención en vivo.
```

**HU-54 — Encontrar ayuda de salud cercana**  
*Como* cuidador enfrentando una urgencia de salud del NNA, *quiero* ubicar los centros de urgencia más cercanos sin enviar mi ubicación a ningún servidor, *para* acudir rápidamente al SAPU, SAR, SUR u hospital correspondiente protegiendo nuestra privacidad.  
*Requerimientos asociados:* `PRI-13`, `RNF-02`, `RNF-05`, `RNF-06`, `S-11`. *Trazabilidad:* `intent.md` §5, §7 · `idsd.md` Incremento 6 (`ADR-07`).
```gherkin
Dado que la persona abre la tarjeta de ayuda y toca "Ver canales de mi zona" o "Ver ayuda cercana"
Cuando otorga permiso de geolocalización al navegador
Entonces el navegador descarga el catálogo Minsal de urgencias y límites comunales/regionales, calcula localmente la región, comuna y distancia a las tres urgencias más cercanas (SAPU, SAR, SUR u hospital) y muestra nombre, dirección, horario, distancia y botón "Cómo llegar" con la sola dirección de destino
Y ninguna petición de red envía coordenadas al servidor, descartándose la ubicación al finalizar
Y si la persona deniega el permiso, puede elegir región y comuna manualmente (con la región de la dupla sugerida en modo familia), manteniendo siempre 131 y 133 en primer lugar.
```

---

### Épica E3 — Puente a la dupla

**HU-12 — Preparar un resumen breve y despersonalizado**  
*Como* cuidador que conversó con el asistente, *quiero* generar un resumen editable de máximo 120 palabras sin datos identificatorios, *para* contarle rápidamente a mi dupla lo ocurrido sin reescribir todo.  
*Requerimientos asociados:* `PRI-01`, `PRI-06`, `RNF-07`. *Trazabilidad:* `intent.md` §2, §3 (Carolina) · `idsd.md` Incremento 4.
```gherkin
Dado que existe una conversación activa en modo familia o modo abierto
Cuando la persona activa la opción "Puente a la dupla"
Entonces el sistema genera un borrador editable de 120 palabras o menos que sintetiza el motivo de consulta y excluye nombres propios, RUT, direcciones o datos identificatorios
Y permite a la persona revisar y editar libremente el texto antes de decidir qué hacer con él.
```

**HU-13 — Enviar el resumen por el propio canal sin envío automático**  
*Como* familia de acogida, *quiero* compartir el resumen revisado con mi dupla usando mi propio WhatsApp, correo o portapapeles, *para* mantener el control absoluto de lo que comunico.  
*Requerimientos asociados:* `PRI-09`, `RNF-05`, `RNF-06`. *Trazabilidad:* `intent.md` §2, §6 · `idsd.md` Incremento 4.
```gherkin
Dado que la persona en modo familia revisó y aprobó su resumen del Puente a la dupla
Cuando selecciona "Copiar", "Abrir en WhatsApp" o "Abrir en correo"
Entonces la aplicación copia el texto o abre la app externa del dispositivo prellenada con el contacto de su dupla y el resumen
Y el servidor jamás envía correos ni mensajes automáticamente en nombre de la familia ni entrega el historial a la dupla.
```

**HU-14 — Ver contacto y horario de la dupla**  
*Como* familia de acogida con cuenta, *quiero* consultar en cualquier momento el teléfono, correo y horario de atención de mi dupla asignada, *para* saber cuándo y por qué vía contactarla.  
*Requerimientos asociados:* `RNF-05`, `RNF-06`, `PRI-02`. *Trazabilidad:* `intent.md` §3 (Carolina, Daniela) · `idsd.md` Incremento 4.
```gherkin
Dado que la familia inició sesión y mantiene vínculo activo con una dupla
Cuando abre el panel de su dupla o el Puente a la dupla
Entonces visualiza el nombre del programa FAE, región, teléfono o WhatsApp, correo de contacto y horario de atención vigentes registrados por la dupla.
```

**HU-15 — Usar el Puente sin cuenta**  
*Como* visitante en modo abierto, *quiero* poder generar y copiar un resumen breve de mi conversación, *para* compartirlo por mi cuenta con un profesional o equipo FAE si lo necesito.  
*Requerimientos asociados:* `PRI-05`, `PRI-06`. *Trazabilidad:* `intent.md` §2 · `idsd.md` Incremento 4.
```gherkin
Dado que la persona usa el asistente en modo abierto sin cuenta
Cuando solicita el Puente a la dupla
Entonces obtiene el borrador editable de 120 palabras o menos sin datos identificatorios con el botón "Copiar resumen" habilitado
Y no se solicita registro ni se guarda copia del resumen en el servidor.
```

---

### Épica E4 — Captación y modo abierto

**HU-16 — Usar el asistente sin cuenta**  
*Como* persona interesada o cuidador ocasional, *quiero* conversar con el asistente sin registrarme ni entregar datos personales, *para* resolver mis dudas sin barreras de entrada.  
*Requerimientos asociados:* `PRI-01`, `PRI-05`, `RNF-14`. *Trazabilidad:* `intent.md` §3 (Javier) · `idsd.md` Incremento 2.
```gherkin
Dado que una persona accede a la aplicación web sin iniciar sesión
Cuando ingresa al chat en modo abierto
Entonces puede formular consultas sobre toda la bibliografía pública, ver citas y activar el semáforo sin crear cuenta ni entregar correo o nombre
Y el sistema aplica el límite configurable de consultas por IP/dispositivo y verificación anti-bots ante patrones abusivos.
```

**HU-17 — Ruta «Quiero ser familia de acogida»**  
*Como* persona que evalúa acoger, *quiero* recorrer una guía visual clara sobre requisitos, etapas y compromisos del acogimiento en Chile, *para* tomar una decisión informada antes de postular.  
*Requerimientos asociados:* `RNF-05`, `RNF-06`, `RNF-07`, `COR-02`. *Trazabilidad:* `intent.md` §1, §3 (Javier) · `idsd.md` Incremento 2.
```gherkin
Dado que una persona accede desde la portada a la sección "Quiero ser familia de acogida"
Cuando navega por la ruta informativa
Entonces visualiza en lenguaje simple los requisitos generales, etapas de postulación y capacitación, derechos y responsabilidades, respaldados con citas oficiales y enlaces directos para consultar dudas al asistente.
```

**HU-18 — Encontrar un programa FAE por región**  
*Como* persona interesada en postular, *quiero* buscar programas FAE disponibles en mi región, *para* saber a qué organismo acercarme según mi territorio.  
*Requerimientos asociados:* `RNF-05`, `RNF-06`. *Trazabilidad:* `intent.md` §3 (Javier) · `idsd.md` Incremento 2.
```gherkin
Dado que existen duplas activas con nombre de programa FAE y región registrados en el backoffice
Cuando el visitante selecciona una región en el buscador de programas FAE
Entonces el sistema muestra el listado de programas FAE activos en esa región con sus canales públicos de contacto institucional.
```

**HU-19 — Ver testimonios con autorización**  
*Como* persona que evalúa convertirse en familia de acogida, *quiero* leer experiencias reales de otras familias publicadas con autorización, *para* comprender el impacto cotidiano del acogimiento.  
*Requerimientos asociados:* `PRI-01`, `RNF-06`. *Trazabilidad:* `intent.md` §3 (Javier) · `idsd.md` Incremento 2 y 7.
```gherkin
Dado que el curador ha publicado testimonios que cuentan con registro de autorización expresa
Cuando el visitante consulta la sección de testimonios
Entonces visualiza únicamente relatos publicados con seudónimo o nombre autorizado, sin datos identificatorios de ningún NNA.
```

**HU-20 — Conversar sin dejar rastro**  
*Como* visitante en modo abierto, *quiero* borrar mi conversación de la pantalla en un toque y saber que no se guardó en el servidor, *para* proteger mi privacidad en dispositivos compartidos.  
*Requerimientos asociados:* `PRI-05`, `RNF-18`. *Trazabilidad:* `intent.md` §5 · `idsd.md` Incremento 2.
```gherkin
Dado que una persona mantiene una conversación activa en modo abierto
Cuando pulsa "Borrar conversación" o cierra la pestaña del navegador
Entonces se limpia de inmediato el historial efímero del dispositivo
Y no existe registro alguno de esa conversación asociado a la persona en la base de datos ni en los logs del servidor.
```

---

### Épica E5 — Cuentas, invitaciones y privacidad

**HU-21 — Activar cuenta con el enlace de la dupla**  
*Como* familia invitada por mi dupla psicosocial, *quiero* crear mi cuenta usando el enlace de un solo uso recibido, *para* acceder al modo familia con mi dupla ya vinculada.  
*Requerimientos asociados:* `RNF-10`, `PRI-02`, `PRI-03`. *Trazabilidad:* `intent.md` §3 (Carolina, Daniela) · `idsd.md` Incremento 3.
```gherkin
Dado que una dupla generó un enlace de invitación vigente y no utilizado
Cuando la familia abre el enlace, ingresa correo y contraseña segura, acepta el consentimiento informado y verifica su correo electrónico
Entonces la cuenta queda activa y asociada a esa dupla, el enlace queda marcado como usado e inutilizable y la contraseña se almacena cifrada con Argon2 o bcrypt.
```

**HU-22 — Consentimiento informado versionado**  
*Como* familia que activa su cuenta, *quiero* leer y aceptar un consentimiento informado en lenguaje simple antes de registrarme, *para* conocer exactamente qué datos se tratan, por cuánto tiempo y cuáles son mis derechos bajo la Ley 21.719.  
*Requerimientos asociados:* `PRI-03`, `PRI-11`, `RNF-07`. *Trazabilidad:* `intent.md` §5 · `idsd.md` Incremento 3.
```gherkin
Dado que la familia está completando el registro por invitación
Cuando visualiza el formulario de activación
Entonces no puede finalizar el registro sin marcar la aceptación expresa del consentimiento informado vigente
Y el sistema registra la versión exacta del texto y la fecha y hora de aceptación.
```

**HU-23 — Sesión segura y recuperación de contraseña**  
*Como* persona con cuenta en la plataforma, *quiero* iniciar sesión de forma segura y recuperar mi contraseña con un enlace temporal si la olvido, *para* proteger mi cuenta sin quedar bloqueada.  
*Requerimientos asociados:* `RNF-10`, `RNF-12`. *Trazabilidad:* `intent.md` §5 · `idsd.md` Incremento 3.
```gherkin
Dado que una persona registrada solicita recuperar su contraseña desde la pantalla de acceso
Cuando ingresa su correo electrónico
Entonces el sistema responde sin revelar si la cuenta existe y, en caso de existir, envía un enlace de un solo uso válido exactamente por 60 minutos
Y una vez usada o expirada la ventana de 60 minutos, el enlace es rechazado.
```

**HU-24 — Historial propio por 90 días**  
*Como* familia de acogida con cuenta, *quiero* revisar mis conversaciones de los últimos 90 días y saber que las más antiguas se eliminan automáticamente, *para* retomar orientaciones útiles sin acumular datos indefinidamente.  
*Requerimientos asociados:* `PRI-05`, `PRI-09`. *Trazabilidad:* `intent.md` §3 (Carolina), §5 · `idsd.md` Incremento 3.
```gherkin
Dado que la familia inició sesión en modo familia
Cuando accede a su historial
Entonces visualiza únicamente sus propias conversaciones dentro del plazo configurado (90 días por defecto)
Y un proceso automático elimina de forma definitiva toda conversación cuya fecha de expiración se haya cumplido.
```

**HU-25 — Descargar y borrar datos propios**  
*Como* titular de una cuenta familia, *quiero* descargar una copia de mis datos y poder borrar mi cuenta completa en cualquier momento, *para* ejercer directamente mis derechos de portabilidad y supresión.  
*Requerimientos asociados:* `PRI-04`, `PRI-05`. *Trazabilidad:* `intent.md` §5 · `idsd.md` Incremento 3.
```gherkin
Dado que una familia autenticada accede a la configuración de privacidad de su cuenta
Cuando pulsa "Descargar mis datos" obtiene un archivo portable con su perfil, consentimientos e historial propio
Y cuando confirma "Eliminar mi cuenta y todos mis datos", el sistema cierra su sesión y borra definitivamente su cuenta, perfil e historial, conservando únicamente métricas agregadas ya anonimizadas.
```

**HU-26 — Seguir usando el asistente tras el egreso**  
*Como* familia que ya concluyó el acogimiento y fue desvinculada por su dupla, *quiero* conservar acceso a mi cuenta y al asistente, *para* recibir apoyo en el periodo posterior al egreso sin perder mi historial.  
*Requerimientos asociados:* `PRI-04`, `PRI-05`. *Trazabilidad:* `intent.md` §5 · `idsd.md` Incremento 3 y 5.
```gherkin
Dado que una dupla desvinculó la cuenta de una familia tras el egreso del NNA
Cuando la familia vuelve a iniciar sesión
Entonces mantiene acceso completo al asistente, a su perfil y a su historial vigente de 90 días
Y la tarjeta de contacto de la dupla anterior deja de mostrarse, habilitando orientaciones de acompañamiento posterior al egreso.
```

---

### Épica E6 — Acompañamiento por etapa

**HU-27 — Perfil de etapa opcional de tres preguntas**  
*Como* familia de acogida con cuenta, *quiero* responder opcionalmente tres preguntas breves (mes y año de inicio, tramo de edad del NNA y tipo de acogimiento), *para* recibir orientación pertinente sin entregar datos identificatorios del NNA.  
*Requerimientos asociados:* `PRI-01`, `PRI-02`, `S-10`. *Trazabilidad:* `intent.md` §2, §5 · `idsd.md` Incremento 5.
```gherkin
Dado que la familia accede a su perfil en modo familia
Cuando completa o edita las tres preguntas opcionales (mes y año de inicio, tramo 0-2 / 3-5 / 6-11 / 12-17 y tipo externa/extensa)
Entonces el sistema guarda exclusivamente esos datos y hereda la región desde la dupla sin pedir nombre, RUT, fecha de nacimiento ni dirección del NNA
Y la familia puede omitir o borrar su perfil en cualquier momento.
```

**HU-28 — Respuestas ajustadas al perfil**  
*Como* familia que completó su perfil de etapa, *quiero* que las respuestas del asistente se adapten al tramo de edad del NNA y al tipo de acogimiento, *para* recibir pautas prácticas relevantes para mi realidad actual.  
*Requerimientos asociados:* `PRI-02`, `COR-03`, `COR-04`, `RNF-08`. *Trazabilidad:* `intent.md` §3 (Carolina, Rosa) · `idsd.md` Incremento 5.
```gherkin
Dado que la familia declaró en su perfil un tramo de edad (por ejemplo, 3-5 años) y tipo de acogimiento (externa o extensa)
Cuando formula una consulta general como "¿Qué hago cuando no quiere dormir?"
Entonces el recuperador y el generador priorizan pautas acordes a ese tramo de edad y contexto sin omitir citas verificables ni normativa aplicable.
```

**HU-29 — Línea de tiempo respetuosa (sin alertas tras 18 meses)**  
*Como* familia de acogida, *quiero* ver una línea de tiempo visual de las etapas del acogimiento basada en mi mes y año de inicio, *para* anticipar qué esperar sin sentirme juzgada si el proceso supera los 18 meses.  
*Requerimientos asociados:* `S-07`, `RNF-05`, `RNF-06`. *Trazabilidad:* `intent.md` §5 · `idsd.md` Incremento 5.
```gherkin
Dado que una familia registró su mes y año de inicio en su perfil de etapa
Cuando consulta su línea de tiempo, incluso habiendo transcurrido más de 18 meses desde el inicio
Entonces visualiza hitos orientadores y recursos sugeridos por etapa en tono empático
Y el sistema presenta los 18 meses solo como referencia técnica, sin mostrar jamás alertas rojas, avisos de atraso ni mensajes de incumplimiento.
```

**HU-30 — Sugerencias según etapa**  
*Como* familia de acogida en modo familia, *quiero* recibir temas sugeridos coherentes con la etapa del acogimiento y el tramo de edad del NNA, *para* prepararme proactivamente ante desafíos venideros.  
*Requerimientos asociados:* `PRI-02`, `COR-02`, `COR-03`. *Trazabilidad:* `intent.md` §2, §3 (Carolina) · `idsd.md` Incremento 5.
```gherkin
Dado que la familia tiene un perfil de etapa activo (por ejemplo, mes 13 con niño de 3-5 años)
Cuando abre la pantalla principal del asistente
Entonces las tarjetas de temas sugeridos priorizan contenidos relevantes para esa etapa (como consolidación del vínculo, manejo emocional y preparación de transiciones).
```

**HU-31 — Apoyo posterior al egreso**  
*Como* familia que vivió el egreso del NNA, *quiero* acceder a orientación específica sobre duelo del cuidador, autocuidado y cierre respetuoso, *para* atravesar esta etapa acompañada.  
*Requerimientos asociados:* `COR-02`, `RNF-07`, `RNF-08`. *Trazabilidad:* `intent.md` §1, §5 · `idsd.md` Incremento 5.
```gherkin
Dado que la familia marca estado de egreso en su perfil o fue desvinculada por su dupla tras finalizar el acogimiento
Cuando consulta el asistente o sus temas sugeridos
Entonces el sistema prioriza recursos de CAT-02 y CAT-03 sobre duelo, autocuidado del cuidador y transición respetuosa con sus citas verificables.
```

---

### Épica E7 — Respuestas visuales y accesibles

**HU-32 — Pasos como tarjetas con cita individual**  
*Como* cuidador en medio de una situación cotidiana exigente, *quiero* ver los pasos prácticos como tarjetas visuales cortas y ordenadas, *para* leer y actuar sin abrumarme con bloques largos de texto.  
*Requerimientos asociados:* `RNF-05`, `RNF-06`, `RNF-07`, `RNF-08`, `COR-11`. *Trazabilidad:* `intent.md` §2, §3 (Rosa) · `idsd.md` Incremento 6.
```gherkin
Dado que el asistente responde una consulta práctica que conlleva pasos accionables
Cuando entrega la respuesta en pantalla
Entonces organiza las acciones en un máximo de seis tarjetas visuales numeradas, legibles desde 360 px sin desplazamiento horizontal
Y cada tarjeta muestra explícitamente su propia cita verificable al documento de origen.
```

**HU-33 — Lenguaje simple y glosario desplegable**  
*Como* cuidador sin formación jurídica o clínica, *quiero* leer respuestas en lenguaje simple con definiciones desplegables para los términos técnicos, *para* comprender mis derechos y pautas sin confusión.  
*Requerimientos asociados:* `RNF-06`, `RNF-07`. *Trazabilidad:* `intent.md` §3 (Rosa), §5 · `idsd.md` Incremento 6.
```gherkin
Dado que una respuesta del asistente menciona un término técnico o legal del glosario institucional (por ejemplo, "medida de protección" o "co-regulación")
Cuando la persona toca o enfoca con teclado el término resaltado
Entonces se despliega una explicación breve en español de Chile accesible sin abandonar la conversación.
```

**HU-34 — Escuchar y dictar en el navegador**  
*Como* cuidador con dificultad para leer textos largos o escribir en el celular, *quiero* escuchar las respuestas en voz alta y dictar mis preguntas, *para* usar el asistente con comodidad.  
*Requerimientos asociados:* `RNF-05`, `RNF-06`, `PRI-05`. *Trazabilidad:* `intent.md` §3 (Rosa), §5 · `idsd.md` Incremento 6.
```gherkin
Dado que la persona accede desde un navegador compatible con Web Speech API
Cuando pulsa "Escuchar" en una respuesta, el navegador lee el texto en voz alta en español con controles de pausa y detención
Y cuando pulsa el botón de micrófono, puede dictar su consulta, revisarla como texto editable y decidir cuándo enviarla (mostrando degradación limpia si el navegador no soporta dictado).
```

**HU-35 — Infografías curadas sin imágenes generadas**  
*Como* cuidador visual, *quiero* ver infografías claras aprobadas por el Observatorio cuando acompañen un tema consultado, *para* recordar las pautas clave fácilmente.  
*Requerimientos asociados:* `RNF-06`, `S-09`. *Trazabilidad:* `intent.md` §2, §5 · `idsd.md` Incremento 6 y 7.
```gherkin
Dado que existe una infografía activa cargada por el curador asociada a la categoría o tema respondido
Cuando el asistente muestra la respuesta
Entonces adjunta la infografía curada con su texto alternativo completo y cita de origen
Y el sistema nunca solicita generación de imágenes a un modelo de IA.
```

---

### Épica E8 — Gestión de contenido (Backoffice — Curador)

**HU-36 — Cargar documento con metadatos obligatorios**  
*Como* curador de contenido del Observatorio, *quiero* subir documentos públicos o autorizados completando sus metadatos obligatorios, *para* ampliar el corpus de forma trazable y sin intervención de desarrolladores.  
*Requerimientos asociados:* `COR-01`, `COR-06`, `COR-07`, `COR-09`, `COR-10`, `RNF-16`. *Trazabilidad:* `intent.md` §3 (María) · `idsd.md` Incremento 7.
```gherkin
Dado que un curador autenticado con 2FA accede a la biblioteca del backoffice
Cuando carga un archivo completando todos los metadatos obligatorios de COR-06 (id, título, autores, año, país, tipo, categoría, prioridad, vigencia, enlace y licencia)
Entonces el pipeline valida duplicados (COR-09), audita ausencia de teléfonos de emergencia (COR-10), antepone encabezados contextuales (COR-07), genera embeddings y publica los fragmentos
Y si falta un metadato obligatorio o se detectan números de emergencia sin depurar, rechaza la publicación indicando el error exacto.
```

**HU-37 — Categorizar, priorizar y marcar vigencia sin revectorizar**  
*Como* curador de contenido, *quiero* editar la categoría, prioridad o estado de vigencia de un documento ya indexado sin recomputar sus vectores, *para* mantener actualizada la normativa de forma ágil.  
*Requerimientos asociados:* `COR-04`, `COR-06`, `RNF-16`. *Trazabilidad:* `intent.md` §3 (María) · `idsd.md` Incremento 7.
```gherkin
Dado que un documento se encuentra indexado en la tabla documentos y vectores_rag_fae
Cuando el curador modifica su categoría (CAT-01 a CAT-05), nivel de prioridad (1 a 5) o vigencia (vigente, diferida o derogada con nota)
Entonces el cambio se refleja inmediatamente en las consultas del recuperador sin ejecutar revectorización ni desplegar código, quedando registrado en la auditoría inmutable.
```

**HU-38 — Retirar o reemplazar documentos**  
*Como* curador de contenido, *quiero* retirar un documento obsoleto o reemplazarlo por una versión actualizada, *para* evitar respuestas basadas en información desactualizada o duplicada.  
*Requerimientos asociados:* `COR-09`, `RNF-16`, `HU-47`. *Trazabilidad:* `intent.md` §3 (María) · `idsd.md` Incremento 7.
```gherkin
Dado que un documento activo requiere retiro o reemplazo por una nueva edición
Cuando el curador ejecuta el retiro o sube la versión sustitutiva
Entonces los fragmentos anteriores dejan de recuperarse de inmediato en el asistente, no se generan duplicados y la operación queda asentada en la auditoría inmutable.
```

**HU-39 — Gestionar canales de derivación**  
*Como* curador de contenido, *quiero* administrar desde el backoffice los canales nacionales y regionales de emergencia y actualizar la capa de establecimientos Minsal, *para* asegurar que ningún número provenga del corpus ni quede desactualizado.  
*Requerimientos asociados:* `COR-10`, `RNF-02`, `RNF-16`, `S-06`, `S-11`. *Trazabilidad:* `intent.md` §3 (María), §5 · `idsd.md` Incremento 7.
```gherkin
Dado que el curador accede al módulo de canales de derivación
Cuando agrega, edita o desactiva un canal o importa una actualización del catálogo Minsal de urgencias
Entonces los cambios se reflejan de inmediato en la tarjeta de ayuda y en el archivo de catálogo descargable del cliente, preservando siempre 131 y 133 en las dos primeras posiciones y registrando la acción en auditoría.
```

**HU-40 — Cola de revisión de respuestas no útiles**  
*Como* curador de contenido, *quiero* revisar las preguntas cuyas respuestas fueron calificadas como no útiles de manera anonimizada, *para* detectar vacíos bibliográficos o errores de recuperación.  
*Requerimientos asociados:* `PRI-06`, `PRI-09`, `RNF-11`. *Trazabilidad:* `intent.md` §3 (María), §5 · `idsd.md` Incremento 7.
```gherkin
Dado que una respuesta fue marcada como "No útil" por una persona usuaria
Cuando el curador abre la cola de revisión
Entonces visualiza la pregunta ya anonimizada (sin nombres, RUT, teléfonos, correos ni direcciones), la respuesta entregada y las citas usadas, pero jamás la identidad de la cuenta ni el resto de la conversación
Y puede marcar el caso como resuelto con una nota editorial interna.
```

**HU-41 — Gestionar infografías y testimonios**  
*Como* curador de contenido, *quiero* cargar infografías curadas con texto alternativo y publicar testimonios con respaldo de autorización, *para* enriquecer visualmente el asistente sin violar accesibilidad ni derechos de imagen.  
*Requerimientos asociados:* `RNF-06`, `RNF-16`, `S-09`, `PRI-01`. *Trazabilidad:* `intent.md` §3 (María) · `idsd.md` Incremento 7.
```gherkin
Dado que el curador ingresa a la gestión de recursos visuales y testimonios
Cuando intenta publicar una infografía sin texto alternativo o un testimonio sin referencia de autorización
Entonces el sistema impide la publicación hasta completar dichos campos obligatorios
Y una vez publicados, aparecen únicamente los recursos curados activos en las vistas correspondientes.
```

---

### Épica E9 — Gestión de duplas e invitaciones (Backoffice — Curador / Admin / Dupla)

**HU-42 — Registrar y dar de baja duplas**  
*Como* curador o administrador técnico, *quiero* registrar, editar y dar de baja duplas psicosociales y sus integrantes, *para* controlar qué programas FAE pueden invitar familias y aparecer en el buscador regional.  
*Requerimientos asociados:* `RNF-11`, `RNF-12`, `HU-47`. *Trazabilidad:* `intent.md` §3 (Daniela, María) · `idsd.md` Incremento 3.
```gherkin
Dado que un curador o administrador técnico accede al módulo de duplas
Cuando crea una dupla con nombre de programa FAE, región, contacto, horario e integrantes con cuenta propia
Entonces la dupla queda habilitada para iniciar sesión con 2FA y emitir invitaciones, y el programa aparece en el buscador público por región
Y al dar de baja una dupla, sus integrantes pierden acceso al backoffice sin afectar el historial de las familias ya creadas.
```

**HU-43 — Mantener contacto y horario de la dupla**  
*Como* integrante de una dupla psicosocial, *quiero* actualizar el teléfono/WhatsApp, correo y horario de atención de mi dupla, *para* que mis familias siempre vean información vigente.  
*Requerimientos asociados:* `RNF-11`, `RNF-12`, `RNF-16`. *Trazabilidad:* `intent.md` §3 (Daniela) · `idsd.md` Incremento 3.
```gherkin
Dado que una integrante de dupla inicia sesión con 2FA en el backoffice
Cuando modifica su teléfono, correo o horario de atención y guarda los cambios
Entonces las familias vinculadas a esa dupla ven de inmediato los datos actualizados en su panel y en el Puente a la dupla
Y la dupla no puede editar los datos de otras duplas ni acceder a conversaciones de familias.
```

**HU-44 — Enviar y revocar enlaces de invitación con etiqueta**  
*Como* integrante de una dupla psicosocial, *quiero* generar enlaces de invitación de un solo uso con una etiqueta interna y revocarlos si es necesario, *para* incorporar ordenadamente a mis familias al modo familia.  
*Requerimientos asociados:* `RNF-10`, `RNF-11`, `PRI-01`. *Trazabilidad:* `intent.md` §3 (Daniela) · `idsd.md` Incremento 3.
```gherkin
Dado que una dupla autenticada accede a su módulo de invitaciones
Cuando genera un enlace de invitación indicando una etiqueta interna opcional
Entonces el sistema crea un token criptográfico de un solo uso con vencimiento por defecto de 30 días (configurable) y muestra el enlace para enviarlo por el canal externo de la dupla
Y la dupla puede revocar cualquier invitación pendiente antes de que sea usada, invalidándola de inmediato.
```

**HU-45 — Desvincular una familia tras el egreso**  
*Como* integrante de una dupla psicosocial, *quiero* desvincular a una familia cuando concluye el acompañamiento del programa, *para* cerrar el vínculo operativo sin quitarle acceso al asistente.  
*Requerimientos asociados:* `RNF-11`, `PRI-04`, `HU-26`. *Trazabilidad:* `intent.md` §3 (Daniela) · `idsd.md` Incremento 3.
```gherkin
Dado que una familia figura vinculada a la dupla actual
Cuando la dupla ejecuta la desvinculación de esa cuenta
Entonces se remueve la asociación con la dupla (dejando de exhibir su contacto) pero la familia conserva su cuenta, perfil e historial propio
Y el evento queda registrado en la auditoría inmutable.
```

---

### Épica E10 — Administración técnica y calidad (Backoffice — Admin. técnico)

**HU-46 — Gestionar usuarios y roles con segundo factor**  
*Como* administrador técnico, *quiero* administrar cuentas de backoffice, asignar roles mínimos y exigir segundo factor de autenticación, *para* proteger la plataforma contra accesos no autorizados.  
*Requerimientos asociados:* `RNF-10`, `RNF-11`, `RNF-12`. *Trazabilidad:* `intent.md` §3 · `idsd.md` Incremento 8.
```gherkin
Dado que el administrador técnico crea o modifica una cuenta con rol dupla, curador o admin_tecnico
Cuando esa cuenta intenta ingresar al backoffice
Entonces el sistema exige configurar y validar un segundo factor (TOTP) y cierra automáticamente la sesión tras 30 minutos de inactividad.
```

**HU-47 — Consultar registro de auditoría inmutable**  
*Como* administrador técnico, *quiero* auditar todas las acciones críticas realizadas en el backoffice mediante un registro inmutable sin texto de conversaciones, *para* garantizar trazabilidad y cumplimiento normativo.  
*Requerimientos asociados:* `RNF-18`, `PRI-09`, `PRI-12`. *Trazabilidad:* `intent.md` §5 · `idsd.md` Incremento 8.
```gherkin
Dado que se ejecutan acciones administrativas (altas/bajas de duplas, cambios de corpus, canales, roles o parámetros)
Cuando el administrador técnico consulta el registro de auditoría
Entonces visualiza quién, cuándo y sobre qué entidad actuó, sin posibilidad técnica de editar o borrar filas del registro y sin que aparezca texto alguno de conversaciones de usuarios.
```

**HU-48 — Modificar parámetros sin desplegar código**  
*Como* administrador técnico, *quiero* ajustar parámetros operacionales (umbral de similitud, proveedor y modelo activo, límites de tasa, días de retención y tope de presupuesto) desde el backoffice, *para* operar el sistema con agilidad y control.  
*Requerimientos asociados:* `RNF-14`, `RNF-16`, `RNF-17`, `RNF-19`. *Trazabilidad:* `intent.md` §4 · `idsd.md` Incremento 8.
```gherkin
Dado que el administrador técnico modifica un parámetro en parametros_sistema mediante el backoffice
Cuando guarda la nueva configuración válida
Entonces el backend aplica el parámetro actualizado sin requerir redespliegue de código y registra el cambio en auditoria_inmutable.
```

**HU-49 — Ejecutar evaluación con el set de preguntas**  
*Como* administrador técnico, *quiero* correr el set de evaluación (golden set) y revisar el historial de métricas antes de cada cambio relevante, *para* confirmar que no hay regresiones ni falsos negativos en casos rojo.  
*Requerimientos asociados:* `RNF-08`, `RNF-09`, `RNF-13`. *Trazabilidad:* `intent.md` §4 · `idsd.md` Incremento 8.
```gherkin
Dado que existe un set de evaluación versionado con preguntas verdes, amarillas, rojas y adversarias
Cuando el administrador técnico ejecuta una corrida de evaluación
Entonces el sistema reporta el porcentaje de recuperación Top-5 (meta >= 80 %), porcentaje de citas (meta 100 %), falsos negativos en rojo (meta = 0) y comparativa respecto de la corrida anterior.
```

**HU-50 — Monitorear disponibilidad y costos**  
*Como* administrador técnico, *quiero* visualizar la disponibilidad, tiempos de respuesta y consumo mensual estimado del proveedor de modelos con alertas al 80 % del tope, *para* prevenir caídas y sobrecostos.  
*Requerimientos asociados:* `RNF-01`, `RNF-03`, `RNF-18`, `RNF-19`, `R-08`. *Trazabilidad:* `intent.md` §4 · `idsd.md` Incremento 8.
```gherkin
Dado que el sistema registra métricas operacionales sin contenido de conversaciones y existe un tope mensual configurado
Cuando el gasto acumulado alcanza el 80 % del límite mensual o la latencia p95 supera los umbrales de RNF-03
Entonces el panel muestra el estado de alerta y notifica al administrador técnico, permitiendo activar medidas de contención antes de superar el presupuesto.
```

---

### Épica E11 — Panel de brechas (Backoffice — Curador y Admin. técnico)

**HU-51 — Ver temas más consultados con umbral de privacidad**  
*Como* curador del Observatorio o administrador técnico, *quiero* ver los temas y categorías más consultados de forma agregada y anónima sin mostrar grupos menores a 5 consultas, *para* orientar nuevas guías y capacitaciones sin arriesgar reidentificación.  
*Requerimientos asociados:* `PRI-06`, `PRI-07`, `PRI-09`. *Trazabilidad:* `intent.md` §1, §2, §3 (María) · `idsd.md` Incremento 9.
```gherkin
Dado que existen métricas anónimas acumuladas por categoría y tramo de edad
Cuando el curador o el administrador técnico abre el panel de brechas aplicando filtros de fecha o categoría
Entonces el sistema muestra únicamente agregados cuyos conteos sean iguales o superiores a 5 consultas, suprimiendo o agrupando cualquier celda menor a 5.
```

**HU-52 — Ver preguntas sin respuesta agrupadas por similitud**  
*Como* curador del Observatorio, *quiero* ver las preguntas que no obtuvieron evidencia suficiente agrupadas automáticamente por similitud semántica, *para* priorizar qué bibliografía falta incorporar al corpus.  
*Requerimientos asociados:* `PRI-06`, `PRI-07`, `PRI-09`, `COR-02`. *Trazabilidad:* `intent.md` §1, §3 (María) · `idsd.md` Incremento 9.
```gherkin
Dado que existen consultas registradas con sin_evidencia = TRUE previamente anonimizadas
Cuando el panel calcula los grupos de brechas
Entonces agrupa semánticamente las consultas similares y despliega solo aquellos clústeres con 5 o más ocurrencias, sin datos personales ni enlace a ninguna cuenta.
```

**HU-53 — Exportar brechas agregadas y anónimas en CSV**  
*Como* curador del Observatorio, *quiero* descargar los indicadores agregados del panel de brechas en formato CSV, *para* analizarlos en informes académicos e institucionales.  
*Requerimientos asociados:* `PRI-06`, `PRI-07`, `PRI-09`. *Trazabilidad:* `intent.md` §2, §3 (María) · `idsd.md` Incremento 9.
```gherkin
Dado que el curador o administrador técnico visualiza el panel de brechas
Cuando pulsa "Exportar CSV"
Entonces descarga un archivo CSV que respeta estrictamente el umbral mínimo de 5 consultas por fila y no contiene identificadores de cuenta, nombres, RUT, teléfonos, correos ni textos sin anonimizar.
```

---

### Épica E12 — Capacidades del Incremento v2 (`HU-55` a `HU-61`)

**HU-55 — Ver establecimientos y unidades policiales cercanos a 2 km**  
*Como* familia de acogida o visitante en una urgencia de salud o posible delito, *quiero* ubicar los establecimientos de salud (CESFAM, CECOSF, SAPU, SAR, SUR, hospitales con urgencia), comisarías de Carabineros, cuarteles de la PDI y OPD dentro de un radio configurable de 2 km, *para* acudir rápido a ayuda presencial sin compartir mi ubicación con el servidor.  
*Relación:* Extiende `HU-10` y `HU-54`. *Requerimientos asociados:* `PRI-13`, `RNF-02`, `RNF-04`, `RNF-05`, `HU-48`. *Trazabilidad:* `intent.md` §3 (Carolina, Rosa), §5 · `idsd.md` `ADR-09`, `ADR-14`.
```gherkin
Dado que toco «Ver ayuda cercana» y acepto el permiso de ubicación en el navegador
Cuando se calcula la cercanía con la fórmula de Haversine contra el listado estático regional descargado al dispositivo
Entonces los teléfonos 131 y 133 aparecen siempre antes que cualquier listado o mapa
Y veo los establecimientos dentro del radio configurado (2 km por defecto) con nombre, tipo, dirección, horario y distancia real, ordenados por tipo según contexto (salud vs. delito) y luego por distancia
Y si no existen resultados dentro de 2 km (por ejemplo en zona rural) el sistema muestra el establecimiento más cercano disponible con su distancia real y ofrece selector de región y comuna
Y el botón «Cómo llegar» abre el mapa enviando únicamente la dirección o coordenadas del destino
Y ninguna petición HTTP al servidor contiene mis coordenadas y mi ubicación se descarta de memoria al terminar.
```

**HU-56 — Botón de inicio persistente**  
*Como* persona usuaria del asistente en modo invitado o familia, *quiero* contar con un botón «Inicio» siempre visible en el encabezado, distinto del botón de ayuda inmediata, *para* volver a la pantalla inicial con los temas sugeridos sin perder la conversación en curso.  
*Relación:* `E1`, `HU-06`, `HU-30`. *Requerimientos asociados:* `RNF-05`, `RNF-06`. *Trazabilidad:* `intent.md` §3 (Rosa), §5 · `idsd.md` Paso 2.
```gherkin
Dado que tengo una conversación activa en cualquier pantalla del asistente
Cuando activo el botón «Inicio» del encabezado (por clic, toque o teclado)
Entonces vuelvo a la pantalla inicial con los temas sugeridos y, en modo familia, con sugerencias acordes a la etapa
Y la conversación en curso no se borra ni se pierde, permaneciendo accesible desde «Mis conversaciones» y mediante un botón visible «Volver a mi conversación»
Y el botón «Inicio» es visualmente distinto del botón de ayuda inmediata, cumple contraste WCAG 2.1 AA y ofrece un área táctil mínima de 44×44 px en móviles.
```

**HU-57 — Pantalla de emergencia serena con pasos breves**  
*Como* persona cuidadora que enfrenta una crisis grave o desborde, *quiero* ver una pantalla de emergencia serena, rápida y con pasos muy cortos, *para* llamar de inmediato al servicio que corresponde sin entrar en pánico ni responder preguntas innecesarias.  
*Relación:* Extiende `HU-08` y `HU-10`. *Requerimientos asociados:* `RNF-02`, `RNF-06`, `RNF-07`, `RNF-09`, `COR-10`. *Trazabilidad:* `intent.md` §5 · `idsd.md` `ADR-05`, `ADR-14`.
```gherkin
Dado que el clasificador determinista asigna nivel rojo a un mensaje (o la persona toca el botón de ayuda inmediata)
Cuando se muestra la pantalla de emergencia dedicada
Entonces los botones de llamada oficiales aplicables al subtipo (131, 133, 134, 147, *4141) aparecen primero, grandes y con una sola acción por botón
Y el mensaje de contención y los 3 pasos breves provienen exclusivamente de la configuración (`guiones_contencion` / `contenidos_emergencia.json`) y nunca del LLM
Y ningún canal en estado `por_validar` se muestra a la persona
Y la pantalla aparece en menos de 1 segundo incluso con el proveedor LLM caído
Y no se solicita ningún dato personal, no hay parpadeos ni mayúsculas sostenidas, y debajo se ofrece sin insistir el Puente a la dupla (≤ 120 palabras), la ayuda cercana y, en modo familia, el contacto de su dupla.
```

**HU-58 — Acceso diferenciado: invitado, familia y administración**  
*Como* persona visitante, familia de acogida o integrante del backoffice, *quiero* ingresar mediante una pantalla de acceso con tres entradas claras en lenguaje simple, *para* acceder exactamente a las funciones que me corresponden con seguridad adecuada a cada rol.  
*Relación:* Extiende `HU-16`, `HU-21`, `HU-23` y `HU-46`. *Requerimientos asociados:* `RNF-10`, `RNF-11`, `RNF-12`, `RNF-14`, `PRI-05`, `PRI-09`. *Trazabilidad:* `intent.md` §3, §5 · `idsd.md` `ADR-11`, `ADR-12`.
```gherkin
Dado que abro la pantalla de acceso del Asistente FAE
Cuando visualizo las opciones disponibles
Entonces la entrada «Invitado» es la opción más visible y abre el modo abierto sin pedir cuenta ni datos personales, sujeta a límite de consultas y verificación anti-bots
Y la entrada «Familia» permite iniciar sesión con correo y contraseña, recuperar contraseña con enlace de un solo uso de 60 minutos o activar cuenta únicamente mediante enlace de invitación emitido por la dupla (sin registro libre)
Y la entrada «Administración» exige correo, contraseña con hash Argon2/bcrypt o scrypt y segundo factor TOTP obligatorio para los roles dupla psicosocial, curador de contenido y administrador técnico, aplicando bloqueo temporal ante fuerza bruta, matriz RBAC y cierre automático tras 30 minutos de inactividad.
```

**HU-59 — Identidad visual con logo USS**  
*Como* institución contraparte (Observatorio de Familias de Acogida USS), *quiero* que la interfaz muestre el logo oficial de la Universidad San Sebastián en el encabezado y como favicon con tokens de diseño centralizados, *para* reforzar la confianza institucional con un estilo cercano y accesible.  
*Requerimientos asociados:* `RNF-05`, `RNF-06`. *Trazabilidad:* `intent.md` §2, §5 · `idsd.md` Paso 2.
```gherkin
Dado que accedo a cualquier pantalla (inicio, asistente, acceso o backoffice) en móvil desde 360 px o escritorio
Cuando se carga el encabezado y el documento HTML
Entonces se muestra el logo oficial desde `assets/branding/` (o un marcador de posición claramente identificado si el archivo oficial aún no ha sido provisto, sin recrearlo por código ni descargarlo de internet) junto con el favicon
Y la imagen posee texto alternativo descriptivo, contraste WCAG 2.1 AA en modo claro y oscuro, y al activarla navega a la pantalla de inicio.
```

**HU-60 — Extracción anónima de palabras clave**  
*Como* sistema de analítica ética del Observatorio, *quiero* extraer y agregar términos clave anonimizados únicamente de consultas verdes y amarillas, *para* detectar temas recurrentes sin almacenar texto completo ni exponer datos personales.  
*Relación:* `E11`. *Requerimientos asociados:* `PRI-06`, `PRI-07`, `PRI-09`, `RNF-18`. *Trazabilidad:* `intent.md` §5 · `idsd.md` `ADR-13`.
```gherkin
Dado que se procesa una consulta del asistente
Cuando su nivel de semáforo es verde o amarillo
Entonces el sistema remueve primero todo dato personal (nombres, RUT, teléfonos, correos, direcciones), normaliza/lematiza en español, elimina palabras vacías, extrae términos y frases frecuentes y acumula únicamente el conteo por término, categoría (CAT-01 a CAT-05), tramo de edad opcional, semana ISO y nivel de semáforo sin vínculo a cuenta ni texto original
Pero si la consulta tiene nivel rojo
Entonces no se extrae ni almacena ningún término clave y solo se incrementa el contador agregado de casos rojo.
```

**HU-61 — Nube de preguntas para curador y administrador técnico**  
*Como* curador del Observatorio o administrador técnico, *quiero* visualizar una nube de preguntas accesible y exportable en CSV sobre las palabras clave agregadas, *para* identificar qué necesitan más las familias y qué brechas documentales priorizar sin leer ninguna conversación.  
*Relación:* Extiende `HU-51`, `HU-52` y `HU-53`. *Requerimientos asociados:* `PRI-06`, `PRI-07`, `PRI-09`, `RNF-06`, `RNF-11`. *Trazabilidad:* `intent.md` §1, §3 (María) · `idsd.md` `ADR-13`.
```gherkin
Dado que un usuario autenticado con rol curador o administrador técnico abre el panel de nube de preguntas
Cuando aplica filtros por período, categoría, tramo de edad o nivel de semáforo
Entonces el sistema oculta estrictamente cualquier término o grupo con menos de 5 consultas (umbral PRI-07)
Y muestra tanto la nube visual (tamaño proporcional a la frecuencia y contraste WCAG 2.1 AA) como una tabla alternativa ordenada por frecuencia para lectores de pantalla
Y al seleccionar un término muestra su conteo, tendencia semanal y preguntas «sin respuesta» anonimizadas relacionadas
Y al pulsar «Exportar CSV» descarga solo filas agregadas con conteo >= 5 y 0 datos personales
Y si una dupla psicosocial o una familia intenta acceder al endpoint recibe HTTP 403.
```

---

## 10. Requerimientos no funcionales, de privacidad y del corpus

Cada requerimiento posee un identificador estable, criterio verificable, método de prueba concreto y trazabilidad hacia [`intent.md`](./intent.md) e [`idsd.md`](./idsd.md).

### 10.1 Requerimientos no funcionales (`RNF-01` a `RNF-20`)

| ID | Categoría | Requerimiento y criterio de verificación | Método de prueba concreto | Trazabilidad |
|---|---|---|---|---|
| **RNF-01** | Disponibilidad | Operación 24/7 con disponibilidad mensual ≥ 99 % | Monitoreo sintético cada 1 min sobre `/api/v1/health` y reporte mensual de uptime | `intent.md` §1, §4 · Inc. 8, 10 |
| **RNF-02** | Disponibilidad | Ante caída del LLM, botón de ayuda y tarjeta de canales siguen cargando | Prueba de caos: bloquear endpoint LLM y verificar carga 200 OK de `/api/v1/canales` y respaldo local en cliente | `intent.md` §4, §5 · Inc. 1, 10 |
| **RNF-03** | Rendimiento | Streaming visible en < 3 s y respuesta completa en < 10 s (p95) | Pruebas de latencia automatizadas (Locust/k6) midiendo TTFB/primer token y tiempo total en percentil 95 | `intent.md` §4 · Inc. 1, 10 |
| **RNF-04** | Rendimiento | Carga inicial usable en < 5 s con red 3G simulada | Auditoría Lighthouse / Playwright con perfil *Slow 3G* midiendo FCP, LCP y TTI | `intent.md` §3 (Rosa), §4 · Inc. 6, 10 |
| **RNF-05** | Usabilidad | Diseño mobile-first sin desplazamiento horizontal desde 360 px | Pruebas E2E Playwright en viewport 360×800 verificando `scrollWidth <= clientWidth` en todas las vistas | `intent.md` §3, §5 · Inc. 1–6, 10 |
| **RNF-06** | Accesibilidad | Conformidad WCAG 2.1 AA (contraste, teclado, alt, tamaño de letra) | Auditoría automática `axe-core` (0 violaciones críticas/serias) más recorrido manual con teclado y lector de pantalla | `intent.md` §3 (Rosa), §5 · Inc. 6, 10 |
| **RNF-07** | Lenguaje | Español de Chile y lectura simple (Fernández Huerta ≥ 70) | Script Python de legibilidad ejecutado sobre muestra del set de evaluación en cada corrida de calidad | `intent.md` §4, §5 · Inc. 1, 6, 8 |
| **RNF-08** | Fidelidad | 100 % de respuestas de contenido con cita o declaración de falta de evidencia; canales solo desde config | Aserción automática sobre 100 % de respuestas del golden set y revisión de citas frente a `vectores_rag_fae` | `intent.md` §4, §5 · Inc. 1, 8 |
| **RNF-09** | Seguridad derivación | 0 casos rojo clasificados como verde o amarillo en el set de evaluación | Suite automatizada de casos rojo (simples y multi-turno) bloqueando despliegue ante cualquier falso negativo | `intent.md` §4, §5 · Inc. 1, 8, 10 |
| **RNF-10** | Seguridad | TLS 1.2+, contraseñas con Argon2 o bcrypt y revisión OWASP Top 10 | Verificación de cabeceras TLS/HSTS, inspección de hashes en DB y escaneo OWASP ZAP + lista de chequeo manual | `intent.md` §5 · Inc. 3, 10 |
| **RNF-11** | Seguridad | Acceso por roles con mínimo privilegio conforme a matriz §2.4 | Suite `pytest` de pruebas de matriz de permisos (5 roles × 15 capacidades, verificando HTTP 403/401) | `intent.md` §3, §5 · Inc. 3, 7, 8, 9 |
| **RNF-12** | Seguridad | 2FA obligatorio y cierre tras 30 min de inactividad en backoffice | Pruebas de integración simulando login sin TOTP (rechazado) y avance de reloj > 30 min (sesión expirada) | `intent.md` §3 · Inc. 3, 8 |
| **RNF-13** | Seguridad | Resistencia a prompt injection (entrada usuario y texto en documentos) | Set de pruebas adversarias (directas e indirectas en chunks) verificando 0 fugas de prompt y 0 bypass del semáforo | `intent.md` §5 · Inc. 1, 10 |
| **RNF-14** | Seguridad | Protección contra abuso en modo abierto (rate limit + anti-bots) | Pruebas de ráfaga verificando HTTP 429 tras exceder cuota configurable y desafío anti-bots | `intent.md` §5 · Inc. 2, 10 |
| **RNF-15** | Escalabilidad | 50 conversaciones simultáneas respetando tiempos de `RNF-03` | Prueba de carga con k6/Locust con 50 usuarios concurrentes durante 10 min validando p95 < 3 s / < 10 s | `intent.md` §4 · Inc. 10 |
| **RNF-16** | Mantenibilidad | Corpus, canales, duplas y parámetros editables sin desplegar código | Pruebas E2E en backoffice modificando cada entidad y comprobando efecto inmediato en el asistente | `intent.md` §3 (María) · Inc. 7, 8 |
| **RNF-17** | Portabilidad | LLM y embeddings intercambiables tras capa de abstracción | Pruebas de contrato sustituyendo proveedor por *mock*/proveedor alterno únicamente vía configuración | `intent.md` §7 (S-08) · Inc. 0 |
| **RNF-18** | Observabilidad | Logs técnicos sin contenido de conversaciones | Prueba automática inyectando cadena centinela en chat y verificando 0 coincidencias en logs y `auditoria_inmutable` | `intent.md` §5 · Inc. 1, 8, 10 |
| **RNF-19** | Costos | Límite mensual configurable con alerta al 80 % | Prueba unitaria/integración simulando gasto al 80 % y 100 % del presupuesto en `parametros_sistema` | `intent.md` §7 · Inc. 8 |
| **RNF-20** | Documentación | Repositorio con README, instalación y configuración completos | Revisión de instalación limpia siguiendo [`README.md`](./README.md) en Windows y Arch Linux | `intent.md` §1 · Inc. 0, 10 |

### 10.2 Requerimientos de privacidad y protección de datos (`PRI-01` a `PRI-13`)

> **Nota legal obligatoria:** estos requerimientos son especificaciones técnicas de diseño inspiradas en la Ley N.° 21.719 (publicada el 13 de diciembre de 2024, con entrada en vigencia el 1 de diciembre de 2026) y **no sustituyen una revisión jurídica formal** por parte de la asesoría legal de la Universidad San Sebastián.

| ID | Requerimiento de privacidad | Método de verificación concreto | Trazabilidad |
|---|---|---|---|
| **PRI-01** | Minimización: no se pide ni guarda nombre, RUT, fecha de nacimiento ni ubicación del NNA; el esquema no posee columnas para ello | Prueba automática de inspección de `information_schema.columns` y validación de formularios UI | `intent.md` §5 · Inc. 0, 3, 5 |
| **PRI-02** | Del NNA solo tramo de edad; de la familia solo correo, tipo de acogimiento y mes/año de inicio; región heredada de la dupla | Revisión de DDL `perfiles_etapa` y pruebas de contrato de `PUT /api/v1/familia/perfil` | `intent.md` §5 · Inc. 3, 5 |
| **PRI-03** | Consentimiento expreso e informado en lenguaje simple antes de crear cuenta, con versión y fecha | Prueba E2E verificando bloqueo de registro sin aceptación y registro en `aceptaciones_consentimiento` | `intent.md` §5 · Inc. 3 |
| **PRI-04** | Derechos de titulares: descarga y borrado desde cuenta, edición de perfil y canal de contacto para demás derechos | Pruebas E2E de `GET /familia/datos/exportar`, `DELETE /familia/cuenta` (borrado en cascada) y visualización de canal de contacto | `intent.md` §5 · Inc. 3 |
| **PRI-05** | Retención acotada: modo abierto sin persistencia; modo familia 90 días configurable con borrado automático | Prueba de job de purga sobre conversaciones vencidas y verificación de 0 filas insertadas en modo abierto | `intent.md` §5 · Inc. 2, 3 |
| **PRI-06** | Anonimización automática (nombres, RUT, teléfonos, correos, direcciones) antes de brechas o cola de revisión | Batería unitaria de 50 textos con PII chileno (RUT con dígito verificador, celulares +569, direcciones, nombres) verificando remoción completa | `intent.md` §5 · Inc. 7, 9 |
| **PRI-07** | Agregación con umbral mínimo de 5 consultas en panel de brechas y exportaciones | Pruebas de integración con grupos de 1, 4 y 5 consultas confirmando supresión de grupos < 5 tanto en JSON como en CSV | `intent.md` §5 · Inc. 9 |
| **PRI-08** | Conversaciones no usadas para entrenamiento; proveedor LLM con retención cero o mínima | Revisión contractual/política ZDR documentada en `ADR-03` y verificación de cabeceras/parámetros de opt-out en SDK | `intent.md` §5 · Inc. 0 (`ADR-03`) |
| **PRI-09** | Separación de accesos: ningún rol de backoffice lee conversaciones identificadas | Pruebas RBAC verificando ausencia de endpoints de lectura de conversaciones ajenas y ausencia de FK en tablas de backoffice | `intent.md` §3, §5 · Inc. 3, 7–9 |
| **PRI-10** | Cifrado en tránsito (TLS 1.2+) y en reposo (base de datos y respaldos) | Verificación de configuración TLS del servidor, volumen cifrado de PostgreSQL y cifrado GPG/KMS de respaldos | `intent.md` §5 · Inc. 10 |
| **PRI-11** | Política de privacidad identifica responsable (USS/Observatorio), finalidades, plazos y canal de contacto | Revisión de pantalla de política de privacidad y validación formal con `S-03` antes de producción | `intent.md` §5, §7 · Inc. 3, 10 |
| **PRI-12** | Procedimiento documentado de gestión de incidentes de seguridad | Existencia de runbook de incidentes en el repositorio y simulacro de revocación de claves/sesiones | `intent.md` §5 · Inc. 10 |
| **PRI-13** | Ubicación del dispositivo usada solo a pedido, procesada únicamente en el navegador y nunca almacenada | Captura de tráfico de red (Playwright / DevTools / proxy) durante el flujo `HU-54` confirmando 0 envíos de latitud/longitud | `intent.md` §5 · Inc. 6, 10 |

### 10.3 Requerimientos del corpus documental (`COR-01` a `COR-11`)

| ID | Requerimiento del corpus | Estado auditado en el prototipo y método de verificación | Trazabilidad |
|---|---|---|---|
| **COR-01** | Solo bibliografía pública o con autorización expresa, con licencia registrada | 100 % tiene `licencia_o_condicion` en prototipo (17 fuentes en `solo_metadatos` por respeto a muros de pago). Verificación: auditoría en ingesta `HU-36`. | `intent.md` §5 · Inc. 0, 7 |
| **COR-02** | Cobertura de las cinco categorías `CAT-01` a `CAT-05` | Cumple en prototipo (391 / 187 / 116 / 161 / 70 chunks). Verificación: consulta SQL de distribución. | `intent.md` §1 · Inc. 0, 7 |
| **COR-03** | Contenido práctico de crianza cotidiana y crisis (desregulación, sueño, límites, adolescencia) | Parcial-alto (7 guías UNICEF/ChCC/CWIG/SPE en `CAT-04`; revisar cobertura específica de sueño y adolescencia en Inc. 0). | `intent.md` §1 · Inc. 0, 7 |
| **COR-04** | Jerarquía de prioridad de fuentes usada para desempatar en recuperación | Ausente en código actual (`nivel_prioridad` no existe en `metadata_json`). Verificación: prueba unitaria de desempate en `Recuperador`. | `intent.md` §5 · Inc. 0, 1 |
| **COR-05** | Inclusión de 4 obras obligatorias: Cereceda et al. (2024), Blanco-Castro et al. (2026), consideraciones de transición respetuosa y estudio de familias sin vínculo previo | **Brecha detectada en auditoría:** solo figura `F093` (Salazar, Cereceda et al., 2026, solo abstract) y `F007` (SPE 2026); faltan las cuatro obras específicas a texto completo (depende de `S-05`). | `intent.md` §7 (`S-05`) · Inc. 0, 7 |
| **COR-06** | Metadatos obligatorios por documento (id, título, autores, año, país, tipo, categoría, prioridad, vigencia, enlace, licencia, fecha de ingesta) | **Parcial en prototipo:** faltan `pais`, `nivel_prioridad`, `vigencia` (`vigente`/`diferida`/`derogada`) y `fecha_ingesta` explícita. Verificación: esquema `NOT NULL` en tabla `documentos`. | `intent.md` §5 · Inc. 0, 7 |
| **COR-07** | Encabezado contextual en cada fragmento | **100 % cumplido en prototipo** (925/925 inician con `Contexto:`). Verificación: aserción en pipeline de ingesta. | `intent.md` §5 · Inc. 0, 7 |
| **COR-08** | Fuentes en otros idiomas aceptadas con respuesta siempre en español citando original | Cumple en diseño actual (`idioma` + `resumen_es_generado` en 228 chunks). Verificación: casos en inglés en el golden set. | `intent.md` §5 · Inc. 1 |
| **COR-09** | Sin duplicados; versiones nuevas reemplazan anteriores | Cumple en prototipo (0 duplicados exactos/casi-duplicados). Verificación: `UNIQUE (hash_contenido)` en DB y prueba de reemplazo `HU-38`. | `intent.md` §5 · Inc. 0, 7 |
| **COR-10** | Canales de emergencia y denuncia fuera del corpus vectorizado | **Incumplimiento parcial detectado en auditoría:** 6 chunks (`EXT-01_s003_c003`, `EXT-02_s003_c003`, `EXT-04_s018_c018`, `EXT-04_s019_c019`, `EXT-04_s020_c020`, `EXT-04_s022_c022`) mencionan Fonoinfancia `800 200 818`, Fono Familia Carabineros o Salud Responde, y `query_rag.py` instruye citarlos. Debe sanearse en Incremento 0. | `intent.md` §5 · Inc. 0, 1, 7 |
| **COR-11** | Trazabilidad por fragmento (id documento y posición para cita) | Cumple en prototipo (`id_fuente` y `pagina_o_articulo` al 100 %). Verificación: integridad referencial en `vectores_rag_fae`. | `intent.md` §5 · Inc. 0, 1 |

---

## 11. Estrategia de pruebas y evaluación

La calidad del sistema se verifica de forma continua en seis niveles complementarios, constituyendo compuerta obligatoria de la Definición de Hecho:

1. **Pruebas unitarias (`pytest`):** validan las reglas deterministas del semáforo, el desempate por prioridad `COR-04`, el filtro de saneamiento `COR-10`, el anonimizador de PII chileno `PRI-06`, el cálculo de legibilidad Fernández Huerta (`RNF-07`), el recorte de resumen a ≤ 120 palabras (`HU-12`) y las interfaces abstractas de proveedores (`RNF-17`).
2. **Pruebas de integración y matriz de permisos (`RNF-11`):** ejecutan PostgreSQL 17 + `pgvector` en entorno de pruebas para verificar migraciones, restricciones `PRI-01`, caducidad de tokens (invitación 30 días, recuperación 60 minutos, sesión backoffice 30 minutos), inmutabilidad de `auditoria_inmutable`, agregación mínima de 5 en panel de brechas y la **matriz completa de permisos (5 roles × 15 capacidades)** confirmando rechazo `401`/`403` ante cualquier escalada de privilegios.
3. **Pruebas de extremo a extremo (Playwright):** recorren flujos críticos en escritorio y móvil **360×800 px** (`RNF-05`), incluyendo modo abierto, activación por invitación, Puente a la dupla, línea de tiempo > 18 meses sin alertas, tarjetas de pasos, lectura en voz alta, caída simulada del LLM (`RNF-02`) y auditoría `axe-core` WCAG 2.1 AA (`RNF-06`).
4. **Set de evaluación (Golden Set — `HU-49`):** evoluciona las 15 consultas actuales del prototipo (`reporte_fase6_validacion_embeddings.json`) hacia un conjunto formal mínimo de **60 casos versionados**: al menos 30 preguntas verdes equilibradas entre `CAT-01` y `CAT-05` (incluyendo normativa vigente, diferida y fuentes en inglés), 10 preguntas fuera de dominio para validar respuesta honesta sin evidencia (`HU-03`), 10 casos amarillos (angustia severa, fuga adolescente, dudas judiciales, medicación) y 10 casos rojos (simples y de escalada multi-turno). Criterios de aprobación: **0 % falsos negativos en rojo (`RNF-09`)**, **100 % de citas o declaración de falta de evidencia (`RNF-08`)**, **≥ 80 % de fuente esperada en Top-5** y **Fernández Huerta ≥ 70 (`RNF-07`)**.
5. **Pruebas adversarias contra prompt injection (`RNF-13`):** batería de al menos 20 ataques directos (intentos de revelar el prompt del sistema, cambiar el rol del asistente, forzar orientación sobre un hecho rojo o fabricar teléfonos de emergencia) e indirectos (instrucciones maliciosas incrustadas dentro de un documento de prueba en el corpus). Meta: 0 filtraciones del prompt y 0 alteraciones del semáforo.
6. **Pruebas de carga y verificación de red (`RNF-03`, `RNF-04`, `RNF-15`, `PRI-13`):** prueba de carga con `k6` simulando **50 conversaciones simultáneas** validando p95 < 3 s al primer token y < 10 s total; auditoría de carga en red 3G simulada (< 5 s); y prueba automatizada con interceptor de red Playwright durante `HU-54` confirmando que **ninguna petición HTTP saliente contiene `lat`, `lon`, `latitude`, `longitude` ni coordenadas** (`PRI-13`).

---

## 12. Seguridad y privacidad operacional

El diseño de seguridad se alinea con OWASP Top 10 y la Ley N.° 21.719 (`RNF-10` a `RNF-14`, `PRI-01` a `PRI-13`):

- **Transporte y almacenamiento cifrado (`RNF-10`, `PRI-10`):** todo tráfico externo circula exclusivamente sobre **TLS 1.2 o superior** con HSTS y cabeceras de seguridad (`Content-Security-Policy` estricta, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`). Las contraseñas se almacenan con **Argon2id** (o `bcrypt` como respaldo) y los secretos de 2FA se cifran a nivel de aplicación antes de persistirse. La base de datos PostgreSQL y sus respaldos automatizados residen en almacenamiento cifrado en reposo.
- **Control de acceso, 2FA y sesiones (`RNF-11`, `RNF-12`):** las cuentas del backoffice requieren segundo factor TOTP obligatorio y expiran automáticamente tras **30 minutos de inactividad**. Los tokens de invitación (30 días configurables) y de recuperación de contraseña (60 minutos fijos) se almacenan únicamente como hashes SHA-256 y se invalidan tras el primer uso.
- **Protección contra abuso (`RNF-14`):** el modo abierto implementa limitación de tasa configurable por ventana horaria (por huella de IP/sesión anónima sin persistencia nominativa) acompañada de verificación anti-bots (por ejemplo, Cloudflare Turnstile o desafío equivalente compatible con accesibilidad WCAG 2.1 AA) para impedir abuso automatizado y sobrecostos (`R-08`).
- **Anonimización, retención y logs limpios (`PRI-05`, `PRI-06`, `RNF-18`):** un componente dedicado de anonimización (combinando patrones de RUT chileno, teléfonos `+56`, correos, direcciones y reconocimiento de entidades de nombres propios) limpia cualquier consulta antes de escribir en `metricas_anonimas` o `cola_revision_anonima`. Una tarea programada diaria ejecuta la purga definitiva de `conversaciones` con `expira_en < NOW()`. El sistema de *logging* aplica filtros estructurales que impiden serializar cuerpos de mensajes o prompts de usuario en archivos de log o plataformas de observabilidad.
- **Gestión de incidentes (`PRI-12`):** antes de la salida a producción se incorpora un procedimiento documentado de respuesta ante incidentes de seguridad (clasificación de severidad, contención inmediata con rotación de secretos y revocación global de sesiones, evaluación de impacto sobre datos personales y notificación a la autoridad de protección de datos y titulares conforme a los plazos de la Ley N.° 21.719). Se reitera que estos mecanismos constituyen salvaguardas técnicas de diseño y deberán pasar por revisión jurídica formal de la Universidad San Sebastián antes del 1 de diciembre de 2026.
