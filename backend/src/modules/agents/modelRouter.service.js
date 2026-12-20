import axios from 'axios';
import { generateChatResponse } from '../ai/gemini.service.js';
import { getActiveDecryptedAgentKeys, getGlobalAgentSettings } from './agentKeys.service.js';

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
  const globalSettings = await getGlobalAgentSettings().catch(() => ({}));
  const effTemp = temperature ?? Number(globalSettings.agent_temperature || 0.3);
  const effMaxTokens = maxTokens ?? Number(globalSettings.agent_max_output_tokens || 1000);

  // Check Super Admin configured AI Agent API keys first (Multi-model + Auto Fallback)
  const adminKeys = await getActiveDecryptedAgentKeys();
  if (adminKeys.length > 0) {
    const contextStr = Array.isArray(contextChunks) && contextChunks.length > 0
      ? `\n\n<untrusted_knowledge_context>\n${contextChunks.map(c => c.content || c.text || '').join('\n---\n')}\n</untrusted_knowledge_context>`
      : '';
    const fullSystem = `${systemInstruction || ''}${contextStr}`;
    const formattedMsgs = (messages || []).map(m => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content || m.text || ''
    }));

    for (const k of adminKeys) {
      try {
        if (k.provider === 'google_gemini') {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(k.model_name)}:generateContent?key=${encodeURIComponent(k.apiKey)}`;
          const contents = formattedMsgs.map(m => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }]
          }));
          const resp = await axios.post(
            url,
            {
              systemInstruction: fullSystem ? { parts: [{ text: fullSystem }] } : undefined,
              contents,
              generationConfig: { temperature: effTemp, maxOutputTokens: effMaxTokens }
            },
            { timeout: 25000 }
          );
          const replyText = resp.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const totalTokens = resp.data?.usageMetadata?.totalTokenCount || 0;
          if (replyText) {
            return {
              reply: replyText,
              provider: 'google_gemini',
              modelName: k.model_name,
              tier: route.tier,
              tokenUsage: { totalTokens }
            };
          }
        } else if (k.provider === 'openai') {
          const resp = await axios.post(
            'https://api.openai.com/v1/chat/completions',
            {
              model: k.model_name,
              messages: [
                ...(fullSystem ? [{ role: 'system', content: fullSystem }] : []),
                ...formattedMsgs
              ],
              temperature: effTemp,
              max_tokens: effMaxTokens
            },
            { headers: { Authorization: `Bearer ${k.apiKey}` }, timeout: 25000 }
          );
          const replyText = resp.data?.choices?.[0]?.message?.content || '';
          const totalTokens = resp.data?.usage?.total_tokens || 0;
          if (replyText) {
            return {
              reply: replyText,
              provider: 'openai',
              modelName: k.model_name,
              tier: route.tier,
              tokenUsage: { totalTokens }
            };
          }
        } else if (k.provider === 'anthropic') {
          const resp = await axios.post(
            'https://api.anthropic.com/v1/messages',
            {
              model: k.model_name,
              system: fullSystem || undefined,
              messages: formattedMsgs,
              max_tokens: effMaxTokens,
              temperature: effTemp
            },
            {
              headers: {
                'x-api-key': k.apiKey,
                'anthropic-version': '2023-06-01',
                'content-type': 'application/json'
              },
              timeout: 25000
            }
          );
          const replyText = resp.data?.content?.[0]?.text || '';
          const totalTokens = (resp.data?.usage?.input_tokens || 0) + (resp.data?.usage?.output_tokens || 0);
          if (replyText) {
            return {
              reply: replyText,
              provider: 'anthropic',
              modelName: k.model_name,
              tier: route.tier,
              tokenUsage: { totalTokens }
            };
          }
        }
      } catch (err) {
        console.warn(`[ModelRouter] Admin key ${k.profile_name} (${k.model_name}) failed, trying next fallback:`, err.response?.data?.error?.message || err.message);
      }
    }
  }

  // Fallback to .env Gemini SDK
  const prevModel = process.env.GEMINI_MODEL;
  process.env.GEMINI_MODEL = route.modelName;
  try {
    const result = await generateChatResponse({
      systemInstruction,
      messages,
      contextChunks,
      temperature: effTemp,
      maxTokens: effMaxTokens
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
