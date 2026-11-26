# Intención del Producto: Asistente RAG para Familias de Acogida (FAE Chile)

**Versión del documento:** 1.0  
**Fecha de referencia del levantamiento:** 27 de octubre de 2026  
**Institución:** Universidad San Sebastián (USS) — Curso de Inteligencia Artificial, Ingeniería Civil en Informática  
**Contraparte institucional:** Observatorio de Familias de Acogida, Instituto de Estudios para la Familia USS (María Moyano y Maite Cereceda)  
**Cadena documental:** `intent.md` (este documento) → [`spec.md`](./spec.md) → [`idsd.md`](./idsd.md) → [`README.md`](./README.md)

---

## 1. El problema que resuelve el sistema

En Chile, las familias que asumen el cuidado transitorio de niños, niñas y adolescentes (NNA) bajo medidas de protección del Estado —en el marco del programa de Familias de Acogida Especializada (FAE) del Servicio Nacional de Protección Especializada a la Niñez y Adolescencia (SPE, sucesor del SENAME)— cumplen una labor de alto impacto social y emocional. Sin embargo, el acompañamiento institucional que reciben a través de su dupla psicosocial (integrada por un psicólogo y un trabajador social del programa FAE) opera exclusivamente en horario hábil, de lunes a viernes. Cuando surge una duda angustiante sobre el manejo de una crisis conductual, un episodio de llanto prolongado, pesadillas recurrentes, preguntas difíciles sobre la familia de origen o desborde emocional del propio cuidador a las dos o cuatro de la madrugada, o durante un fin de semana, la familia no cuenta con una fuente de orientación inmediata, validada y ajustada a la realidad del acogimiento familiar en Chile.

A la ausencia de soporte fuera de horario hábil se suma una profunda diversidad territorial, tecnológica y formativa entre las familias cuidadoras. Existen familias externas urbanas acostumbradas a usar herramientas digitales desde su teléfono móvil, pero también familias extensas —como abuelas o tíos en sectores rurales con conectividad limitada— que requieren un acceso sencillo, un lenguaje claro sin tecnicismos innecesarios y apoyos visuales o auditivos para comprender las pautas de cuidado. Además, las dudas que enfrentan no son uniformes: cambian a medida que avanza el acogimiento y según la edad del NNA, concentrándose principalmente en estrategias prácticas de crianza cotidiana informada en trauma, en el cuidado del bienestar emocional del adulto, en los derechos y marco normativo vigente, y en la preparación respetuosa del egreso o la transición hacia la reunificación o la adopción.

Por otra parte, quienes están evaluando convertirse en familia de acogida enfrentan información dispersa y barreras para entender requisitos, etapas y programas territoriales disponibles, lo que eleva la deserción antes de postular. Finalmente, el Observatorio de Familias de Acogida carece hoy de un mecanismo continuo, agregado y anónimo que permita observar qué temas consultan más las familias y en qué áreas la literatura oficial presenta vacíos, dificultando priorizar nuevas guías, capacitaciones e investigación aplicada.

---

## 2. Visión y propósito del producto

La visión del Asistente FAE es sencilla y exigente: **que ninguna familia de acogida en Chile se sienta sola frente a una duda o una crisis, a ninguna hora del día**. El sistema se concibe como una aplicación web conversacional basada en generación aumentada por recuperación (RAG) que opera las veinticuatro horas del día y los siete días de la semana, respaldada exclusivamente por bibliografía validada, normativa chilena vigente y orientaciones técnicas oficiales.

El producto persigue cuatro objetivos fundamentales que orientan cada decisión de diseño, arquitectura y contenido. En primer lugar, garantizar que toda respuesta esté sustentada en evidencia y cite explícitamente su fuente, o bien declare con honestidad que no dispone de información validada para responder, evitando cualquier forma de improvisación o invención. En segundo lugar, reconocer con precisión cuándo una situación excede la orientación informativa y requiere la intervención de personas —sea una emergencia vital, un posible delito o una situación compleja que compete a la dupla psicosocial— entregando de inmediato los canales oficiales correspondientes. En tercer lugar, presentar la orientación de forma visual, comprensible y adaptada a la etapa del acogimiento y al tramo de edad del NNA, reduciendo la carga cognitiva en momentos de estrés. En cuarto lugar, ofrecer al Observatorio de Familias de Acogida información agregada y estrictamente anónima sobre las necesidades recurrentes y las brechas del corpus documental, sin comprometer jamás la privacidad de ninguna familia ni de ningún niño, niña o adolescente.

En el plano institucional y competitivo, la Pontificia Universidad Católica desarrolla una iniciativa afín denominada ABBY, con resultados previstos para noviembre de 2026. Frente a ese escenario, la contraparte de la Universidad San Sebastián definió que esta plataforma debe distinguirse por un sello identitario propio de la USS, una experiencia notablemente más visual, un lenguaje más cercano al español de Chile y cuatro diferenciadores concretos: el **Puente a la dupla** (un resumen breve y despersonalizado que la familia revisa y comparte por su propio canal con un toque), el **acompañamiento por etapa** construido con apenas tres datos declarados y opcionales, las **respuestas visuales y accesibles** (tarjetas de pasos, línea de tiempo, infografías curadas y lectura en voz alta) y el **panel de brechas** anónimo para el Observatorio.

---

## 3. Usuarios y sus necesidades

El diseño del producto se construye en torno a cinco personas arquetípicas ficticias que representan la realidad cotidiana del ecosistema FAE en Chile, complementadas por el rol operativo del administrador técnico encargado de la operación, seguridad y calidad de la plataforma.

| Persona | Perfil y contexto | Modalidad de acceso | Necesidades principales frente al asistente |
|---|---|---|---|
| **Carolina** | Cuidadora en familia externa, 42 años, residente en Puerto Montt. Acoge a un niño de 4 años desde hace 13 meses. Usa el teléfono móvil con frecuencia en horario nocturno. | Modo familia (con cuenta invitada por su dupla) | Contención y pautas prácticas inmediatas ante crisis nocturnas, orientación ajustada a primera infancia y al momento intermedio del acogimiento, acceso rápido al contacto de su dupla y posibilidad de enviarle un resumen ordenado al día siguiente. |
| **Rosa** | Abuela en familia extensa, 63 años, residente en un sector rural de Ñuble. Cuida a sus nietos de 9 y 12 años. Tiene poca familiaridad digital y conexión móvil inestable. | Modo familia (con cuenta invitada por su dupla) | Interfaz liviana que cargue bien en conexiones lentas, letra legible, tarjetas visuales simples en vez de textos largos, lenguaje cotidiano con explicación de términos técnicos y opción de escuchar respuestas en voz alta o dictar sus preguntas. |
| **Javier** | Ingeniero, 35 años, residente en Santiago. Evalúa convertirse en familia de acogida y busca entender el compromiso real antes de postular. | Modo abierto (sin cuenta ni registro) | Explorar requisitos, etapas y testimonios reales sin entregar datos personales, resolver dudas sobre el marco legal y el carácter transitorio del acogimiento, y ubicar programas FAE disponibles en su región. |
| **Daniela** | Psicóloga de una dupla psicosocial FAE en Antofagasta, 31 años. Acompaña a 15 familias de acogida. | Backoffice (rol dupla psicosocial) | Generar y administrar enlaces de invitación de un solo uso para sus familias, mantener actualizado su teléfono, correo y horario de atención, desvincular cuentas al finalizar el acogimiento y recibir resúmenes concisos enviados voluntariamente por las familias sin tener acceso a sus conversaciones privadas. |
| **María** | Investigadora del Observatorio de Familias de Acogida USS y responsable del contenido bibliográfico. | Backoffice (rol curador de contenido) | Incorporar, categorizar, priorizar y actualizar la vigencia de documentos e infografías sin depender de desarrolladores, mantener vigentes los canales de derivación, revisar preguntas calificadas como no útiles de forma anonimizada y analizar el panel de brechas para orientar nueva producción bibliográfica. |

Adicionalmente, el **administrador técnico** resguarda la continuidad operacional, administra cuentas y permisos del backoffice con segundo factor de autenticación, revisa la auditoría inmutable, ajusta parámetros de operación sin desplegar código, ejecuta evaluaciones periódicas con el conjunto de pruebas y monitorea disponibilidad y costos. Ningún rol del backoffice —incluidos Daniela, María y el administrador técnico— puede leer las conversaciones identificadas de las familias.

---

## 4. Objetivos y metas de éxito

Los objetivos del producto se traducen en cinco indicadores cuantitativos que permiten evaluar de manera objetiva si el sistema cumple su promesa antes de su puesta en marcha y durante su operación continua.

| Meta | Indicador medible | Valor objetivo | Relación con el propósito |
|---|---|---|---|
| **Respuestas trazables** | Porcentaje de respuestas de contenido que incluyen al menos una cita verificable o una declaración explícita de falta de evidencia | **100 %** | Garantiza fidelidad al corpus validado y erradica respuestas sin sustento (`RNF-08`). |
| **Derivación segura** | Porcentaje de casos clasificados como rojo en el conjunto de evaluación que son efectivamente derivados como rojo | **100 %** (0 falsos negativos) | Protege la integridad de NNA y cuidadores ante delitos o riesgo vital (`RNF-09`, `R-02`). |
| **Recuperación pertinente** | Porcentaje de preguntas del conjunto de evaluación cuya fuente esperada aparece entre los 5 primeros fragmentos recuperados | **80 % o más** | Asegura que la búsqueda semántica entregue evidencia realmente relevante para el caso (`COR-02`, `COR-04`). |
| **Utilidad percibida** | Porcentaje de respuestas calificadas como útiles por las familias y visitantes | **80 % o más** | Valida que el lenguaje, el formato visual y la adecuación por etapa resuelven dudas reales (`HU-07`, `E7`). |
| **Respuesta oportuna** | Tiempo transcurrido desde el envío de la consulta hasta ver el inicio de la respuesta en pantalla (percentil 95) | **Menos de 3 segundos** | Responde a la urgencia emocional de una consulta nocturna o en medio de una crisis (`RNF-03`). |

Estas metas se acompañan de objetivos operacionales igualmente vinculantes: disponibilidad mensual de 99 % o superior (`RNF-01`), continuidad garantizada de los canales de emergencia incluso si el proveedor de inteligencia artificial se encuentra caído (`RNF-02`), carga inicial usable bajo 5 segundos en red 3G simulada (`RNF-04`), legibilidad en español de Chile con índice Fernández Huerta de 70 o más (`RNF-07`) y cumplimiento de accesibilidad WCAG 2.1 nivel AA desde pantallas de 360 píxeles (`RNF-05`, `RNF-06`).

---

## 5. Principios rectores y restricciones éticas

El sistema opera sobre un dominio humano y legal especialmente sensible. Por ello, todo diseño funcional, ajuste de modelo o decisión de ingeniería queda subordinado a seis principios rectores irrenunciables.

**Nunca responder sin evidencia ni inventar.** El asistente solo afirma lo que está respaldado en fragmentos validados del corpus institucional y cita de manera visible el documento de origen. Cuando la consulta cae fuera del alcance del corpus o la evidencia recuperada no alcanza el umbral mínimo de similitud, el sistema declara abiertamente que no cuenta con información validada, sugiere reformular la consulta o recurrir a la dupla psicosocial, y registra una brecha anónima para el Observatorio. Jamás rellena vacíos con conocimiento paramétrico no respaldado ni fabrica referencias.

**Nunca orientar sobre un hecho grave y derivar siempre a personas (calma y rapidez en emergencia).** Toda consulta pasa primero por el semáforo de derivación antes de consultar la base documental o invocar al generador. Ante cualquier indicio de abuso sexual, maltrato, posible delito, violencia en curso, ideas de autolesión o riesgo vital —considerando tanto el último mensaje como el historial de la conversación— el asistente se detiene de inmediato, evita dar consejos o hacer preguntas sobre el hecho y abre una pantalla de emergencia dedicada en menos de 1 segundo. Su diseño prioriza la serenidad para una persona asustada o desbordada: sin parpadeos ni alarmismo visual, con los botones de llamada oficiales primero (131, 133, 134, 147, *4141 según corresponda), seguidos por un mensaje fijo de contención y como máximo tres pasos cortos cargados desde la configuración del backoffice (nunca generados por el LLM), manteniendo plena operatividad incluso si cae el proveedor de IA (`RNF-02`, `HU-57`). En caso de duda entre dos niveles de riesgo, siempre se asigna el nivel más alto.

**Privacidad por diseño, minimización y secreto de las conversaciones guardadas.** La plataforma se diseña conforme a los estándares de la Ley N.° 21.719 (publicada el 13 de diciembre de 2024, que reforma la Ley N.° 19.628, crea la Agencia de Protección de Datos Personales y entra en vigencia el 1 de diciembre de 2026), la cual refuerza la protección de datos sensibles y agrava las sanciones cuando se involucra a NNA. En consecuencia, el sistema no solicita ni contempla en su base de datos campos para nombre, RUT, fecha de nacimiento o ubicación del NNA (`PRI-01`). En el modo abierto (invitado) no se solicita registro ni se persiste conversación alguna en el servidor —a lo sumo se mantiene de forma efímera en `sessionStorage` del navegador durante la pestaña activa y se elimina al cerrarla o al pulsar «Borrar conversación» (`HU-20`)—. En el modo familia solo se recogen los datos mínimos indispensables bajo consentimiento expreso y versionado; las conversaciones se almacenan cifradas en reposo (`PRI-10`), asociadas exclusivamente a la cuenta de la familia con retención acotada a 90 días (purga automática), y con derechos efectivos de descarga y eliminación inmediata (`HU-24`, `HU-25`). Las cuentas de administración no poseen historial con el asistente de familias y ningún rol del backoffice, incluida la dupla psicosocial, puede leer conversaciones identificadas (`PRI-09`). Para orientar al Observatorio sin leer chats, el sistema extrae únicamente palabras clave anonimizadas de consultas verdes y amarillas (jamás rojas) y exige un umbral mínimo de 5 consultas para mostrarlas en la nube de preguntas (`PRI-06`, `PRI-07`, `HU-60`, `HU-61`). La ubicación geográfica para buscar ayuda cercana a 2 km (salud, comisarías, PDI y OPD) se procesa exclusivamente en el navegador del dispositivo y nunca se transmite ni almacena en el servidor (`PRI-13`, `HU-55`). Cabe dejar constancia explícita de que los requerimientos de privacidad definidos en este proyecto son criterios de diseño técnico y **no reemplazan una revisión jurídica formal** por parte de la asesoría legal de la institución responsable.

**Accesibilidad y lenguaje simple como condición, no como adorno.** Un consejo técnicamente correcto que una abuela en un sector rural no puede leer o comprender en un momento de angustia falla en su propósito. Por eso la plataforma adopta un enfoque mobile-first desde 360 píxeles, cumple WCAG 2.1 AA, utiliza español de Chile cercano y legible, explica la jerga institucional mediante glosarios desplegables, organiza las acciones en tarjetas concisas y permite tanto escuchar las respuestas en voz alta como dictar preguntas por voz. Asimismo, toda pieza gráfica corresponde a infografías curadas y validadas por el Observatorio; el sistema jamás genera imágenes mediante inteligencia artificial.

**Trazabilidad completa de cada afirmación.** Cada orientación entregada debe poder rastrearse hasta el documento específico, su autoría, sección o artículo, estado de vigencia normativa y enlace verificable. Cuando una norma posee vigencia diferida —como ocurre con disposiciones graduales de la nueva legislación de adopción— o ha sido derogada, el asistente lo advierte explícitamente para evitar interpretaciones erróneas.

**Respeto por el carácter transitorio del acogimiento, sin culpa ni juicios.** La línea de tiempo de acompañamiento y los mensajes del sistema reconocen que el acogimiento es una medida de cuidado transitoria cuya duración depende de resoluciones judiciales y procesos familiares complejos. Aunque los 18 meses constituyen una referencia técnica habitual del programa, jamás se presentan como un plazo rígido ni generan alertas de incumplimiento o mensajes que induzcan culpa en la familia cuidadora (`HU-29`, `S-07`).

---

## 6. Lo que el asistente explícitamente no es

Para proteger a las familias, a los NNA y a la propia institución, los límites del sistema se declaran de manera transparente tanto en la documentación como dentro de la propia interfaz de conversación (`HU-11`):

| Dimensión | Qué queda explícitamente fuera del sistema |
|---|---|
| **Rol profesional** | No reemplaza a la dupla psicosocial, al equipo técnico del programa FAE ni a las redes de salud o protección. Es un complemento informativo disponible 24/7. |
| **Criterio clínico y jurídico** | No realiza diagnósticos clínicos, no prescribe ni ajusta medicación, no entrega asesoría legal vinculante y no emite decisiones ni recomendaciones sobre causas judiciales o casos particulares. |
| **Atención humana en vivo** | No ofrece chat en vivo con profesionales, no funciona como central telefónica de emergencias y no envía mensajes ni denuncias automáticamente a terceros sin acción directa de la persona usuaria. |
| **Canales e integraciones** | No contempla aplicación móvil nativa ni uso de WhatsApp como interfaz conversacional del asistente, ni se integra con sistemas internos del Servicio de Protección Especializada o de tribunales de familia. |
| **Gestión editorial del corpus** | La búsqueda, selección académica y validación bibliográfica de fuentes corresponde al equipo de NLP y al Observatorio; el sistema define los requisitos técnicos de calidad, trazabilidad y carga de ese corpus. |

---

## 7. Preguntas abiertas que dependen de la contraparte

El diseño del producto se apoya en once supuestos explícitos (`S-01` a `S-11`) registrados en el levantamiento de requerimientos. Antes de cerrar el diseño definitivo y avanzar hacia la puesta en producción, es necesario confirmar con la contraparte del Observatorio de Familias de Acogida y con la dirección jurídica y tecnológica de la USS los siguientes puntos abiertos, cuyo detalle de impacto técnico se profundiza en [`idsd.md`](./idsd.md):

| Supuesto | Pregunta abierta para la contraparte | Por qué importa para la intención del producto |
|---|---|---|
| **S-01** | ¿Se confirma el canal exclusivamente web responsive (sin app nativa ni bot en WhatsApp) para la primera versión en producción? | Define la estrategia de acceso móvil para personas como Carolina y Rosa. |
| **S-02** | ¿Existe compromiso operativo de los programas FAE colaboradores para que las duplas envíen enlaces de invitación y mantengan actualizado su contacto y horario? | Sin la participación de las duplas no puede activarse el modo familia ni el Puente a la dupla personalizado. |
| **S-03** | ¿Confirma la Universidad San Sebastián, a través del Observatorio, su rol formal como responsable del tratamiento de datos bajo la Ley 21.719 y el canal oficial de contacto para derechos de titulares? | Condición jurídica y ética obligatoria antes de abrir cuentas de familias en diciembre de 2026 (`PRI-11`). |
| **S-04** | ¿Quiénes serán designados formalmente como curadores de contenido del Observatorio y con qué periodicidad revisarán la cola de calidad y el panel de brechas? | Asegura la vigencia de normativa, canales y calidad editorial continua. |
| **S-05** | ¿Están disponibles en versión pública o con autorización expresa de reproducción las cuatro obras obligatorias del Observatorio y la USS exigidas en `COR-05` (en especial Cereceda et al. 2024, Blanco-Castro et al. 2026, consideraciones de transición respetuosa y estudio de familias sin vínculo previo)? | La auditoría del prototipo mostró que varias obras obligatorias aún faltan o están solo como resumen. |
| **S-06** | ¿Cuándo entregará y validará el Observatorio la tabla oficial de canales nacionales y regionales de emergencia y denuncia para cargarlos en el backoffice? | Sin canales validados por la contraparte no puede liberarse el semáforo en producción (`COR-10`). |
| **S-07** | ¿Se confirma la forma de presentar los hitos de la línea de tiempo (manteniendo los 18 meses únicamente como referencia orientadora sin alertas)? | Protege el principio rector de acompañamiento respetuoso y libre de culpa. |
| **S-08** | ¿Cuenta el proyecto o la USS con infraestructura propia para alojar localmente `BAAI/bge-m3` (1024 dimensiones) y con presupuesto/convenio para un proveedor LLM externo que garantice retención cero o mínima (`PRI-08`)? | Determina la migración desde la pila actual del prototipo (`text-embedding-3-small`/Pinecone + Groq). |
| **S-09** | ¿Qué conjunto inicial de infografías curadas y testimonios autorizados entregará el Observatorio para el lanzamiento? | Habilita las historias de respuestas visuales y captación (`HU-19`, `HU-35`) sin recurrir a imágenes generadas. |
| **S-10** | ¿Se ratifica que los cuatro tramos de edad (0–2, 3–5, 6–11 y 12–17 años) bastan para personalizar la crianza práctica sin pedir la fecha de nacimiento exacta? | Mantiene el equilibrio entre relevancia pedagógica y minimización de datos (`PRI-01`, `PRI-02`). |
| **S-11** | ¿Se valida el uso de la capa pública «Establecimientos de Salud» del geoportal del Ministerio de Salud como fuente oficial para el buscador de urgencias cercanas y quién la actualizará periódicamente? | Garantiza precisión territorial en emergencias de salud (`HU-54`) preservando el procesamiento exclusivo en el navegador (`PRI-13`). |
