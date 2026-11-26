-- ====================================================================
-- Script de Verificación Integral: Base Vectorial RAG FAE (PostgreSQL)
-- Ejecuta este script en pgAdmin 4 o psql para comprobar el estado
-- ====================================================================

-- 1. VERIFICAR EXTENSIÓN PGVECTOR
SELECT 
    '1. Extensión pgvector' AS verificacion,
    extname AS nombre, 
    extversion AS version,
    'ACTIVA' AS estado
FROM pg_extension 
WHERE extname = 'vector';

-- 2. VERIFICAR EXISTENCIA DE TABLA E ÍNDICES (HNSW Y B-TREE)
SELECT 
    '2. Índices de la tabla' AS verificacion,
    indexname AS indice, 
    indexdef AS definicion
FROM pg_indexes 
WHERE tablename = 'vectores_rag_fae';

-- 3. CONTEO TOTAL DE VECTORES Y FUENTES DISTINTAS CARGADAS
SELECT 
    COUNT(*) AS total_fragmentos,
    COUNT(DISTINCT metadata_json->>'id_fuente') AS fuentes_distintas,
    COUNT(DISTINCT metadata_json->>'hash_contenido') AS hashes_unicos,
    COUNT(*) - COUNT(DISTINCT metadata_json->>'hash_contenido') AS duplicados_exactos_hash
FROM vectores_rag_fae;

-- 4. DISTRIBUCIÓN POR CATEGORÍA TAXONÓMICA
SELECT 
    categoria_id,
    CASE 
        WHEN categoria_id = 'CAT-01' THEN 'Marco Normativo y Técnico'
        WHEN categoria_id = 'CAT-02' THEN 'Autocuidado y Bienestar del Cuidador'
        WHEN categoria_id = 'CAT-03' THEN 'Transiciones y Adopción'
        WHEN categoria_id = 'CAT-04' THEN 'Preparación Previa, Formación y Crianza Práctica'
        WHEN categoria_id = 'CAT-05' THEN 'Experiencia y Perspectiva de NNA'
        ELSE 'Otra'
    END AS nombre_categoria,
    COUNT(*) AS cantidad_chunks,
    COUNT(DISTINCT metadata_json->>'id_fuente') AS fuentes_en_categoria,
    ROUND(100.0 * COUNT(*) / NULLIF((SELECT COUNT(*) FROM vectores_rag_fae), 0), 2) AS porcentaje_corpus
FROM vectores_rag_fae
GROUP BY categoria_id
ORDER BY categoria_id;

-- 5. DISTRIBUCIÓN POR NIVEL DE CONTENIDO (texto_completo vs resumen_abstract vs solo_metadatos)
SELECT 
    COALESCE(metadata_json->>'nivel_contenido', 'no_especificado') AS nivel_contenido,
    COUNT(*) AS cantidad_chunks,
    COUNT(DISTINCT metadata_json->>'id_fuente') AS fuentes_distintas,
    ROUND(100.0 * COUNT(*) / NULLIF((SELECT COUNT(*) FROM vectores_rag_fae), 0), 2) AS porcentaje_chunks
FROM vectores_rag_fae
GROUP BY metadata_json->>'nivel_contenido'
ORDER BY cantidad_chunks DESC;

-- 6. DISTRIBUCIÓN POR TIPO DE DOCUMENTO E IDIOMA
SELECT 
    COALESCE(metadata_json->>'tipo_documento', 'no_especificado') AS tipo_documento,
    COALESCE(metadata_json->>'idioma', 'es') AS idioma,
    COUNT(*) AS cantidad_chunks,
    COUNT(DISTINCT metadata_json->>'id_fuente') AS fuentes_distintas
FROM vectores_rag_fae
GROUP BY metadata_json->>'tipo_documento', metadata_json->>'idioma'
ORDER BY cantidad_chunks DESC;

-- 7. VERIFICACIÓN DE AUSENCIA DE DUPLICADOS POR HASH_CONTENIDO
SELECT 
    metadata_json->>'hash_contenido' AS hash_contenido,
    COUNT(*) AS repeticiones
FROM vectores_rag_fae
WHERE metadata_json->>'hash_contenido' IS NOT NULL
GROUP BY metadata_json->>'hash_contenido'
HAVING COUNT(*) > 1;

-- 8. DISTRIBUCIÓN DEL TAMAÑO DE LOS FRAGMENTOS (CARACTERES Y TOKENS APROXIMADOS)
SELECT 
    categoria_id,
    COUNT(*) AS n_chunks,
    MIN(LENGTH(page_content)) AS min_chars,
    ROUND(AVG(LENGTH(page_content)), 0) AS avg_chars,
    PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY LENGTH(page_content)) AS mediana_chars,
    MAX(LENGTH(page_content)) AS max_chars,
    ROUND(AVG(COALESCE((metadata_json->>'tokens_cl100k')::numeric, LENGTH(page_content) / 4.0)), 0) AS avg_tokens
FROM vectores_rag_fae
GROUP BY categoria_id
ORDER BY categoria_id;

-- 9. MUESTRA DE REGISTROS CON METADATOS TRAZABLES (JSONB)
SELECT 
    chunk_id, 
    categoria_id, 
    fuente,
    metadata_json->>'id_fuente' AS id_fuente,
    metadata_json->>'nivel_contenido' AS nivel_contenido,
    metadata_json->>'tipo_documento' AS tipo_documento,
    metadata_json->>'pagina_o_articulo' AS pagina_o_articulo,
    metadata_json->>'url_fuente' AS url_fuente,
    LEFT(page_content, 140) || '...' AS contenido_preview
FROM vectores_rag_fae
ORDER BY id ASC
LIMIT 10;
