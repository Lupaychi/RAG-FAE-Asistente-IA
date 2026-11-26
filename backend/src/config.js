import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..', '..');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

export const config = {
  port: Number(process.env.PORT || 8000),
  pineconeApiKey: (process.env.PINECONE_API_KEY || '').trim(),
  pineconeIndexName: (process.env.PINECONE_INDEX_NAME || 'text-embedding-3-small').trim(),
  pineconeNamespace: (process.env.PINECONE_NAMESPACE || 'fae-chile').trim(),
  groqApiKey: (process.env.GROQ_API_KEY || '').trim(),
  groqModel: (process.env.GROQ_MODEL || 'openai/gpt-oss-120b').trim(),
  groqBaseUrl: 'https://api.groq.com/openai/v1',
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
};
