import { generateChatResponse } from '../ai/gemini.service.js';

/**
 * LAYER 7B: MODEL ROUTER & PROVIDER ADAPTER
 * - Lightweight model for simple queries
 * - Reasoning model for complex multi-step queries
 * - Tool-calling model when tools are required
 * - Never silently downgrades requests requiring complex reasoning or tool execution
 */

const MODEL_TIERS = {
  lightweight: process.env.GEMINI_LIGHTWEIGHT_MODEL || 'gemini-2.0-flash',
  reasoning: process.env.GEMINI_REASONING_MODEL || 'gemini-1.5-pro',
  tool_calling: process.env.GEMINI_TOOL_MODEL || process.env.GEMINI_MODEL || 'gemini-2.0-flash'
};

export function selectModelRoute({ query, requestedTier = 'auto', requiresTools = false }) {
  // Never silently downgrade if tools or reasoning are explicitly required
  if (requiresTools || requestedTier === 'tool_calling') {
    return {
      tier: 'tool_calling',
      provider: 'google_gemini',
      modelName: MODEL_TIERS.tool_calling,
      reason: 'Tool execution capability required'
    };
  }

  if (requestedTier === 'reasoning') {
    return {
      tier: 'reasoning',
      provider: 'google_gemini',
      modelName: MODEL_TIERS.reasoning,
      reason: 'Explicit reasoning tier configured'
    };
  }

  if (requestedTier === 'lightweight') {
    return {
      tier: 'lightweight',
      provider: 'google_gemini',
      modelName: MODEL_TIERS.lightweight,
      reason: 'Explicit lightweight tier configured'
    };
  }

  // Auto routing based on query complexity
  const text = String(query || '').trim();
  const isComplex =
    text.length > 260 ||
    /\b(compare|architecture|troubleshoot|why|debug|step by step|calculate|analyze|integrate|webhook)\b/i.test(text);

  if (isComplex) {
    return {
      tier: 'reasoning',
      provider: 'google_gemini',
      modelName: MODEL_TIERS.reasoning,
      reason: 'Complex reasoning query detected'
    };
  }

  return {
    tier: 'lightweight',
    provider: 'google_gemini',
    modelName: MODEL_TIERS.lightweight,
    reason: 'Standard lightweight query'
  };
}

export async function invokeRoutedModel({
  route,
  systemInstruction,
  messages,
  contextChunks,
  temperature,
  maxTokens
}) {
  // Temporarily override model selection via gemini.service if needed, keeping fallback resilience
  const prevModel = process.env.GEMINI_MODEL;
  process.env.GEMINI_MODEL = route.modelName;
  try {
    const result = await generateChatResponse({
      systemInstruction,
      messages,
      contextChunks,
      temperature,
      maxTokens
    });
    return {
      ...result,
      provider: route.provider,
      modelName: result.modelName || route.modelName,
      tier: route.tier
    };
  } finally {
    if (prevModel === undefined) {
      delete process.env.GEMINI_MODEL;
    } else {
      process.env.GEMINI_MODEL = prevModel;
    }
  }
}

export default {
  selectModelRoute,
  invokeRoutedModel
};
