import { executeQuery, isUsingFallback, getMemoryStore, saveMemoryStore } from '../../database/db.js';
import { getCacheStats } from './cache.service.js';
import logger from '../../utils/logger.js';

/**
 * LAYER 8A: OBSERVABILITY & DISTRIBUTED TRACE CORRELATION
 * Records every AI execution with full 8-layer telemetry (no raw secrets/tokens)
 */

function ensureMemoryTraces() {
  const store = getMemoryStore();
  if (!store.ai_execution_traces) store.ai_execution_traces = [];
  return store;
}

export async function recordExecutionTrace(trace) {
  const entry = {
    request_id: trace.requestId,
    tenant_id: Number(trace.tenantId),
    agent_id: trace.agentId ? Number(trace.agentId) : null,
    user_id: trace.userId ? Number(trace.userId) : null,
    conversation_id: trace.conversationId ? Number(trace.conversationId) : null,
    channel: trace.channel || 'dashboard',
    agent_version: trace.agentVersion || 1,
    prompt_version: trace.promptVersion || 1,
    knowledge_version: trace.knowledgeVersion || 1,
    retrieved_source_ids: trace.retrievedSourceIds || [],
    model_name: trace.modelName || null,
    provider: trace.provider || 'google_gemini',
    input_tokens: Number(trace.inputTokens || 0),
    output_tokens: Number(trace.outputTokens || 0),
    latency_ms: Number(trace.latencyMs || 0),
    tool_calls: trace.toolCalls || [],
    guardrail_decisions: trace.guardrailDecisions || {},
    cache_hit: trace.cacheHit ? 1 : 0,
    cache_type: trace.cacheType || null,
    status: trace.status || 'success',
    error_code: trace.errorCode || null
  };

  if (isUsingFallback()) {
    const store = ensureMemoryTraces();
    store.ai_execution_traces.push({ id: store.ai_execution_traces.length + 1, ...entry, created_at: new Date().toISOString() });
    saveMemoryStore();
    return;
  }

  await executeQuery(
    `INSERT INTO ai_execution_traces
     (request_id, tenant_id, agent_id, user_id, conversation_id, channel, agent_version, prompt_version, knowledge_version, retrieved_source_ids, model_name, provider, input_tokens, output_tokens, latency_ms, tool_calls, guardrail_decisions, cache_hit, cache_type, status, error_code)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      entry.request_id,
      entry.tenant_id,
      entry.agent_id,
      entry.user_id,
      entry.conversation_id,
      entry.channel,
      entry.agent_version,
      entry.prompt_version,
      entry.knowledge_version,
      JSON.stringify(entry.retrieved_source_ids),
      entry.model_name,
      entry.provider,
      entry.input_tokens,
      entry.output_tokens,
      entry.latency_ms,
      JSON.stringify(entry.tool_calls),
      JSON.stringify(entry.guardrail_decisions),
      entry.cache_hit,
      entry.cache_type,
      entry.status,
      entry.error_code
    ]
  ).catch(err => logger.warn('[Observability] Failed to record trace', { error: err.message }));
}

export async function getObservabilitySummary(tenantId, isSuperAdmin = false) {
  if (isUsingFallback()) {
    const store = ensureMemoryTraces();
    const traces = isSuperAdmin
      ? store.ai_execution_traces
      : store.ai_execution_traces.filter(t => Number(t.tenant_id) === Number(tenantId));
    const total = traces.length;
    const avgLatency = total > 0 ? Math.round(traces.reduce((s, t) => s + Number(t.latency_ms || 0), 0) / total) : 0;
    return {
      totalExecutions: total,
      avgLatencyMs: avgLatency,
      cacheStats: getCacheStats(),
      recentTraces: traces.slice(-20).reverse()
    };
  }

  const where = isSuperAdmin ? '1=1' : 'tenant_id = ?';
  const params = isSuperAdmin ? [] : [Number(tenantId)];

  const [stats] = await executeQuery(
    `SELECT COUNT(*) AS totalExecutions,
            COALESCE(AVG(latency_ms), 0) AS avgLatencyMs,
            COALESCE(SUM(input_tokens), 0) AS totalInputTokens,
            COALESCE(SUM(output_tokens), 0) AS totalOutputTokens,
            SUM(CASE WHEN cache_hit = 1 THEN 1 ELSE 0 END) AS cacheHits,
            SUM(CASE WHEN status != 'success' THEN 1 ELSE 0 END) AS errorCount
     FROM ai_execution_traces WHERE ${where}`,
    params
  );

  const recentTraces = await executeQuery(
    `SELECT id, request_id, tenant_id, agent_id, channel, model_name, input_tokens, output_tokens, latency_ms, cache_hit, status, error_code, created_at
     FROM ai_execution_traces WHERE ${where}
     ORDER BY id DESC LIMIT 25`,
    params
  );

  return {
    totalExecutions: Number(stats?.totalExecutions || 0),
    avgLatencyMs: Math.round(Number(stats?.avgLatencyMs || 0)),
    totalInputTokens: Number(stats?.totalInputTokens || 0),
    totalOutputTokens: Number(stats?.totalOutputTokens || 0),
    errorCount: Number(stats?.errorCount || 0),
    cacheStats: getCacheStats(),
    recentTraces
  };
}

export default {
  recordExecutionTrace,
  getObservabilitySummary
};
