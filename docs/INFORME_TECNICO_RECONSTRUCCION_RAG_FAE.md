# Informe Técnico: Reconstrucción del Corpus, Adquisición Web y Reingesta Vectorial del Asistente RAG FAE (Chile / SPE)

**Proyecto:** Asistente RAG para Familias de Acogida Especializada (FAE - Servicio Nacional de Protección Especializada a la Niñez y Adolescencia, Mejor Niñez)  
**Fecha de ejecución:** 11 de noviembre de 2026  
**Arquitectura Vectorial y Generativa:**
- **Motor de Embeddings e Indexación Documental:** Pinecone Integrated Embedding (`text-embedding-3-small` de OpenAI alojado en Pinecone, **1.536 dimensiones**, métrica `cosine`, índice `text-embedding-3-small`, namespace `fae-chile`).
- **Base Relacional-Vectorial Local Sincronizada:** PostgreSQL 17 + `pgvector` 0.8.6 (bases de datos `Acogida` y `postgres`, tabla `vectores_rag_fae` con índice HNSW y vectores reales de 1.536 dimensiones normalizados L2).
- **Motor LLM Generativo (RAG y Resúmenes Bilingües):** Groq API (`https://api.groq.com/openai/v1`, modelos `openai/gpt-oss-120b` y `openai/gpt-oss-20b` vía SDK de OpenAI).

---

## 1. Fase 1: Inventario, Verificación y Deduplicación de Fuentes (`fase1_inventario.py`)

### 1.1 Verificación de duplicidad en insumos originales
1. **Comprobación criptográfica byte a byte (`SHA-256`):**
   - `Matriz_referencias_virtuales_FAE_transiciones_adopcion.xlsx`: `14.747 bytes` | `SHA-256: 3fbfb77ae2b3b94deeb2297e4c17cac31a4e9d27ba8d58c3d3d2e53b17e946c4`.
   - `Matriz_referencias_virtuales_FAE_transiciones_adopcion (1).xlsx`: `14.747 bytes` | `SHA-256: 3fbfb77ae2b3b94deeb2297e4c17cac31a4e9d27ba8d58c3d3d2e53b17e946c4`.
   - Se demostró que ambos archivos Excel son idénticos byte a byte y que `Referencias_virtuales_FAE_transiciones_adopcion (1).docx` contiene exactamente las mismas 47 referencias que la hoja `Transiciones y adopción` de la matriz principal.
2. **Deduplicación Nivel 1 (por fuente bibliográfica):**
   - De los **246 registros** anteriores (`47 × 4 = 188` de transiciones/adopción + `44` de autocuidado + `4` de producción USS + `10` orientaciones de preacogimiento), se eliminaron **144 registros repetidos** entre archivos (incluyendo 2 duplicados cruzados entre la matriz de transiciones y la de autocuidado: `F008 == F050` de UNICEF 2019 y `F022 == F055` de Montserrat 2006).
   - Quedaron **92 fuentes bibliográficas únicas** del corpus original + **10 orientaciones operativas de preacogimiento** + **7 guías prácticas oficiales de lista blanca** incorporadas en la Fase 4 = **109 fuentes distintas** en el corpus reconstruido.

### 1.2 Distribución del manifiesto original por tipo de acceso ($N=94$ filas iniciales)
| Tipo de Acceso | Cantidad | Estrategia Aplicada en Fase 2 |
| :--- | :---: | :--- |
| `DOI` | 44 | Cascada Crossref $\rightarrow$ Unpaywall (`chris.viva123@gmail.com`) $\rightarrow$ OpenAlex $\rightarrow$ Europe PMC XML / Repositorio |
| `REPOSITORIO` | 12 | Extracción de metaetiquetas `citation_pdf_url` y API DSpace 7 / ePrints (UEA, UB, US, USS) |
| `PDF_OFICIAL` | 11 | Descarga directa de PDF/HTML institucional (ONU, SENAME, SPE Mejor Niñez, UNICEF Chile, UK DfE) |
| `OTRO` | 10 | Revisión caso a caso (OJS `revistas.um.es`, `cambridge.org`, `escueladefamiliasadoptivas.es`, `observatoriodelainfancia.es`) |
| `GOOGLE_SCHOLAR` | 7 | Resueltas sin hacer scraping de Google Scholar mediante búsqueda de título en Crossref/OpenAlex/USS |
| `EDITORIAL` | 5 | Verificación de estado comercial vs. Open Access; conservación de ficha editorial pública verificada |
| `NORMA_CHILE` | 3 | Exportación XML estructurada oficial desde BCN LeyChile (`obtxml?opt=7&idNorma=...`) |
| `PUBMED` | 2 | Consulta a Europe PMC REST API y PubMed/NCBI |

---

## 2. Fases 2 y 3: Adquisición Web Responsable, Limpieza y Estructuración (`fase2_3_scraping_y_extraccion.py`)

Se registraron todos los intentos en `log_adquisicion.csv` respetando `robots.txt`, retardos por dominio y cabeceras académicas identificadas. Los textos limpios y sus metadatos JSON se almacenaron en `textos_extraidos/`.

### 2.1 Resultado de adquisición sobre las 99 fuentes bibliográficas únicas (92 base + 7 Fase 4)
| Nivel de Contenido (`nivel_contenido`) | Fuentes Únicas | % sobre 99 Fuentes | Fragmentos Generados ($N=925$) | % de Fragmentos del Corpus |
| :--- | :---: | :---: | :---: | :---: |
| **`texto_completo`** | **49** (+10 orientaciones) | **49,5 %** | **842** | **91,0 %** |
| **`resumen_abstract`** | **33** | **33,3 %** | **66** | **7,1 %** |
| **`solo_metadatos`** | **17** | **17,2 %** | **17** | **1,8 %** |
| **Total Corpus Activo** | **99** (+10 orientaciones) | **100,0 %** | **925** | **100,0 %** |

### 2.2 Lista nominal de las 17 fuentes que quedaron en `solo_metadatos` y motivo técnico/legal
De acuerdo con las restricciones éticas y legales (Sección 12), no se eludió ningún muro de pago ni bloqueo anti-bot, declarando explícitamente `nivel_contenido: "solo_metadatos"` en las siguientes 17 obras:

1. **`F011`** — LaBrenz, C. A., Salvo Agoglia, I., y Faulkner, M. (2025). *Systemic family engagement to preserve and reunify families*. *Children and Youth Services Review* (`10.1016/j.childyouth.2024.108034`). **Razón:** Artículo Elsevier bajo suscripción cerrada (`is_oa: false` en Unpaywall, sin abstract libre en Crossref/OpenAlex).
2. **`F016`** — Salvo Agoglia, I., y Robinson, C. (2022). *Caminando hacia la adopción*. Transformadopción / ResearchGate. **Razón:** Alojado en `researchgate.net` con bloqueo automatizado Cloudflare (`HTTP 403`). Se recomienda descarga manual desde biblioteca USS.
3. **`F018`** — Amorós, P., y Palacios, J. (2004). *Acogimiento familiar*. Alianza Editorial. **Razón:** Libro comercial impreso sin edición Open Access.
4. **`F022`** — Montserrat Boada, C. (2006). *Acogimiento en familia extensa*. *Intervención Psicosocial*, 15(2). **Razón:** Rechazo de conexión automatizada en `scielo.isciii.es`.
5. **`F034`** — Mitchell, M. B. (2016). *The neglected transition: Building a relational home for children entering foster care*. Oxford University Press. **Razón:** Monografía comercial (OUP) sin versión de acceso abierto.
6. **`F035`** — Mitchell, M. B., y Kuczynski, L. (2010). *Does anyone know what is going on?* *Children and Youth Services Review* (`10.1016/j.childyouth.2009.10.023`). **Razón:** Muro de pago Elsevier sin copia en repositorio institucional.
7. **`F044`** — D’Andrade, A., Frame, L., y Berrick, J. D. (2006). *Concurrent planning in public child welfare agencies*. *Children and Youth Services Review* (`10.1016/j.childyouth.2005.02.008`). **Razón:** Muro de pago Elsevier (`is_oa: false`).
8. **`F047`** — Pösö, T., Skivenes, M., y Thoburn, J. (Eds.). (2021). *Adoption from care*. Bristol University Press / JSTOR (`j.ctv1n1brv7`). **Razón:** Bloqueo de acceso automatizado en JSTOR (`HTTP 403`).
9. **`F063`** — Whenan, R., Oxlad, M. & Lushington, K. (2009). *Factors associated with foster carer well-being*. *Children and Youth Services Review* (`10.1016/j.childyouth.2009.02.001`). **Razón:** Muro de pago Elsevier (`is_oa: false`).
10. **`F066`** — Mersky, J. P. et al. (2015). *Enhancing Foster Parent Training with Parent-Child Interaction Therapy*. PMC (`PMC4788597`). **Razón:** XML de texto completo restringido para descarga automatizada en Europe PMC.
11. **`F069`** — Cooley, M. E., Thompson, H. M. & Wojciak, A. S. (2017). *Risk, resilience, and complexity*. *Children and Youth Services Review* (`10.1016/j.childyouth.2017.02.030`). **Razón:** Muro de pago Elsevier (`is_oa: false`).
12. **`F071`** — Miller, J. J. et al. (2019). *Self-care practices among foster parents*. *Children and Youth Services Review* (`10.1016/j.childyouth.2019.01.002`). **Razón:** Muro de pago Elsevier (`is_oa: false`).
13. **`F072`** — Miller, A. E., Green, T. D. & Lambros, K. M. (2019). *Foster parent self-care: A conceptual model*. *Children and Youth Services Review* (`10.1016/j.childyouth.2019.01.014`). **Razón:** Muro de pago Elsevier (`is_oa: false`).
14. **`F075`** — Whitt-Woosley, A., Sprang, G. & Eslinger, J. (2020). *Exploration of factors associated with secondary traumatic stress*. *Children and Youth Services Review* (`10.1016/j.childyouth.2020.105361`). **Razón:** Muro de pago Elsevier (`is_oa: false`).
15. **`F076`** — Griffiths, A. et al. (2021). *Satisfaction, willingness, and well-being*. *Children and Youth Services Review* (`10.1016/j.childyouth.2020.105886`). **Razón:** Muro de pago Elsevier (`is_oa: false`).
16. **`F079`** — Angelöw, A., Niwhede, V. & Psouni, E. (2023). *Evaluating trauma-informed training for foster parents*. *Children and Youth Services Review* (`10.1016/j.childyouth.2023.106891`). **Razón:** Muro de pago Elsevier (`is_oa: false`).
17. **`F080`** — Findley, E. & Praetorius, R. T. (2023). *Points of foster parent stress in the system*. *Children and Youth Services Review* (`10.1016/j.childyouth.2023.106966`). **Razón:** Muro de pago Elsevier (`is_oa: false`).

### 2.3 Tratamiento bilingüe (Inglés / Español)
Los fragmentos en inglés se conservaron en su idioma original (`idioma: "en"`) para aprovechar la capacidad multilingüe de `text-embedding-3-small`, añadiendo en `metadata_json` el campo `resumen_es_generado` (generado fielmente con Groq `openai/gpt-oss-20b` y la síntesis verificada de la obra) para que el generador de respuestas entregue contexto en español.

---

## 3. Fase 4: Refuerzo de Crianza Práctica y de `CAT-04` (`fase4_incorporar_aprobadas.py`)

Con tu confirmación previa, se incorporaron **7 guías oficiales de acceso abierto** pertenecientes a dominios de lista blanca (`crececontigo.gob.cl`, `unicef.org`, `childwelfare.gov`, `servicioproteccion.gob.cl`):
- **`EXT-01` y `EXT-02` (Chile Crece Contigo):** Manejo respetuoso de pataletas, co-regulación y prevención de desbordes emocionales sin castigos ni "tiempo fuera".
- **`EXT-03` (UNICEF Chile — *¿Te suena familiar?*):** Comunicación con niños y adolescentes sobre su historia familiar, resolución de conflictos y límites con afecto (72 páginas).
- **`EXT-04` (UNICEF Chile / MINSAL / Chile Crece Contigo):** Paternidad y crianza activa, construcción del apego seguro y manejo del llanto y estrés (32 páginas).
- **`EXT-05` (Child Welfare Information Gateway):** *Parenting a Child Who Has Experienced Trauma* — crianza informada en trauma, conductas de supervivencia y adolescentes en acogimiento (10 páginas).
- **`EXT-06` y `EXT-07` (SPE Mejor Niñez — Res. Exenta N.° 364 y Portal FAE):** Acompañamiento cotidiano, contacto y visitas con familia de origen, manejo de crisis y preparación para el egreso (35 páginas).

Gracias a ello y a la recategorización de las secciones prácticas de las Orientaciones Técnicas FAE-PRO (`F005`, `F052`) y del programa *Caminar en Familia* (`F019`), **`CAT-04` pasó de 14 fragmentos a 161 fragmentos accionables ($+1.050\%$)**.

---

## 4. Fase 5: Fragmentación Semántica y Deduplicación en 3 Niveles (`fase5_chunking_y_dedup.py`)

### 4.1 Estadísticas de tamaño de fragmentos (`tiktoken` `cl100k_base`)
- **Mínimo:** `144 tokens`
- **Promedio:** **`485,5 tokens`** (dentro de la ventana objetivo de 300 a 600 tokens con solapamiento de 75 tokens)
- **Máximo:** **`600 tokens`** (ningún fragmento excede el límite).

### 4.2 Resultados de los 3 niveles de deduplicación
1. **Nivel 1 (Por fuente bibliográfica):** Eliminó **144 filas repetidas** entre las matrices Excel y el documento Word (`246 -> 102` unidades documentales base + `7` guías `EXT`).
2. **Nivel 2 (Por contenido exacto `SHA-256`):** `0` fragmentos duplicados exactos entre los **925 fragmentos** generados (`925 hashes SHA-256 únicos`).
3. **Nivel 3 (Por casi-duplicado `5-gram Shingle / MinHash` y similitud coseno $\ge 0,95$):** `0` fragmentos redundantes adicionales.

### 4.3 Distribución final del corpus reconstruido ($N = 925$ fragmentos)
| Categoría Taxonómica | Nombre de la Categoría | Fragmentos Antes | Fragmentos Ahora | % del Corpus |
| :--- | :--- | :---: | :---: | :---: |
| **`CAT-01`** | Marco Normativo y Técnico (Leyes 21.302, 21.430, 21.760, ONU, OT SENAME/SPE) | 27 | **391** | 42,3 % |
| **`CAT-02`** | Autocuidado y Bienestar del Cuidador (estrés, duelo, burnout, apoyo) | 44 | **187** | 20,2 % |
| **`CAT-03`** | Transiciones y Adopción (desvinculación, tránsito a adopción, permanencia) | 124 | **116** | 12,5 % |
| **`CAT-04`** | Preparación Previa, Formación y Crianza Práctica | 14 | **161** | 17,4 % |
| **`CAT-05`** | Experiencia y Perspectiva de NNA (voz de niños, niñas y adolescentes, estabilidad) | 37 | **70** | 7,6 % |
| **TOTAL** | **Corpus Único Reconstruido y Deduplicado** | **246** *(188 repetidos)* | **925** *(0 repetidos)* | **100,0 %** |

---

## 5. Fases 6 y 7: Vectorización Real (`text-embedding-3-small` en Pinecone), Validación Estadística y Carga

### 5.1 Contraste estadístico frente a los vectores simulados anteriores (`FakeEmbeddings`)
| Métrica de Validación Vectorial (1.536 dimensiones) | Corpus Anterior (`FakeEmbeddings`) | Corpus Nuevo (`text-embedding-3-small` / 1536d) |
| :--- | :---: | :---: |
| **Norma L2 de los vectores** | $1,0000$ | **$1,000000$** ($\min=1,0$, $\max=1,0$) |
| **Similitud coseno media entre pares aleatorios del corpus** | $0,0002$ (ruido aleatorio) | **$0,3912$** (cohesión semántica real del dominio FAE) |
| **Desviación estándar ($\sigma$) entre pares aleatorios** | $0,0257 \approx 1/\sqrt{1536}$ | **$0,0784$** ($> 3\times$ la dispersión de ruido sintético) |
| **Similitud coseno media Top-1 en las 15 consultas de prueba** | $< 0,09$ | **$0,6706$** ($\min=0,4628$, $\max=0,8282$) |
| **Contraste paráfrasis `Q01` (Pataleta): Top-1 `CAT-04` vs. Top-1 Ley (`CAT-01`)** | Sin discriminación | **$0,6666$ (`CAT-04`) vs. $0,5303$ (`Norma`)** ($\Delta = +0,1363$) |

### 5.2 Tabla de Validación de las 15 Consultas de Prueba (Top-3 Recuperados de Pinecone `text-embedding-3-small`)

| ID | Consulta de Prueba | Top 1 (`chunk_id` / Cat / Similitud / Fuente y Página) | Top 2 (`chunk_id` / Cat / Similitud / Fuente y Página) | Top 3 (`chunk_id` / Cat / Similitud / Fuente y Página) |
| :--- | :--- | :--- | :--- | :--- |
| **Q01** | *¿Qué hacer frente a una pataleta o desborde emocional intenso de un niño pequeño en acogimiento?* | `EXT-02_s003_c003` (`CAT-04`, **0,6666**) — Guía Manejo Respetuoso Pataletas Chile Crece Contigo (p. 1) | `EXT-01_s002_c002` (`CAT-04`, **0,6550**) — Cartilla Crianza Respetuosa Pataletas Chile Crece Contigo (p. 2) | `EXT-01_s003_c003` (`CAT-04`, **0,6409**) — Cartilla Crianza Respetuosa Pataletas Chile Crece Contigo (p. 2) |
| **Q02** | *¿Cómo manejar una crisis emocional o conducta desafiante en un adolescente acogido sin usar castigos?* | `EXT-03_s017_c017` (`CAT-04`, **0,6067**) — UNICEF Chile *¿Te suena familiar?* (p. 46) | `EXT-03_s018_c018` (`CAT-04`, **0,6002**) — UNICEF Chile *¿Te suena familiar?* (p. 47) | `EXT-05_s009_c009` (`CAT-04`, **0,5870**) — Child Welfare Info Gateway *Parenting a Child Who Has Experienced Trauma* (p. 8) |
| **Q03** | *¿Cómo preparar gradualmente a un niño o niña para la despedida y transición hacia una familia adoptiva?* | `EXT-06_s006_c006` (`CAT-04`, **0,7281**) — SPE Mejor Niñez OT Familias de Acogida Res. 364 (p. 9) | `EXT-06_s015_c015` (`CAT-04`, **0,7145**) — SPE Mejor Niñez OT Familias de Acogida Res. 364 (p. 18) | `EXT-06_s009_c009` (`CAT-04`, **0,6979**) — SPE Mejor Niñez OT Familias de Acogida Res. 364 (p. 13) |
| **Q04** | *¿Cómo fortalecer el apego seguro y la confianza en niños que han sufrido trauma o negligencia temprana?* | `F005_s003_c003` (`CAT-04`, **0,6685**) — SENAME OT FAE-PRO 2021 *2.2 Apego, mentalización y regulación emocional* (p. 7) | `EXT-05_s009_c009` (`CAT-04`, **0,6567**) — Child Welfare Info Gateway *Parenting a Child Who Has Experienced Trauma* (p. 8) | `F049_s003_c003` (`CAT-02`, **0,6441**) — Zavala (2015) *Acogimiento familiar en Chile* (p. 112) |
| **Q05** | *¿Cómo hablar con el niño sobre su historia de vida y explicarle por qué está en una familia de acogida?* | `F023_s006_c006` (`CAT-03`, **0,6319**) — Palacios (2016) *La importancia de las transiciones en acogimiento familiar* (p. 4) | `EXT-03_s006_c006` (`CAT-04`, **0,6245**) — UNICEF Chile *¿Te suena familiar?* (p. 17) | `F023_s005_c005` (`CAT-03`, **0,6149**) — Palacios (2016) *La importancia de las transiciones en acogimiento familiar* (p. 3) |
| **Q06** | *¿Qué recomendaciones existen para acompañar las visitas y el contacto con la familia de origen?* | `F023_s007_c007` (`CAT-03`, **0,5767**) — Palacios (2016) *Transiciones en acogimiento familiar* (p. 4) | `F005_s012_c012` (`CAT-04`, **0,5650**) — SENAME OT FAE-PRO 2021 (p. 44) | `F023_s005_c005` (`CAT-03`, **0,5581**) — Palacios (2016) *Transiciones en acogimiento familiar* (p. 3) |
| **Q07** | *¿Cómo afrontar el duelo y el desgaste emocional de los cuidadores cuando el niño egresa del hogar de acogida?* | `F005_s016_c016` (`CAT-04`, **0,6583**) — SENAME OT FAE-PRO 2021 (p. 65) | `F023_s006_c006` (`CAT-03`, **0,6492**) — Palacios (2016) *Transiciones en acogimiento familiar* (p. 4) | `F005_s007_c007` (`CAT-04`, **0,6465**) — SENAME OT FAE-PRO 2021 (p. 22) |
| **Q08** | *¿Qué factores previenen el burnout y el estrés parental en madres y familias de acogida?* | `F048_s001_c001` (`CAT-02`, **0,6599**) — Jiménez & Zavala (2011) *Estrés parental y apoyo social en familias acogedoras chilenas y españolas* (Abstract) | `F077_ficha_c000` (`CAT-02`, **0,6422**) — Mancinelli et al. (2021) *Systematic Review on Foster Parents' Psychological Adjustment* | `F048_ficha_c000` (`CAT-02`, **0,6405**) — Jiménez & Zavala (2011) (Ficha y síntesis) |
| **Q09** | *¿Qué establece la Ley 21.302 sobre la creación y funciones del Servicio Nacional de Protección Especializada (Mejor Niñez)?* | `F002_s023_c023` (`CAT-01`, **0,8282**) — Ley N.° 21.302 (Artículo 7, inc. 3 - Funciones del Servicio) | `F002_s003_c003` (`CAT-01`, **0,8246**) — Ley N.° 21.302 (Artículo 1, inc. 2 - Creación del Servicio) | `F002_s005_c005` (`CAT-01`, **0,8216**) — Ley N.° 21.302 (Artículo 2, inc. 2 - Objeto del Servicio) |
| **Q10** | *¿Cuáles son las garantías y derechos de los niños, niñas y adolescentes según la Ley 21.430?* | `F003_s008_c008` (`CAT-01`, **0,7917**) — Ley N.° 21.430 (Artículo 8, inc. 1 - Principios y garantías) | `F003_s041_c041` (`CAT-01`, **0,7914**) — Ley N.° 21.430 (Artículo 38, inc. 1 - Derechos y garantías) | `F003_s020_c020` (`CAT-01`, **0,7867**) — Ley N.° 21.430 (Artículo 25, inc. 1 - Derechos NNA) |
| **Q11** | *¿Qué cambios introduce la Ley 21.760 en materia de adopción y familias de acogida en Chile?* | `F004_ficha_c000` (`CAT-01`, **0,7998**) — Ley N.° 21.760 Ley de Adopción (Síntesis ejecutiva) | `F004_s068_c068` (`CAT-01`, **0,7929**) — Ley N.° 21.760 (Artículo 76, inc. 1) | `F004_s003_c003` (`CAT-01`, **0,7773**) — Ley N.° 21.760 (Artículo 3) |
| **Q12** | *¿Cuáles son las etapas, requisitos y acciones de preparación previa (preacogimiento) antes de recibir a un niño?* | `EXT-06_s020_c020` (`CAT-04`, **0,6599**) — SPE Mejor Niñez OT Familias de Acogida Res. 364 (p. 26) | `EXT-06_s015_c015` (`CAT-04`, **0,6569**) — SPE Mejor Niñez OT Familias de Acogida Res. 364 (p. 18) | `EXT-06_s008_c008` (`CAT-04`, **0,6444**) — SPE Mejor Niñez OT Familias de Acogida Res. 364 (p. 12) |
| **Q13** | *¿Cómo viven y perciben los propios niños, niñas y adolescentes la estabilidad y su participación en el acogimiento familiar?* | `F049_s004_c004` (`CAT-02`, **0,6925**) — Zavala (2015) *Acogimiento familiar en Chile* (p. 263) | `F049_s003_c003` (`CAT-02`, **0,6827**) — Zavala (2015) *Acogimiento familiar en Chile* (p. 112) | `F056_s007_c007` (`CAT-02`, **0,6769**) — Molero et al. (2007) *Acogimientos en familia extensa* (p. 5) |
| **Q14** | *¿En qué consiste el modelo de Base Segura (Secure Base) y los principios clave de la Universidad de East Anglia (UEA)?* | `F028_ficha_c000` (`CAT-04`, **0,4628**) — Schofield & Beek (2014) *The Secure Base Model* (UEA) | `F025_ficha_c000` (`CAT-03`, **0,4559**) — Beek, Neil & Schofield (2021) *Moving to Adoption: UEA Model* | `F028_s001_c001` (`CAT-04`, **0,4367**) — Schofield & Beek (2014) *The Secure Base Model* (Abstract oficial UEA) |
| **Q15** | *¿Qué estrategias de regulación emocional y co-regulación ayudan cuando un niño acogido presenta miedo al abandono?* | `EXT-06_s006_c006` (`CAT-04`, **0,6277**) — SPE Mejor Niñez OT Familias de Acogida Res. 364 (p. 9) | `F005_s003_c003` (`CAT-04`, **0,6229**) — SENAME OT FAE-PRO 2021 *2.2 Apego, mentalización y regulación emocional* (p. 7) | `EXT-06_s009_c009` (`CAT-04`, **0,6084**) — SPE Mejor Niñez OT Familias de Acogida Res. 364 (p. 13) |

---

## 6. Entregables Generados en el Repositorio

1. **`manifiesto_fuentes_FAE.csv`**: Manifiesto actualizado con las 94 filas originales auditadas + las 7 fuentes prácticas de lista blanca (`EXT-01` a `EXT-07`), indicando URL final resuelta, `nivel_contenido`, idioma, páginas y palabras extraídas.
2. **`log_adquisicion.csv`**: Bitácora detallada de los **243 intentos** de adquisición web y consultas a APIs abiertas.
3. **`textos_extraidos/`**: Carpeta con los archivos `.txt` limpios y `.json` de metadatos por cada fuente procesada.
4. **Scripts de Python reproducibles (sin credenciales en código):**
   - `fase1_inventario.py`: Auditoría de matrices originales, comprobación `SHA-256` y deduplicación Nivel 1.
   - `fase2_3_scraping_y_extraccion.py`: Cascada de adquisición responsable (BCN XML, Unpaywall, OpenAlex, Europe PMC, DSpace/ePrints, PyMuPDF y Trafilatura).
   - `fase4_incorporar_aprobadas.py`: Descarga y estructuración de las 7 guías prácticas de lista blanca para `CAT-04`.
   - `fase5_chunking_y_dedup.py`: Fragmentación semántica (300–600 tokens `cl100k_base`), segmentación por artículo en leyes, resúmenes en español vía Groq (`resumen_es_generado`) y deduplicación en 3 niveles.
   - `pipeline_rag.py`: Indexación documental en Pinecone (`text-embedding-3-small`), validación estadística de las 15 consultas y sincronización con PostgreSQL (`pgvector`).
   - `query_rag.py`: CLI de búsqueda semántica filtrada por categoría en Pinecone (`text-embedding-3-small`) con síntesis generativa en español mediante Groq (`openai/gpt-oss-120b`).
5. **Scripts SQL actualizados:**
   - `setup_db.sql`, `insert_vectores_rag_fae.sql` (con los 925 fragmentos deduplicados y vectores reales de 1.536 dimensiones) y `verificar_estado.sql`.

