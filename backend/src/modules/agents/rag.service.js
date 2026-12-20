import crypto from 'crypto';
import axios from 'axios';
import { GoogleGenAI } from '@google/genai';
import { executeQuery, isUsingFallback, getMemoryStore, saveMemoryStore } from '../../database/db.js';
import { validateSafeExternalUrl } from './guardrails.service.js';
import { invalidateAgentCache } from './cache.service.js';
import logger from '../../utils/logger.js';

/**
 * LAYER 3: PRODUCTION RAG KNOWLEDGE ARCHITECTURE
 * - Gemini Embedding Adapter + deterministic fallback for offline tests
 * - Qdrant Vector DB adapter (mandatory tenant_id & agent_id filters)
 * - Semantic chunking, hybrid scoring, reranking, source attribution & confidence
 * - Knowledge versioning, delete sync, cache invalidation, SSRF-safe URL ingestion
 */

function ensureMemoryRag() {
  const store = getMemoryStore();
  if (!store.ai_knowledge_sources) store.ai_knowledge_sources = [];
  if (!store.ai_knowledge_vectors_meta) store.ai_knowledge_vectors_meta = [];
  return store;
}

/**
 * Semantic chunking by paragraphs/headings with overlap
 */
export function semanticChunkText(text, maxChars = 900, overlap = 120) {
  const clean = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];

  const paragraphs = clean.split(/\n{2,}/);
  const chunks = [];
  let current = '';

  for (const para of paragraphs) {
    if ((current + '\n\n' + para).length <= maxChars) {
      current = current ? `${current}\n\n${para}` : para;
    } else {
      if (current) chunks.push(current.trim());
      if (para.length > maxChars) {
        for (let i = 0; i < para.length; i += maxChars - overlap) {
          chunks.push(para.slice(i, i + maxChars).trim());
        }
        current = '';
      } else {
        current = para;
      }
    }
  }
  if (current) chunks.push(current.trim());
  return chunks;
}

/**
 * Deterministic 64-dim fallback embedding when Gemini API key is not configured
 */
function fallbackEmbed(text) {
  const dim = 64;
  const vec = new Array(dim).fill(0);
  const tokens = String(text || '').toLowerCase().split(/\W+/).filter(Boolean);
  for (const tok of tokens) {
    const hash = crypto.createHash('sha256').update(tok).digest();
    const idx = hash[0] % dim;
    vec[idx] += 1;
  }
  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
  return vec.map(v => v / norm);
}

export async function generateEmbedding(text) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey && !apiKey.includes('placeholder') && process.env.NODE_ENV !== 'test') {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const model = process.env.GEMINI_EMBEDDING_MODEL || 'text-embedding-004';
      const resp = await ai.models.embedContent({ model, contents: text });
      const values = resp?.embeddings?.[0]?.values || resp?.embedding?.values;
      if (Array.isArray(values) && values.length > 0) return values;
    } catch (err) {
      logger.warn('[RAG] Gemini embedding fallback used', { error: err.message });
    }
  }
  return fallbackEmbed(text);
}

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom ? dot / denom : 0;
}

/**
 * Qdrant REST Adapter (used when QDRANT_URL is configured)
 */
async function upsertToQdrant(collection, points) {
  const qdrantUrl = process.env.QDRANT_URL;
  if (!qdrantUrl || points.length === 0) return false;
  try {
    const headers = process.env.QDRANT_API_KEY ? { 'api-key': process.env.QDRANT_API_KEY } : {};
    await axios.put(
      `${qdrantUrl.replace(/\/$/, '')}/collections/${collection}`,
      { vectors: { size: points[0].vector.length, distance: 'Cosine' } },
      { headers, timeout: 5000 }
    ).catch(() => {});
    await axios.put(
      `${qdrantUrl.replace(/\/$/, '')}/collections/${collection}/points?wait=true`,
      { points },
      { headers, timeout: 8000 }
    );
    return true;
  } catch (err) {
    logger.warn('[RAG] Qdrant upsert failed, falling back to MySQL/local vectors', { error: err.message });
    return false;
  }
}

async function searchQdrant(collection, vector, tenantId, agentId, limit = 5) {
  const qdrantUrl = process.env.QDRANT_URL;
  if (!qdrantUrl) return null;
  try {
    const headers = process.env.QDRANT_API_KEY ? { 'api-key': process.env.QDRANT_API_KEY } : {};
    const resp = await axios.post(
      `${qdrantUrl.replace(/\/$/, '')}/collections/${collection}/points/search`,
      {
        vector,
        limit,
        with_payload: true,
        filter: {
          must: [
            { key: 'tenant_id', match: { value: Number(tenantId) } },
            { key: 'agent_id', match: { value: Number(agentId) } }
          ]
        }
      },
      { headers, timeout: 5000 }
    );
    return (resp.data?.result || []).map(r => ({
      id: r.id,
      score: r.score,
      chunk_text: r.payload?.chunk_text,
      source_id: r.payload?.source_id,
      source_name: r.payload?.source_name,
      tenant_id: r.payload?.tenant_id,
      agent_id: r.payload?.agent_id
    }));
  } catch (err) {
    logger.warn('[RAG] Qdrant search failed, using MySQL/local fallback', { error: err.message });
    return null;
  }
}

async function deleteSourceFromQdrant(collection, tenantId, agentId, sourceId) {
  const qdrantUrl = process.env.QDRANT_URL;
  if (!qdrantUrl) return;
  try {
    const headers = process.env.QDRANT_API_KEY ? { 'api-key': process.env.QDRANT_API_KEY } : {};
    await axios.post(
      `${qdrantUrl.replace(/\/$/, '')}/collections/${collection}/points/delete?wait=true`,
      {
        filter: {
          must: [
            { key: 'tenant_id', match: { value: Number(tenantId) } },
            { key: 'agent_id', match: { value: Number(agentId) } },
            { key: 'source_id', match: { value: Number(sourceId) } }
          ]
        }
      },
      { headers, timeout: 5000 }
    );
  } catch (err) {
    logger.warn('[RAG] Qdrant delete failed', { error: err.message });
  }
}

/**
 * Ingest knowledge source (text, markdown, file content, or SSRF-checked URL)
 */
export async function ingestKnowledgeSource({
  tenantId,
  agentId,
  userId,
  sourceType = 'text',
  sourceName,
  sourceUri = null,
  content = '',
  mimeType = 'text/plain'
}) {
  let rawText = String(content || '');

  if (sourceType === 'url') {
    const urlCheck = validateSafeExternalUrl(sourceUri);
    if (!urlCheck.safe) {
      const err = new Error(urlCheck.reason);
      err.statusCode = 400;
      err.code = 'SSRF_BLOCKED';
      throw err;
    }
    if (!rawText) {
      const resp = await axios.get(urlCheck.url, { timeout: 8000, maxContentLength: 2 * 1024 * 1024 });
      rawText = String(resp.data || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    }
  }

  const chunks = semanticChunkText(rawText);
  const contentHash = crypto.createHash('sha256').update(rawText).digest('hex');
  const collection = process.env.QDRANT_COLLECTION || 'workians_agent_knowledge';

  if (isUsingFallback()) {
    const store = ensureMemoryRag();
    const sourceId = (store.ai_knowledge_sources.reduce((m, s) => Math.max(m, s.id), 0) || 0) + 1;
    const source = {
      id: sourceId,
      tenant_id: Number(tenantId),
      agent_id: Number(agentId),
      source_type: sourceType,
      source_name: sourceName,
      source_uri: sourceUri,
      mime_type: mimeType,
      content_hash: contentHash,
      version: 1,
      status: 'indexed',
      chunk_count: chunks.length,
      qdrant_collection: collection,
      last_synced_at: new Date().toISOString(),
      created_by: userId
    };
    store.ai_knowledge_sources.push(source);

    for (let i = 0; i < chunks.length; i++) {
      const vec = await generateEmbedding(chunks[i]);
      store.ai_knowledge_vectors_meta.push({
        id: store.ai_knowledge_vectors_meta.length + 1,
        tenant_id: Number(tenantId),
        agent_id: Number(agentId),
        source_id: sourceId,
        source_name: sourceName,
        chunk_index: i,
        chunk_text: chunks[i],
        embedding: vec,
        qdrant_point_id: `${tenantId}_${agentId}_${sourceId}_${i}`,
        version: 1
      });
    }
    saveMemoryStore();
    await invalidateAgentCache(tenantId, agentId);
    return source;
  }

  const insertRes = await executeQuery(
    `INSERT INTO ai_knowledge_sources
     (tenant_id, agent_id, source_type, source_name, source_uri, mime_type, content_hash, version, status, chunk_count, qdrant_collection, last_synced_at, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'indexed', ?, ?, NOW(), ?)`,
    [Number(tenantId), Number(agentId), sourceType, sourceName, sourceUri, mimeType, contentHash, chunks.length, collection, userId]
  );
  const sourceId = insertRes.insertId;
  const qdrantPoints = [];

  for (let i = 0; i < chunks.length; i++) {
    const vec = await generateEmbedding(chunks[i]);
    const pointId = `${tenantId}_${agentId}_${sourceId}_${i}`;
    await executeQuery(
      `INSERT INTO ai_knowledge_vectors_meta (tenant_id, agent_id, source_id, chunk_index, chunk_text, embedding_json, metadata, qdrant_point_id, version)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        Number(tenantId),
        Number(agentId),
        sourceId,
        i,
        chunks[i],
        JSON.stringify(vec),
        JSON.stringify({ source_name: sourceName, source_type: sourceType }),
        pointId
      ]
    );
    qdrantPoints.push({
      id: `${sourceId}${String(i).padStart(4, '0')}`,
      vector: vec,
      payload: {
        tenant_id: Number(tenantId),
        agent_id: Number(agentId),
        source_id: sourceId,
        source_name: sourceName,
        chunk_index: i,
        chunk_text: chunks[i]
      }
    });
  }

  await upsertToQdrant(collection, qdrantPoints);
  await executeQuery(
    'UPDATE ai_agents SET knowledge_version = knowledge_version + 1 WHERE id = ? AND tenant_id = ?',
    [Number(agentId), Number(tenantId)]
  );
  await invalidateAgentCache(tenantId, agentId);

  return { id: sourceId, tenant_id: Number(tenantId), agent_id: Number(agentId), source_name: sourceName, chunk_count: chunks.length, status: 'indexed' };
}

/**
 * Retrieve relevant knowledge strictly scoped to tenant_id + agent_id
 */
export async function retrieveAgentKnowledge({ tenantId, agentId, query, topK = 4, minScore = 0.15 }) {
  const queryVec = await generateEmbedding(query);
  const collection = process.env.QDRANT_COLLECTION || 'workians_agent_knowledge';

  // 1. Try Qdrant first if configured
  const qdrantHits = await searchQdrant(collection, queryVec, tenantId, agentId, topK);
  if (qdrantHits && qdrantHits.length > 0) {
    const filtered = qdrantHits.filter(h => Number(h.tenant_id) === Number(tenantId) && Number(h.agent_id) === Number(agentId) && h.score >= minScore);
    const maxConfidence = filtered.length > 0 ? Math.max(...filtered.map(f => f.score)) : 0;
    return { chunks: filtered, confidence: maxConfidence };
  }

  // 2. Fallback to tenant+agent scoped vector + keyword hybrid scoring
  const queryTerms = String(query || '').toLowerCase().split(/\W+/).filter(t => t.length > 2);
  let candidates = [];

  if (isUsingFallback()) {
    const store = ensureMemoryRag();
    const activeSourceIds = new Set(
      store.ai_knowledge_sources
        .filter(s => Number(s.tenant_id) === Number(tenantId) && Number(s.agent_id) === Number(agentId) && s.status !== 'deleted')
        .map(s => s.id)
    );
    candidates = store.ai_knowledge_vectors_meta
      .filter(c => Number(c.tenant_id) === Number(tenantId) && Number(c.agent_id) === Number(agentId) && activeSourceIds.has(c.source_id));
  } else {
    candidates = await executeQuery(
      `SELECT v.id, v.tenant_id, v.agent_id, v.source_id, v.chunk_text, v.embedding_json, s.source_name
       FROM ai_knowledge_vectors_meta v
       JOIN ai_knowledge_sources s ON s.id = v.source_id
       WHERE v.tenant_id = ? AND v.agent_id = ? AND s.status = 'indexed'
       LIMIT 200`,
      [Number(tenantId), Number(agentId)]
    );
  }

  const scored = candidates.map(c => {
    const vec = c.embedding || (c.embedding_json ? JSON.parse(c.embedding_json) : []);
    const vecScore = cosineSimilarity(queryVec, vec);
    const lowerText = String(c.chunk_text || '').toLowerCase();
    const kwMatches = queryTerms.filter(t => lowerText.includes(t)).length;
    const kwScore = queryTerms.length > 0 ? kwMatches / queryTerms.length : 0;
    const combinedScore = vecScore * 0.6 + kwScore * 0.4;
    return {
      id: c.id,
      source_id: c.source_id,
      source_name: c.source_name || 'Knowledge Source',
      tenant_id: Number(c.tenant_id),
      agent_id: Number(c.agent_id),
      chunk_text: c.chunk_text,
      score: Number(combinedScore.toFixed(4))
    };
  })
  .filter(item => item.score >= minScore)
  .sort((a, b) => b.score - a.score)
  .slice(0, topK);

  const confidence = scored.length > 0 ? scored[0].score : 0;
  return { chunks: scored, confidence };
}

export async function listKnowledgeSources({ tenantId, agentId }) {
  if (isUsingFallback()) {
    const store = ensureMemoryRag();
    return (store.ai_knowledge_sources || [])
      .filter(s => Number(s.tenant_id) === Number(tenantId) && Number(s.agent_id) === Number(agentId) && s.status !== 'deleted')
      .reverse();
  }
  return executeQuery(
    `SELECT id, tenant_id, agent_id, source_type, source_name, source_uri, status, chunk_count, created_at
     FROM ai_knowledge_sources
     WHERE tenant_id = ? AND agent_id = ? AND status <> 'deleted'
     ORDER BY created_at DESC`,
    [Number(tenantId), Number(agentId)]
  );
}

/**
 * Delete knowledge source and remove from vector search + invalidate cache
 */
export async function deleteKnowledgeSource({ tenantId, agentId, sourceId }) {
  const collection = process.env.QDRANT_COLLECTION || 'workians_agent_knowledge';

  if (isUsingFallback()) {
    const store = ensureMemoryRag();
    const src = store.ai_knowledge_sources.find(
      s => Number(s.id) === Number(sourceId) && Number(s.tenant_id) === Number(tenantId) && Number(s.agent_id) === Number(agentId)
    );
    if (!src) return false;
    src.status = 'deleted';
    store.ai_knowledge_vectors_meta = store.ai_knowledge_vectors_meta.filter(
      v => !(Number(v.source_id) === Number(sourceId) && Number(v.tenant_id) === Number(tenantId))
    );
    saveMemoryStore();
    await invalidateAgentCache(tenantId, agentId);
    return true;
  }

  const res = await executeQuery(
    `UPDATE ai_knowledge_sources SET status = 'deleted' WHERE id = ? AND tenant_id = ? AND agent_id = ?`,
    [Number(sourceId), Number(tenantId), Number(agentId)]
  );
  if (res.affectedRows === 0) return false;

  await executeQuery(
    `DELETE FROM ai_knowledge_vectors_meta WHERE source_id = ? AND tenant_id = ? AND agent_id = ?`,
    [Number(sourceId), Number(tenantId), Number(agentId)]
  );
  await deleteSourceFromQdrant(collection, tenantId, agentId, sourceId);
  await executeQuery(
    'UPDATE ai_agents SET knowledge_version = knowledge_version + 1 WHERE id = ? AND tenant_id = ?',
    [Number(agentId), Number(tenantId)]
  );
  await invalidateAgentCache(tenantId, agentId);
  return true;
}

/**
 * Validate uploaded knowledge file against malicious extensions/content
 */
export function validateKnowledgeFileUpload(filename, mimeType, bufferOrText) {
  const allowedExts = ['.txt', '.md', '.csv', '.json', '.pdf'];
  const lowerName = String(filename || '').toLowerCase();
  const hasAllowedExt = allowedExts.some(ext => lowerName.endsWith(ext));
  if (!hasAllowedExt) {
    return { valid: false, reason: 'Unsupported or potentially dangerous file extension' };
  }
  const allowedMimes = ['text/plain', 'text/markdown', 'text/csv', 'application/json', 'application/pdf', 'application/octet-stream'];
  if (mimeType && !allowedMimes.includes(mimeType.toLowerCase())) {
    return { valid: false, reason: `Disallowed MIME type: ${mimeType}` };
  }
  const textSample = String(bufferOrText || '').slice(0, 4096);
  if (/<\s*script\b|eval\s*\(|child_process|require\s*\(/i.test(textSample)) {
    return { valid: false, reason: 'Malicious executable or script pattern detected in file' };
  }
  return { valid: true };
}

export default {
  semanticChunkText,
  generateEmbedding,
  ingestKnowledgeSource,
  retrieveAgentKnowledge,
  deleteKnowledgeSource,
  validateKnowledgeFileUpload
};
