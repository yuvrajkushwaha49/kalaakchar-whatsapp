import { getAgentById, getActivePrompt } from './promptManager.service.js';
import { retrieveAgentKnowledge } from './rag.service.js';
import { evaluateInputSecurity, wrapUntrustedContext, evaluateOutputSecurity } from './guardrails.service.js';
import { getCachedResponse, setCachedResponse } from './cache.service.js';
import { selectModelRoute, invokeRoutedModel } from './modelRouter.service.js';
import { executeTool } from './tools.service.js';
import { recordExecutionTrace } from './observability.service.js';
import { consumeAiCredits } from '../ai/aiCredits.service.js';

/**
 * UNIFIED 8-LAYER AI AGENT ORCHESTRATOR
 * Connects Layers 1-8 cleanly with tenant isolation, guardrails, RAG, tools, cache, router, and tracing.
 */
export async function runAgentChat({
  requestId,
  tenantId,
  agentId,
  user = null,
  channel = 'dashboard',
  conversationId = null,
  message,
  toolCall = null,
  confirmed = false
}) {
  const start = Date.now();

  // 1. Load Agent & Verify Tenant Ownership
  const agent = await getAgentById(agentId, tenantId);
  if (!agent) {
    const err = new Error('AI Agent not found in this tenant workspace.');
    err.statusCode = 404;
    throw err;
  }

  const promptRecord = await getActivePrompt(agentId, tenantId);
  const systemPrompt = promptRecord?.system_prompt_compiled || '';
  const promptVersion = promptRecord?.version || 1;
  const knowledgeVersion = agent.knowledge_version || 1;
  const policy = typeof agent.guardrail_policy === 'string' ? JSON.parse(agent.guardrail_policy || '{}') : (agent.guardrail_policy || {});
  const allowedTools = typeof agent.allowed_tools === 'string' ? JSON.parse(agent.allowed_tools || '[]') : (agent.allowed_tools || []);

  // Deduct AI Credits for AI Agent Chat
  await consumeAiCredits({
    businessId: tenantId,
    userId: user?.id || null,
    featureKey: 'ai_agent_chat',
    note: `AI Agent #${agentId} (${channel})`
  });

  // 2. Layer 6: Input Security Guardrail
  const inputCheck = evaluateInputSecurity(message, policy);
  if (!inputCheck.allowed) {
    await recordExecutionTrace({
      requestId,
      tenantId,
      agentId,
      userId: user?.id,
      conversationId,
      channel,
      promptVersion,
      knowledgeVersion,
      guardrailDecisions: { input: inputCheck.decision },
      latencyMs: Date.now() - start,
      status: 'blocked',
      errorCode: inputCheck.decision
    });
    return {
      success: true,
      requestId,
      blocked: true,
      guardrail: inputCheck.decision,
      reply: inputCheck.safeResponse || inputCheck.reason,
      sources: []
    };
  }

  // 3. Layer 4 & 5: Optional Authorized Tool Execution
  const executedTools = [];
  if (toolCall && toolCall.name) {
    const toolRes = await executeTool({
      requestId,
      tenantId,
      agentId,
      user,
      conversationId,
      channel,
      toolName: toolCall.name,
      rawArgs: toolCall.args || {},
      idempotencyKey: toolCall.idempotencyKey || null,
      agentAllowedTools: allowedTools,
      confirmed
    });
    executedTools.push({ name: toolCall.name, status: toolRes.success ? 'success' : 'pending_confirmation' });
    if (toolRes.confirmationRequired) {
      return {
        success: true,
        requestId,
        confirmationRequired: true,
        toolName: toolCall.name,
        reply: toolRes.message,
        sources: []
      };
    }
  }

  // 4. Layer 7: Permission-Aware Cache Lookup (skip cache if tool was executed)
  const cacheParams = {
    tenantId,
    agentId,
    userId: user?.id || 'anon',
    role: channel === 'dashboard' ? (user?.role || 'agent') : channel,
    knowledgeVersion,
    promptVersion,
    query: message,
    isPrivateScope: channel === 'dashboard'
  };

  if (executedTools.length === 0) {
    const cached = await getCachedResponse(cacheParams);
    if (cached) {
      await recordExecutionTrace({
        requestId,
        tenantId,
        agentId,
        userId: user?.id,
        conversationId,
        channel,
        promptVersion,
        knowledgeVersion,
        retrievedSourceIds: cached.sources?.map(s => s.source_id) || [],
        cacheHit: true,
        cacheType: 'exact_normalized',
        guardrailDecisions: { input: 'ALLOW', output: 'CACHED' },
        latencyMs: Date.now() - start,
        status: 'success'
      });
      return { ...cached, requestId, cacheHit: true };
    }
  }

  // 5. Layer 3: Tenant & Agent Scoped RAG Retrieval
  const { chunks, confidence } = await retrieveAgentKnowledge({
    tenantId,
    agentId,
    query: message,
    topK: 4
  });

  // 6. Layer 6: Context Isolation
  const untrustedContext = wrapUntrustedContext(chunks);

  // 7. Layer 7: Model Router
  const route = selectModelRoute({
    query: message,
    requestedTier: agent.model_tier || 'auto',
    requiresTools: executedTools.length > 0
  });

  const llmResult = await invokeRoutedModel({
    route,
    systemInstruction: systemPrompt + (untrustedContext ? `\n${untrustedContext}` : ''),
    messages: [{ role: 'user', content: message }],
    contextChunks: chunks
  });

  // 8. Layer 6: Output Security Guardrail
  const outputCheck = evaluateOutputSecurity(llmResult.text, {
    systemPrompt,
    policy,
    retrievedChunks: chunks
  });

  const finalReply = outputCheck.allowed ? outputCheck.sanitizedText : outputCheck.sanitizedText;
  const sources = chunks.map(c => ({
    source_id: c.source_id,
    source_name: c.source_name,
    score: c.score
  }));

  const responsePayload = {
    success: true,
    requestId,
    reply: finalReply,
    sources,
    confidence,
    model: llmResult.modelName,
    toolResults: executedTools,
    cacheHit: false
  };

  if (executedTools.length === 0 && outputCheck.allowed) {
    await setCachedResponse(cacheParams, responsePayload);
  }

  // 9. Layer 8: Observability Trace
  await recordExecutionTrace({
    requestId,
    tenantId,
    agentId,
    userId: user?.id,
    conversationId,
    channel,
    promptVersion,
    knowledgeVersion,
    retrievedSourceIds: sources.map(s => s.source_id),
    modelName: llmResult.modelName,
    provider: llmResult.provider,
    inputTokens: llmResult.inputTokens,
    outputTokens: llmResult.outputTokens,
    latencyMs: Date.now() - start,
    toolCalls: executedTools,
    guardrailDecisions: { input: inputCheck.decision, output: outputCheck.decision },
    cacheHit: false,
    status: 'success'
  });

  return responsePayload;
}

export default {
  runAgentChat
};
