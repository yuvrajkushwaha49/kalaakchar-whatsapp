import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { requireTenant, requireRole } from '../../middleware/tenant.js';
import { validate } from '../../middleware/validate.js';
import { attachRequestContext, enforceAiPayloadLimit, aiRateLimiter } from '../../middleware/aiGateway.js';
import * as promptManager from './promptManager.service.js';
import * as ragService from './rag.service.js';
import * as toolsService from './tools.service.js';
import * as oauthService from './oauth.service.js';
import * as observabilityService from './observability.service.js';
import * as evaluationsService from './evaluations.service.js';
import { runAgentChat } from './agentOrchestrator.service.js';

const router = Router();

// Layer 1: API Gateway applied to all /api/agents routes
router.use(authenticate, requireTenant, attachRequestContext, enforceAiPayloadLimit(102400), aiRateLimiter());

const createAgentSchema = {
  body: z.object({
    name: z.string().min(2).max(150),
    description: z.string().max(1000).optional(),
    modelTier: z.enum(['auto', 'lightweight', 'reasoning', 'tool_calling']).optional(),
    allowedTools: z.array(z.string()).optional(),
    guardrailPolicy: z.record(z.any()).optional(),
    promptSpec: z.object({
      agentIdentity: z.string().optional(),
      businessIdentity: z.string().optional(),
      personality: z.string().optional(),
      tone: z.string().optional(),
      language: z.string().optional(),
      businessRules: z.string().optional(),
      allowedActions: z.array(z.string()).optional(),
      restrictedActions: z.array(z.string()).optional(),
      fallbackBehavior: z.string().optional(),
      handoffInstructions: z.string().optional()
    }).optional()
  })
};

const promptVersionSchema = {
  body: z.object({
    publish: z.boolean().optional(),
    promptSpec: z.object({
      agentIdentity: z.string().optional(),
      businessIdentity: z.string().optional(),
      personality: z.string().optional(),
      tone: z.string().optional(),
      language: z.string().optional(),
      businessRules: z.string().optional(),
      allowedActions: z.array(z.string()).optional(),
      restrictedActions: z.array(z.string()).optional(),
      fallbackBehavior: z.string().optional(),
      handoffInstructions: z.string().optional()
    })
  })
};

const knowledgeIngestSchema = {
  body: z.object({
    sourceType: z.enum(['file', 'url', 'text', 'markdown']).default('text'),
    sourceName: z.string().min(1).max(255),
    sourceUri: z.string().max(500).optional().nullable(),
    content: z.string().max(100000).optional(),
    mimeType: z.string().max(100).optional()
  })
};

const chatSchema = {
  body: z.object({
    message: z.string().min(1).max(4000),
    conversationId: z.number().int().positive().nullable().optional(),
    channel: z.enum(['dashboard', 'web_widget', 'whatsapp']).optional(),
    confirmed: z.boolean().optional(),
    toolCall: z.object({
      name: z.string().min(1),
      args: z.record(z.any()).optional(),
      idempotencyKey: z.string().optional()
    }).nullable().optional()
  })
};

// Agent CRUD
router.get('/', async (req, res, next) => {
  try {
    const agents = await promptManager.listAgents(req.businessId);
    res.json({ success: true, requestId: req.requestId, data: agents });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRole(['owner', 'admin', 'marketer']), validate(createAgentSchema), async (req, res, next) => {
  try {
    const agent = await promptManager.createAgent(req.businessId, req.user.id, req.body);
    res.status(201).json({ success: true, requestId: req.requestId, data: agent });
  } catch (err) {
    next(err);
  }
});

// Prompt Versioning & Evaluation Gate on Publish
router.get('/:id/prompts', async (req, res, next) => {
  try {
    const history = await promptManager.getPromptHistory(req.params.id, req.businessId);
    res.json({ success: true, requestId: req.requestId, data: history });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/prompts', requireRole(['owner', 'admin', 'marketer']), validate(promptVersionSchema), async (req, res, next) => {
  try {
    if (req.body.publish) {
      const evalRun = await evaluationsService.runAgentEvaluations({
        tenantId: req.businessId,
        agentId: Number(req.params.id),
        userId: req.user.id,
        triggerReason: 'prompt_publish'
      });
      if (evalRun.publish_blocked) {
        return res.status(400).json({
          success: false,
          requestId: req.requestId,
          error: { message: 'Production publish blocked: mandatory security evaluation failed.', code: 'EVAL_PUBLISH_BLOCKED' },
          evaluation: evalRun
        });
      }
    }
    const result = await promptManager.createPromptVersion(req.params.id, req.businessId, req.user.id, req.body.promptSpec, Boolean(req.body.publish));
    res.status(201).json({ success: true, requestId: req.requestId, data: result });
  } catch (err) {
    next(err);
  }
});

// RAG Knowledge Listing, Ingestion & Deletion
router.get('/:id/knowledge', async (req, res, next) => {
  try {
    const list = await ragService.listKnowledgeSources({
      tenantId: req.businessId,
      agentId: Number(req.params.id)
    });
    res.json({ success: true, requestId: req.requestId, data: list });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/knowledge', requireRole(['owner', 'admin', 'marketer']), validate(knowledgeIngestSchema), async (req, res, next) => {
  try {
    if (req.body.sourceType === 'file') {
      const check = ragService.validateKnowledgeFileUpload(req.body.sourceName, req.body.mimeType, req.body.content);
      if (!check.valid) {
        return res.status(400).json({ success: false, requestId: req.requestId, error: { message: check.reason, code: 'INVALID_UPLOAD' } });
      }
    }
    const src = await ragService.ingestKnowledgeSource({
      tenantId: req.businessId,
      agentId: Number(req.params.id),
      userId: req.user.id,
      ...req.body
    });
    res.status(201).json({ success: true, requestId: req.requestId, data: src });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id/knowledge/:sourceId', requireRole(['owner', 'admin', 'marketer']), async (req, res, next) => {
  try {
    const deleted = await ragService.deleteKnowledgeSource({
      tenantId: req.businessId,
      agentId: Number(req.params.id),
      sourceId: Number(req.params.sourceId)
    });
    if (!deleted) {
      return res.status(404).json({ success: false, requestId: req.requestId, error: { message: 'Knowledge source not found.' } });
    }
    res.json({ success: true, requestId: req.requestId, message: 'Knowledge source deleted from vector search and cache invalidated.' });
  } catch (err) {
    next(err);
  }
});

// Tools & OAuth
router.get('/meta/tools', (req, res) => {
  res.json({ success: true, requestId: req.requestId, data: toolsService.listRegisteredTools() });
});

router.get('/meta/oauth', async (req, res, next) => {
  try {
    const connections = await oauthService.listUserOAuthConnections({ tenantId: req.businessId, userId: req.user.id });
    res.json({ success: true, requestId: req.requestId, data: connections });
  } catch (err) {
    next(err);
  }
});

// Observability & Evaluations
router.get('/meta/observability', requireRole(['owner', 'admin']), async (req, res, next) => {
  try {
    const summary = await observabilityService.getObservabilitySummary(req.businessId, req.user.role === 'superadmin');
    res.json({ success: true, requestId: req.requestId, data: summary });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/evaluations/run', requireRole(['owner', 'admin', 'marketer']), async (req, res, next) => {
  try {
    const report = await evaluationsService.runAgentEvaluations({
      tenantId: req.businessId,
      agentId: Number(req.params.id),
      userId: req.user.id,
      triggerReason: 'manual'
    });
    res.json({ success: true, requestId: req.requestId, data: report });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/evaluations', async (req, res, next) => {
  try {
    const list = await evaluationsService.listEvaluations(req.businessId, Number(req.params.id));
    res.json({ success: true, requestId: req.requestId, data: list });
  } catch (err) {
    next(err);
  }
});

// 8-Layer Agent Chat Execution
router.post('/:id/chat', validate(chatSchema), async (req, res, next) => {
  try {
    const result = await runAgentChat({
      requestId: req.requestId,
      tenantId: req.businessId,
      agentId: Number(req.params.id),
      user: req.user,
      channel: req.body.channel || req.aiChannel || 'dashboard',
      conversationId: req.body.conversationId || null,
      message: req.body.message,
      toolCall: req.body.toolCall || null,
      confirmed: Boolean(req.body.confirmed)
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
