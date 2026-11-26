# Guía de Uso e Integración: Asistente RAG FAE Chile (Pinecone + PostgreSQL pgvector + Groq)
### Proyecto: Asistente RAG — Familias de Acogida Especializada (FAE Chile / SPE)
### Web Scraping Responsable, Deduplicación Multinivel, Chunking Semántico y Persistencia Vectorial

---

## 1. ¿Qué contiene este paquete entregable?

Este paquete contiene el sistema RAG completo, reconstruido y validado para el programa de **Familias de Acogida Especializada (FAE Chile / Servicio Nacional de Protección Especializada a la Niñez y Adolescencia)**:

* **925 fragmentos semánticos únicos y deduplicados** (400–600 tokens, media `485.5 tokens`, solapamiento `75 tokens`) extraídos de **99 fuentes bibliográficas únicas** (leyes de la BCN, manuales técnicos SENAME/SPE, artículos científicos Open Access y 7 guías oficiales de crianza práctica de UNICEF Chile y Chile Crece Contigo) más las **10 Orientaciones de Preacogimiento FAE**.
* **Cero duplicados** y **91.0% de texto completo real** (`842` chunks de texto completo, `66` de resumen/abstract oficial y `17` de metadatos).
* **Doble motor vectorial sincronizado (`1536 dimensiones`, similitud coseno):**
  1. **Pinecone Document Index (`text-embedding-3-small`)** en el namespace `fae-chile`.
  2. **PostgreSQL 17 + `pgvector` (`vectores_rag_fae`)** con índice `HNSW` (`vector_cosine_ops`).
* **Síntesis generativa con Groq (`openai/gpt-oss-120b`)** con citas verificables (autor, título, página/artículo y URL).

### Distribución Taxonómica Final (`925 chunks`)
* **`CAT-01` (Marco Normativo y Técnico):** 391 fragmentos (Leyes N° 21.302, 21.430, 21.760, N° 19.620, Directrices ONU, Orientaciones Técnicas FAE-PRO).
* **`CAT-02` (Autocuidado, Trauma y Bienestar del Cuidador):** 187 fragmentos (Estrés parental, burnout, trauma secundario, duelo y redes de apoyo).
* **`CAT-03` (Transiciones, Permanencia y Adopción):** 116 fragmentos (Desvinculación respetuosa, tránsito a familia adoptiva, revinculación).
* **`CAT-04` (Crianza Práctica Cotidiana y Preparación Previa):** 161 fragmentos (Regulación del llanto, manejo respetuoso de pataletas, apego seguro, pautas preacogimiento USS).
* **`CAT-05` (Experiencia y Perspectiva de NNA):** 70 fragmentos (Participación, voz del niño/a y adolescente, historia de vida).

---

## 2. Estructura de la Carpeta Compartible

```text
Entrega_RAG_FAE/
├── README_RAG_POSTGRESQL.md                  # Guía principal de arquitectura y uso
├── INSTRUCCIONES_USO_RAG.md                  # Paso a paso rápido para pgAdmin 4 y consola
├── INFORME_TECNICO_RECONSTRUCCION_RAG_FAE.md # Informe técnico detallado (Fases 1 a 7)
├── .env.example                              # Plantilla de variables de entorno (sin claves privadas)
├── requirements.txt                          # Dependencias de Python
├── sql/
│   ├── setup_db.sql                          # DDL: extensión vector, tabla vectores_rag_fae e índice HNSW
│   ├── insert_vectores_rag_fae.sql           # Dump SQL con los 925 registros y vectores reales (1536d)
│   └── verificar_estado.sql                  # Auditoría SQL (conteos, normas L2, duplicados, Top-3)
├── scripts/
│   ├── fase1_inventario.py                   # Fase 1: Inventario SHA-256 y deduplicación de matrices
│   ├── fase2_3_scraping_y_extraccion.py      # Fases 2 y 3: Scraping académico/legal y extracción
│   ├── fase4_incorporar_aprobadas.py         # Fase 4: Ingesta de 7 guías oficiales (UNICEF / ChCC)
│   ├── fase5_chunking_y_dedup.py             # Fase 5: Chunking 400-600 tokens y deduplicación en 3 niveles
│   ├── pipeline_rag.py                       # Fases 6 y 7: Upsert Pinecone, 15 queries de prueba y carga PostgreSQL
│   └── query_rag.py                          # Consultor interactivo RAG (Pinecone + Groq)
├── datos_y_reportes/
│   ├── manifiesto_fuentes_FAE.csv            # Inventario maestro auditado de fuentes
│   ├── log_adquisicion.csv                   # Bitácora auditable de 243 peticiones HTTP/API
│   ├── corpus_chunks_fae.json                # Los 925 chunks enriquecidos con metadata_json
│   ├── reporte_fase5_chunking.json           # Métricas de tokenización y deduplicación
│   └── reporte_fase6_validacion_embeddings.json # Resultados de las 15 consultas de validación (coseno medio 0.6706)
└── textos_extraidos/                         # Textos limpios (.txt) y metadatos (.json) por cada fuente
```

---

## 3. Cómo Levantar la Base de Datos en PostgreSQL (`pgAdmin 4` / `psql`)

### Paso 1: Crear la tabla y el índice HNSW
1. Abre **pgAdmin 4** y conéctate a tu base de datos (`Acogida` o `postgres`).
2. Abre **Query Tool**, carga `sql/setup_db.sql` y ejecútalo (**F5**).

### Paso 2: Insertar los 925 fragmentos vectorizados
1. En **Query Tool**, abre `sql/insert_vectores_rag_fae.sql` y ejecútalo (**F5**), o por terminal:
   ```powershell
   psql -h localhost -p 5432 -U postgres -d Acogida -f sql/insert_vectores_rag_fae.sql
   ```

### Paso 3: Verificar el estado
1. Ejecuta `sql/verificar_estado.sql` para comprobar:
   * Extensión `vector` activa.
   * **925 registros** distribuidos en las 5 categorías (`CAT-01` a `CAT-05`).
   * **0 duplicados** por hash `MD5(page_content)`.
   * Norma L2 promedio `= 1.000000`.

---

## 4. Cómo Ejecutar Consultas RAG con Python (Pinecone + Groq)

1. Instala las dependencias:
   ```powershell
   pip install -r requirements.txt
   ```
2. Copia `.env.example` a `.env` y completa tus claves (`PINECONE_API_KEY` y `GROQ_API_KEY`).
3. Ejecuta consultas en lenguaje natural con `scripts/query_rag.py`:
   ```powershell
   # Consulta práctica de crianza cotidiana
   python scripts/query_rag.py "¿Qué hago en caso de que esté llorando?"

   # Consulta sobre vinculación y acogimiento
   python scripts/query_rag.py "No puedo entablar una buena relación con el niño"

   # Consulta filtrada por Marco Legal (CAT-01)
   python scripts/query_rag.py "¿Cuáles son los requisitos legales para ser familia de acogida en Chile?" --categoria CAT-01
   ```
