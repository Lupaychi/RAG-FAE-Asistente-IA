-- Active: 1793639719616@@127.0.0.1@5432@Acogida
-- ====================================================================
-- Configuración de Base de Datos PostgreSQL con pgvector
-- Asistente RAG - Familias de Acogida (FAE Chile / SPE)
-- ====================================================================

-- 1. Habilitar la extensión para soporte de operaciones vectoriales
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Crear la tabla para almacenar los chunks enriquecidos y sus metadatos
CREATE TABLE IF NOT EXISTS vectores_rag_fae (
    id SERIAL PRIMARY KEY,
    chunk_id VARCHAR(50) NOT NULL,
    categoria_id VARCHAR(10) NOT NULL,
    seccion VARCHAR(255),
    fuente VARCHAR(255),
    page_content TEXT NOT NULL,
    metadata_json JSONB,
    embedding VECTOR (1536) -- 1536 dimensiones para text-embedding-3-small de OpenAI
);

-- 3. Crear índice HNSW para acelerar la búsqueda de similitud coseno
CREATE INDEX IF NOT EXISTS idx_vectores_rag_fae_hnsw ON vectores_rag_fae USING hnsw (embedding vector_cosine_ops);

-- 4. Índices complementarios para acelerar filtrado taxonómico relacional y JSONB
CREATE INDEX IF NOT EXISTS idx_vectores_rag_fae_categoria ON vectores_rag_fae (categoria_id);

CREATE INDEX IF NOT EXISTS idx_vectores_rag_fae_chunk_id ON vectores_rag_fae (chunk_id);

CREATE INDEX IF NOT EXISTS idx_vectores_rag_fae_metadata_gin ON vectores_rag_fae USING gin (metadata_json);
