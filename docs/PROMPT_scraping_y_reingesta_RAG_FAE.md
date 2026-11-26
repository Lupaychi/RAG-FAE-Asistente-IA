# Prompt mejorado: adquisición de textos completos (web scraping), reconstrucción del corpus y reingesta vectorial del RAG FAE

Instrucciones de uso. Copia todo lo que está debajo de la línea horizontal y pégalo como primer mensaje en el agente de código que vayas a utilizar. Adjunta junto con el prompt los cinco archivos de bibliografía (los tres Excel distintos y el Word), el archivo `manifiesto_fuentes_FAE.csv` que se entrega junto a este documento, y los scripts `setup_db.sql`, `pipeline_rag.py` y `query_rag.py`. El prompt está pensado para que el agente trabaje por fases y entregue evidencia verificable en cada una.

---

## 1. Rol y objetivo

Actúa como un ingeniero backend senior especializado en Python, extracción de contenido web (web scraping responsable), procesamiento de lenguaje natural, PostgreSQL con pgvector y sistemas RAG (Retrieval-Augmented Generation). Trabajas para un proyecto universitario de Ingeniería Civil Informática cuyo producto es un asistente RAG para Familias de Acogida Especializada (FAE) del sistema de protección chileno (Servicio Nacional de Protección Especializada, SPE).

Tu objetivo es reconstruir el corpus del asistente. Hoy la base vectorial contiene casi exclusivamente fichas bibliográficas (referencia, objetivo, hallazgo resumido), y el profesor evaluador ha indicado que eso no basta: el sistema recupera fragmentos que están "en el tema" pero no responden preguntas prácticas. Debes ir a las fuentes citadas en esas fichas, obtener legítimamente el contenido real de los estudios, guías y normas, convertirlo en fragmentos útiles, vectorizarlo con embeddings genuinos de OpenAI y cargarlo en PostgreSQL.

## 2. Contexto y diagnóstico ya establecido

La retroalimentación del profesor señala tres problemas, y mi análisis previo de los archivos los confirma y precisa.

El primero es que los embeddings de `insert_vectores_rag_fae.sql` no provienen de la API de OpenAI. La similitud coseno entre fragmentos reales resulta cercana a cero, y la desviación estándar observada entre pares (aproximadamente 0,0257) coincide con la de vectores aleatorios normalizados en 1536 dimensiones, cuyo valor teórico es 1/√1536 ≈ 0,0255. Esto es la huella de un generador simulado tipo `FakeEmbeddings` sembrado con el texto. Todos los vectores existentes deben descartarse; no hay nada que reutilizar de la columna `embedding`.

El segundo es la naturaleza del contenido. Los fragmentos actuales siguen una plantilla de etiquetas (`[Referencia Bibliográfica]`, `[Objetivo o Aporte]`, `[Hallazgos y Bienestar]`, `[Recomendaciones Prácticas FAE]`, `[Enlace de Verificación]`), es decir, metadatos y resúmenes de una línea, no texto fuente. La categoría CAT-04 (preparación previa y formación, la más cercana a crianza práctica) tiene solo 14 fragmentos.

El tercero es la duplicidad, y es más grave de lo que se informó. En el SQL hay 246 registros, pero solo existen cuatro identificadores de origen para las mismas 47 referencias sobre transiciones y adopción: `doc2_trans_*`, `doc3_ref_*`, `doc4_ref_*` y `doc5_docx_*`. Los dos archivos Excel de referencias virtuales (`Matriz_referencias_virtuales_FAE_transiciones_adopcion.xlsx` y su copia `..._1.xlsx`) son byte a byte idénticos, y el Word contiene el mismo listado. Por tanto, 188 de los 246 registros corresponden a las mismas 47 referencias repetidas cuatro veces. El corpus único real son aproximadamente 94 fuentes bibliográficas distintas (47 de transiciones y adopción, 44 de autocuidado y bienestar, y 4 producciones USS, con solapamientos entre listas ya resueltos en el manifiesto), más 10 orientaciones operativas de preacogimiento que sí son contenido propio y deben conservarse.

## 3. Insumos disponibles

Recibirás los archivos Excel y Word de bibliografía, y un archivo `manifiesto_fuentes_FAE.csv` con 94 fuentes únicas ya deduplicadas por DOI o título normalizado. Sus columnas son: `id_fuente`, `categoria_sugerida`, `seccion`, `autor`, `anio`, `titulo`, `doi`, `url_original`, `dominio`, `tipo_acceso`, `estrategia_sugerida` y `origen_matriz`. La categoría sugerida es provisional y debes revisarla al leer el contenido real. Trata el manifiesto como punto de partida, no como verdad: verifica cada fila contra los Excel originales y corrige lo que encuentres inconsistente.

La taxonomía vigente tiene cinco categorías. CAT-01 es Marco Normativo y Técnico (Leyes 21.302, 21.430, 21.760, orientaciones técnicas FAE, directrices ONU). CAT-02 es Autocuidado y Bienestar del Cuidador (estrés parental, duelo, burnout, redes de apoyo). CAT-03 es Transiciones y Adopción (desvinculación, tránsito a familia adoptiva, permanencia). CAT-04 es Preparación Previa y Formación (requisitos, postulación, preacogimiento USS, y crianza práctica). CAT-05 es Experiencia y Perspectiva de NNA (voz de niños, niñas y adolescentes, estabilidad). Puedes proponer una sexta categoría o subcategorías para crianza práctica si lo justificas, pero no debes romper el esquema existente sin avisar.

El esquema de la tabla `vectores_rag_fae` (id, chunk_id, categoria_id, seccion, fuente, page_content, metadata_json JSONB, embedding VECTOR(1536)) con índice HNSW de coseno debe mantenerse compatible. Todo dato nuevo adicional va dentro de `metadata_json`, salvo que propongas explícitamente una migración.

## 4. Principios de trabajo

Trabaja por fases y no avances a la siguiente sin dejar evidencia de la anterior (conteos, muestras, registros de error). No inventes contenido bajo ninguna circunstancia: si un texto completo no pudo obtenerse legítimamente, el fragmento debe declararlo como tal (por ejemplo `nivel_contenido: "resumen"`) y nunca rellenarse con texto generado por ti. Todo fragmento debe poder rastrearse hasta una URL y un identificador de fuente. Cuando una decisión sea ambigua y barata de revertir, decide y regístrala; cuando sea costosa de revertir, detente y pregunta.

## 5. Fase 1: inventario, verificación y deduplicación de fuentes

Carga el manifiesto y contrástalo con los tres Excel y el Word. Confirma que el número de fuentes únicas es consistente, que no se perdió ninguna referencia y que las dos matrices de referencias virtuales son realmente la misma. Normaliza DOI (minúsculas, sin prefijo `https://doi.org/`) y títulos (sin acentos ni puntuación) para la clave de deduplicación. Entrega un resumen de cuántas fuentes hay por categoría y por tipo de acceso, y una lista de las que tengan datos incompletos.

## 6. Fase 2: obtención del texto completo mediante web scraping responsable

Esta es la fase central. Para cada fuente debes ejecutar una cascada de estrategias según su tipo de acceso, deteniéndote en la primera que entregue texto completo utilizable. Registra en un archivo `log_adquisicion.csv` el resultado de cada intento (fuente, estrategia, URL final, código HTTP, método de extracción, número de páginas o palabras, y motivo de fallo si lo hubo).

Las fuentes con DOI (la mayor parte de los artículos, 44 en el manifiesto) se resuelven así: consulta Crossref para validar metadatos, luego la API de Unpaywall (requiere un correo en el parámetro `email`; usa uno que yo te indique y no inventes uno) y OpenAlex para localizar una versión de acceso abierto, y como alternativa Semantic Scholar y CORE. Si existe un PDF o HTML de acceso abierto legítimo, descárgalo. Si el artículo está tras un muro de pago y no hay versión abierta, no intentes eludirlo: conserva únicamente el resumen (abstract) que la propia editorial o Crossref publiquen abiertamente y márcalo como contenido parcial.

Las referencias de PubMed (2) se resuelven con Europe PMC y PubMed Central, que ofrecen texto completo cuando el artículo es de acceso abierto, y en caso contrario solo el abstract.

Las siete referencias cuya URL es una búsqueda de Google Scholar no son fuentes sino localizadores. Nunca hagas scraping de `scholar.google.com`. Resuélvelas buscando el título exacto en OpenAlex, Crossref y Semantic Scholar para obtener el DOI real y luego aplica la cascada de DOI. Corrige la URL en el manifiesto con el enlace definitivo.

Las normas chilenas (Leyes 21.302, 21.430 y 21.760, de BCN LeyChile) se obtienen descargando el texto de la norma, preferentemente en su versión estructurada (XML) o HTML, y se segmentan por artículo con su numeral, título y vigencia. Conserva la fecha de última versión consultada. Las orientaciones técnicas del SENAME/SPE y los PDF de UNICEF Chile y del Servicio de Protección se descargan directamente, se extrae el texto página por página y se conserva el número de página para la cita.

Los repositorios institucionales (University of East Anglia, Universidad de Barcelona, Universidad de Sevilla, USS, Observatorio de la Infancia) suelen exponer en la ficha un enlace al PDF depositado: abre la ficha, localiza el enlace de descarga (a menudo con `citation_pdf_url` en las metaetiquetas) y descarga el archivo.

Las fuentes editoriales (Alianza Editorial, Oxford University Press, CoramBAAF, Ediciones Universidad Alberto Hurtado, JSTOR) son libros comerciales. Solo se puede obtener la ficha pública y metadatos; el texto completo únicamente si el libro es Open Access verificable (por ejemplo, el volumen de JSTOR sobre adopción desde el cuidado podría serlo: verifícalo, no lo asumas). Si no lo es, deja la fuente marcada como "solo metadatos" y propón en el informe final alternativas abiertas equivalentes.

Las diez fuentes clasificadas como "OTRO" en el manifiesto (ResearchGate, observatoriodelainfancia.es, revistas.um.es, cambridge.org, PMC, entre otras) requieren revisión caso a caso. ResearchGate bloquea el acceso automatizado: no intentes sortear sus protecciones; busca la misma obra en un repositorio abierto o recomiéndame descargarla manualmente.

Reglas técnicas del scraping. Usa `requests` o `httpx` con reintentos y espera exponencial, un `User-Agent` honesto que identifique el proyecto académico y un contacto, un retardo mínimo de uno a dos segundos entre solicitudes al mismo dominio y concurrencia limitada por dominio. Respeta `robots.txt` y los términos de uso de cada sitio. Cachea cada respuesta en disco para no repetir descargas. Para HTML usa `trafilatura` (con `readability-lxml` o `BeautifulSoup` de respaldo) y para PDF `PyMuPDF` o `pdfplumber`, con OCR (`ocrmypdf` o `pytesseract`) solo si el PDF es una imagen escaneada. Nunca recurras a Sci-Hub, bibliotecas pirata, credenciales ajenas, rotación de proxies para evadir bloqueos ni cualquier mecanismo que eluda un control de acceso. Si un sitio responde 403, 429 o muestra un captcha, registra el fallo y continúa.

## 7. Fase 3: extracción, limpieza y estructuración del texto

Para cada documento obtenido, produce un texto limpio conservando la estructura: título, autores, resumen, y secciones numeradas (introducción, método, resultados, discusión, implicancias o recomendaciones para la práctica). Elimina encabezados y pies de página repetidos, números de página sueltos, bibliografías extensas (conserva la lista de referencias en un campo aparte, no en el texto vectorizado), tablas ilegibles y guiones de corte de línea. Normaliza espacios y codificación UTF-8, y corrige la separación de palabras típica de PDF. Detecta el idioma de cada documento: una parte importante de la literatura está en inglés (Reino Unido, Australia, Estados Unidos).

Decide y documenta cómo tratarás el inglés. Mi recomendación es no traducir el texto original antes de vectorizar, y conservarlo en su idioma con metadato `idioma: "en"`, dado que `text-embedding-3-small` es multilingüe y las consultas en español recuperarán bien contenido en inglés; a cambio, añade a cada fragmento en inglés un breve resumen en español generado de forma fiel y marcado como `resumen_es_generado`, de modo que el generador de respuestas del RAG tenga contexto en el idioma del usuario. Si propones otra estrategia, justifícala con una prueba.

## 8. Fase 4: refuerzo de contenido práctico y de CAT-04

El defecto de fondo señalado por el profesor es que el sistema no contesta preguntas prácticas, como qué hacer ante una pataleta, cómo preparar a un niño para el egreso o cómo manejar la crisis emocional de un adolescente acogido. Esto no se corrige solo con más texto de estudios, sino con fuentes orientadas a la acción. Dentro del corpus existente ya hay recursos prácticos que deben priorizarse: las orientaciones técnicas del programa FAE (SENAME 2021), el lineamiento técnico del SPE de 2026 sobre acompañamiento, la guía "Caminando hacia la adopción" (Salvo Agoglia y Robinson, 2022), los "Key principles for foster carers and adopters" (Neil y Beek, 2020), el modelo "Moving to adoption" de la UEA, el programa "Caminar en familia" (Balsells, 2015), el modelo de base segura (Schofield y Beek, 2014) y la guía de USS sobre manejo de crisis emocionales para familias de acogida.

Además, busca y propón fuentes complementarias de acceso abierto y calidad institucional para cubrir crianza práctica, limitándote a dominios de una lista blanca: organismos oficiales chilenos (servicioproteccion.gob.cl, bcn.cl, minsal.gob.cl, junaeb.cl, crececontigo.gob.cl), organismos internacionales (unicef.org, who.int, paho.org), universidades y repositorios académicos reconocidos, y guías de organizaciones de reconocido prestigio en acogimiento (por ejemplo CoramBAAF, NSPCC, Child Welfare Information Gateway). Los temas mínimos a cubrir son manejo de conductas desafiantes y pataletas, apego y vínculo en niños con historia de trauma, comunicación con el niño sobre su historia, contacto con la familia de origen, regulación emocional y crianza informada en trauma, adolescentes en acogimiento, y preparación para la separación o el egreso. Antes de incorporar cualquier fuente nueva, entrégame la lista candidata con URL, institución, licencia o condiciones de uso y categoría propuesta, y espera mi confirmación. No incorpores contenido de blogs, foros ni fuentes sin autoría identificable.

Mi meta cuantitativa es que CAT-04 pase de 14 fragmentos a una cobertura comparable a las demás categorías, con fragmentos que contengan instrucciones o criterios accionables y no solo descripciones de estudios.

## 9. Fase 5: fragmentación (chunking), metadatos y deduplicación del corpus

Fragmenta respetando la estructura semántica del documento y no por ventanas ciegas de caracteres. Como regla inicial usa fragmentos de entre 300 y 600 tokens con solapamiento de 50 a 100 tokens, cortando en límites de párrafo o sección; para normas, un fragmento por artículo (dividiendo los artículos muy largos por inciso). Cada fragmento debe ser autocontenido: antepón una línea de contexto breve con el título de la obra, la sección y la categoría, de forma que el fragmento tenga sentido fuera de su documento. Mide el tamaño real en tokens con `tiktoken` (codificación `cl100k_base`) y comprueba que ninguno supere el límite del modelo.

El `metadata_json` de cada fragmento debe incluir como mínimo: `id_fuente`, `titulo`, `autores`, `anio`, `doi`, `url_fuente`, `url_descarga`, `fecha_acceso`, `licencia_o_condicion` cuando se conozca, `tipo_documento` (norma, guía, artículo empírico, revisión, libro, orientación técnica), `idioma`, `nivel_contenido` (`texto_completo`, `resumen_abstract` o `solo_metadatos`), `pagina_o_articulo`, `seccion_documento`, `hash_contenido` y `categoria_id`. Conserva `archivo_origen` de la matriz bibliográfica de donde proviene la referencia.

La deduplicación debe hacerse en tres niveles. Primero, por fuente: una referencia presente en varias matrices se procesa una sola vez, anotando en `origenes_matriz` todas las matrices donde aparece. Segundo, por contenido exacto: calcula SHA-256 del texto normalizado del fragmento y elimina los repetidos. Tercero, por casi-duplicado: calcula similitud entre embeddings reales (umbral de coseno mayor o igual a 0,95 como punto de partida) o `MinHash` sobre el texto, revisa los pares candidatos y conserva el más completo. Reporta cuántos fragmentos eliminó cada nivel.

Las fichas bibliográficas actuales no deben desaparecer, pero su rol cambia. Mantén una ficha por fuente (no cuatro) como fragmento de tipo `ficha_bibliografica`, útil para responder preguntas sobre qué estudios existen, y trata el resto del corpus como contenido de fondo. Las diez orientaciones de preacogimiento de la hoja "Orientaciones preacogimiento" se conservan como contenido propio de CAT-04 con su indicador verificable.

## 10. Fase 6: embeddings reales con la API de OpenAI

Reemplaza por completo la generación de vectores. Usa el SDK oficial `openai` con el modelo `text-embedding-3-small` (1536 dimensiones, sin parámetro `dimensions` que lo reduzca) y vectoriza el `page_content` exactamente como se almacenará en la base, sin transformaciones posteriores. La clave se lee de la variable de entorno `OPENAI_API_KEY`; jamás la escribas en el código, en el SQL ni en los logs. Envía los textos por lotes (por ejemplo 64 a 100 por solicitud), con reintentos ante errores 429 o 5xx, y guarda los vectores en un archivo intermedio (`.parquet` o `.npy`) junto al `chunk_id` y el hash del texto para no repetir llamadas pagadas si el proceso se interrumpe. Si la clave no está disponible, detente y avísame; en ningún caso rellenes con vectores simulados.

Antes de cargar nada, ejecuta una validación que demuestre que los vectores son reales. Calcula la norma de cada vector (debe ser cercana a 1, porque OpenAI los entrega normalizados), la media y la desviación estándar de la similitud coseno entre pares aleatorios de fragmentos (en un corpus temático real debería haber una media claramente mayor que cero y una desviación mayor que 0,0257), y comprueba con pares parafraseados que la similitud sea alta (por ejemplo, una pregunta sobre "qué hacer ante una rabieta de un niño acogido" frente a un fragmento sobre manejo de conducta desafiante debe superar con holgura a un fragmento sobre una ley). Incluye en el informe una tabla con al menos quince consultas de prueba y los tres fragmentos recuperados para cada una.

## 11. Fase 7: carga en PostgreSQL y entregables

Regenera el SQL de inserción o, preferiblemente, carga directamente con `psycopg2` y el adaptador de `pgvector` (`pgvector.psycopg2.register_vector`) usando inserciones parametrizadas por lotes dentro de una transacción, y exporta además un `insert_vectores_rag_fae.sql` actualizado para quien prefiera ejecutarlo en pgAdmin. Antes de insertar, vacía la tabla (`TRUNCATE ... RESTART IDENTITY`) con confirmación explícita mía, ya que se pierden los 246 registros anteriores. Considera si conviene reconstruir el índice HNSW después de la carga masiva y ajusta `ef_search` en las consultas de prueba.

Actualiza `verificar_estado.sql` para que además muestre el conteo por categoría, por `nivel_contenido` y por `tipo_documento`, la cantidad de fuentes distintas, la ausencia de duplicados por `hash_contenido` y la distribución del tamaño de los fragmentos. Actualiza `query_rag.py` para que use la API real en la consulta, acepte filtro por categoría y muestre la similitud coseno junto con la cita de origen (título, página y URL).

## 12. Restricciones legales y éticas

El proyecto es académico y el contenido pertenece a terceros. Solo debes almacenar texto completo cuando la obra sea de dominio público, tenga licencia abierta o sea documentación oficial de libre acceso; en los demás casos, conserva únicamente metadatos y el resumen que la editorial publique abiertamente. Registra siempre la procedencia y la condición de uso de cada fuente para poder citarla. No recolectes datos personales de ningún tipo (los documentos sobre niños, niñas y adolescentes pueden contener casos descritos: si encuentras información identificable, no la incorpores). No hagas scraping de plataformas que lo prohíben ni de sitios que requieran inicio de sesión. Si una fuente clave es inaccesible por estas vías, repórtalo y sugiere que yo la obtenga manualmente desde la biblioteca de la universidad.

## 13. Formato de entrega y criterios de aceptación

Entrega los siguientes artefactos: el manifiesto actualizado con el resultado final de cada fuente; `log_adquisicion.csv`; la carpeta de textos extraídos y limpios, un archivo por fuente; el script o módulo de Python reproducible que ejecuta todo el pipeline (con parámetros por línea de comandos y sin secretos); el SQL actualizado y `verificar_estado.sql`; y un informe técnico breve en Markdown con las cifras de cada fase.

El trabajo se considerará aceptable cuando se cumpla lo siguiente: ningún vector proviene de un generador simulado y la validación estadística lo demuestra; no existen fragmentos duplicados por contenido ni fuentes procesadas más de una vez; el porcentaje de fuentes con `texto_completo` frente a `resumen_abstract` y `solo_metadatos` está reportado con la lista nominal de las que quedaron incompletas y la razón; CAT-04 tiene una cobertura sustancialmente mayor y contenido accionable; y las consultas de prueba prácticas devuelven fragmentos que realmente responden la pregunta. Al terminar, resume en pocas líneas qué hiciste, qué quedó pendiente y qué decisiones requieren mi aprobación. Empieza ahora por la Fase 1 y muéstrame su resultado antes de pasar a la Fase 2.

---

## Anexo A. Particularidades por dominio presente en la bibliografía

Los DOI del manifiesto pertenecen principalmente a Elsevier (Children and Youth Services Review, Child Abuse and Neglect), SAGE (Adoption and Fostering), Taylor & Francis, Springer y SciELO Brasil. Elsevier, SAGE y Taylor & Francis suelen estar tras muro de pago, por lo que se debe depender de Unpaywall, de repositorios institucionales de los autores y de Europe PMC. Springer publica parte de su producción como Open Access y los artículos de SciELO son abiertos. El repositorio de la University of East Anglia (`ueaeprints.uea.ac.uk`) ofrece la mayoría de sus informes de investigación en PDF libre. Los documentos de `gov.uk` son HTML o PDF de licencia abierta (Open Government Licence). `servicioproteccion.gob.cl` y `sename.cl` publican PDF oficiales de libre acceso. LeyChile (`bcn.cl/leychile`) es una aplicación dinámica, por lo que conviene usar su endpoint de exportación de la norma en lugar de intentar leer la página renderizada.

## Anexo B. Plantilla de registro de un fragmento

Cada fragmento debe poder serializarse con esta forma lógica, de modo que cualquier fila de la base sea autoexplicativa:

```json
{
  "chunk_id": "F023_s02_c004",
  "categoria_id": "CAT-03",
  "seccion": "Principios clave para cuidadores durante la transición",
  "fuente": "Neil & Beek (2020). Key principles for foster carers and adopters...",
  "page_content": "Contexto: ... \n\nTexto del fragmento tal como se vectoriza.",
  "metadata_json": {
    "id_fuente": "F027",
    "doi": null,
    "url_fuente": "https://ueaeprints.uea.ac.uk/id/eprint/74666/",
    "url_descarga": "https://ueaeprints.uea.ac.uk/.../file.pdf",
    "fecha_acceso": "2026-11-11",
    "tipo_documento": "guia_practica",
    "idioma": "en",
    "nivel_contenido": "texto_completo",
    "pagina_o_articulo": "p. 4-5",
    "hash_contenido": "sha256:...",
    "origenes_matriz": ["Matriz_referencias_virtuales", "Matriz_autocuidado"]
  }
}
```
