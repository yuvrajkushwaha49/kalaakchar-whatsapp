import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { requireTenant, requireRole, requireSuperAdmin } from '../../middleware/tenant.js';
import { validate } from '../../middleware/validate.js';
import { attachRequestContext, enforceAiPayloadLimit, aiRateLimiter } from '../../middleware/aiGateway.js';
import * as promptManager from './promptManager.service.js';
import * as ragService from './rag.service.js';
import * as toolsService from './tools.service.js';
import * as oauthService from './oauth.service.js';
import * as observabilityService from './observability.service.js';
import * as evaluationsService from './evaluations.service.js';
import * as agentKeysService from './agentKeys.service.js';
import * as aiCreditsService from '../ai/aiCredits.service.js';
import { runAgentChat } from './agentOrchestrator.service.js';

const router = Router();

// =========================================================================
// PUBLIC WEBSITE WIDGET ENDPOINTS (Anonymous Visitor, No Employee OAuth)
// =========================================================================
const setWidgetCors = (res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Request-ID');
};

router.options('/widget/:slug/chat', (req, res) => {
  setWidgetCors(res);
  res.status(204).end();
});

router.get('/widget/:slug/config', async (req, res, next) => {
  setWidgetCors(res);
  try {
    const agent = await promptManager.getPublishedAgentBySlugOrId(req.params.slug);
    if (!agent) return res.status(404).json({ success: false, message: 'Published AI agent not found.' });
    const prompt = await promptManager.getActivePrompt(agent.id, agent.tenant_id);
    res.json({
      success: true,
      data: {
        name: prompt?.agent_identity || agent.name,
        slug: agent.slug,
        greeting: `Namaste! Main ${prompt?.agent_identity || agent.name} hoon. Batayein, main aapki kaise help kar sakti hoon?`
      }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/widget/:slug/chat', attachRequestContext, enforceAiPayloadLimit(32768), aiRateLimiter({ maxTenantRequests: 300, maxUserRequests: 30 }), async (req, res, next) => {
  setWidgetCors(res);
  try {
    const message = String(req.body?.message || '').trim();
    if (!message || message.length > 2000) {
      return res.status(400).json({ success: false, error: { message: 'Message must be between 1 and 2000 characters.' } });
    }
    const agent = await promptManager.getPublishedAgentBySlugOrId(req.params.slug);
    if (!agent) {
      return res.status(404).json({ success: false, error: { message: 'Published AI agent not found.' } });
    }
    const result = await runAgentChat({
      requestId: req.requestId,
      tenantId: agent.tenant_id,
      agentId: agent.id,
      user: null,
      channel: 'web_widget',
      message,
      confirmed: false
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/widget/:slug/embed.js', async (req, res) => {
  setWidgetCors(res);
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  const slug = encodeURIComponent(req.params.slug);
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.get('host');
  const apiBase = `${proto}://${host}/api/agents/widget/${slug}`;

  const script = `(function(){
  if (window.__maitriWidgetLoaded) return;
  window.__maitriWidgetLoaded = true;
  var API_BASE = ${JSON.stringify(apiBase)};
  var agentName = "AI Assistant";
  var greeting = "Namaste! How can I help you today?";
  var isOpen = false;

  var style = document.createElement("style");
  style.textContent = "#maitri-w-btn{position:fixed;right:22px;bottom:22px;z-index:999999;width:58px;height:58px;border-radius:50%;border:none;cursor:pointer;color:#fff;background:linear-gradient(135deg,#0048FF 0%,#0088FF 55%,#00D4FF 100%);box-shadow:0 8px 24px rgba(0,102,255,.35);display:flex;align-items:center;justify-content:center;font-size:24px;transition:transform .15s}#maitri-w-btn:hover{transform:scale(1.06)}#maitri-w-box{position:fixed;right:22px;bottom:92px;z-index:999999;width:360px;max-width:calc(100vw - 28px);height:480px;max-height:calc(100vh - 120px);background:#fff;border-radius:18px;box-shadow:0 18px 48px rgba(15,23,42,.22);border:1px solid #E2E8F0;display:none;flex-direction:column;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}#maitri-w-hdr{padding:14px 16px;background:linear-gradient(135deg,#0048FF 0%,#0088FF 55%,#00D4FF 100%);color:#fff;display:flex;align-items:center;justify-content:space-between}#maitri-w-msgs{flex:1;padding:14px;overflow-y:auto;background:#F8FAFC;display:flex;flex-direction:column;gap:10px}.maitri-m{max-width:82%;padding:10px 13px;border-radius:14px;font-size:13.5px;line-height:1.45;white-space:pre-wrap;word-wrap:break-word}.maitri-u{align-self:flex-end;background:#0066FF;color:#fff;border-bottom-right-radius:4px}.maitri-a{align-self:flex-start;background:#fff;color:#0F172A;border:1px solid #E2E8F0;border-bottom-left-radius:4px}#maitri-w-frm{display:flex;gap:8px;padding:10px 12px;border-top:1px solid #E2E8F0;background:#fff}#maitri-w-inp{flex:1;border:1px solid #CBD5E1;border-radius:999px;padding:8px 14px;font-size:13.5px;outline:none}#maitri-w-inp:focus{border-color:#0066FF}#maitri-w-snd{border:none;border-radius:999px;padding:8px 16px;background:#0066FF;color:#fff;font-weight:600;font-size:13px;cursor:pointer}";
  document.head.appendChild(style);

  var btn = document.createElement("button");
  btn.id = "maitri-w-btn";
  btn.innerHTML = "&#128172;";
  btn.title = "Chat with AI";

  var box = document.createElement("div");
  box.id = "maitri-w-box";
  box.innerHTML = '<div id="maitri-w-hdr"><div><div id="maitri-w-title" style="font-weight:700;font-size:15px">AI Assistant</div><div style="font-size:11.5px;opacity:.88">Online • Instant Reply</div></div><button id="maitri-w-cls" style="background:none;border:none;color:#fff;font-size:20px;cursor:pointer">&times;</button></div><div id="maitri-w-msgs"></div><form id="maitri-w-frm"><input id="maitri-w-inp" placeholder="Type your message..." autocomplete="off"/><button id="maitri-w-snd" type="submit">Send</button></form>';

  document.body.appendChild(btn);
  document.body.appendChild(box);

  var msgsEl = document.getElementById("maitri-w-msgs");
  var inpEl = document.getElementById("maitri-w-inp");
  var frmEl = document.getElementById("maitri-w-frm");
  var titleEl = document.getElementById("maitri-w-title");

  function addMsg(role, text){
    var d = document.createElement("div");
    d.className = "maitri-m " + (role === "user" ? "maitri-u" : "maitri-a");
    d.textContent = text;
    msgsEl.appendChild(d);
    msgsEl.scrollTop = msgsEl.scrollHeight;
  }

  fetch(API_BASE + "/config").then(function(r){ return r.json(); }).then(function(j){
    if (j && j.data) {
      agentName = j.data.name || agentName;
      greeting = j.data.greeting || greeting;
      titleEl.textContent = agentName;
    }
    addMsg("assistant", greeting);
  }).catch(function(){ addMsg("assistant", greeting); });

  btn.onclick = function(){ isOpen = !isOpen; box.style.display = isOpen ? "flex" : "none"; if (isOpen) inpEl.focus(); };
  document.getElementById("maitri-w-cls").onclick = function(){ isOpen = false; box.style.display = "none"; };

  frmEl.onsubmit = function(e){
    e.preventDefault();
    var text = (inpEl.value || "").trim();
    if (!text) return;
    inpEl.value = "";
    addMsg("user", text);
    fetch(API_BASE + "/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text })
    }).then(function(r){ return r.json(); }).then(function(j){
      addMsg("assistant", (j && (j.reply || (j.error && j.error.message))) || "Sorry, please try again.");
    }).catch(function(){
      addMsg("assistant", "Connection issue. Please try again.");
    });
  };
})();`;
  res.send(script);
});

// =========================================================================
// SUPER ADMIN: AI AGENTS API KEYS, MODELS & GLOBAL OVERVIEW
// =========================================================================
router.get('/admin/overview', authenticate, requireSuperAdmin, async (req, res, next) => {
  try {
    const overview = await agentKeysService.getAdminAgentsOverview();
    res.json({ success: true, data: overview });
  } catch (err) {
    next(err);
  }
});

router.get('/admin/keys', authenticate, requireSuperAdmin, async (req, res, next) => {
  try {
    const keys = await agentKeysService.listProviderKeys();
    res.json({ success: true, data: keys });
  } catch (err) {
    next(err);
  }
});

router.post('/admin/keys/test', authenticate, requireSuperAdmin, async (req, res) => {
  try {
    const result = await agentKeysService.testProviderKey(req.body || {});
    res.json({ success: true, data: result });
  } catch (err) {
    res.json({
      success: false,
      data: { valid: false, message: err.message || 'Key verification failed' },
      message: err.message || 'Key verification failed'
    });
  }
});

router.post('/admin/keys', authenticate, requireSuperAdmin, async (req, res, next) => {
  try {
    const created = await agentKeysService.addProviderKey(req.user.id, req.body || {});
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

router.post('/admin/keys/reorder', authenticate, requireSuperAdmin, async (req, res, next) => {
  try {
    const list = await agentKeysService.reorderProviderKeys(req.body?.orderedIds || []);
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

router.patch('/admin/keys/:keyId', authenticate, requireSuperAdmin, async (req, res, next) => {
  try {
    const updated = await agentKeysService.updateProviderKeyStatus(req.params.keyId, req.body || {});
    if (!updated) return res.status(404).json({ success: false, message: 'Key not found' });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/admin/keys/:keyId', authenticate, requireSuperAdmin, async (req, res, next) => {
  try {
    const ok = await agentKeysService.deleteProviderKey(req.params.keyId);
    if (!ok) return res.status(404).json({ success: false, message: 'Key not found' });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

router.post('/admin/keys/:keyId/test', authenticate, requireSuperAdmin, async (req, res, next) => {
  try {
    const result = await agentKeysService.testExistingProviderKey(req.params.keyId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.get('/admin/settings', authenticate, requireSuperAdmin, async (req, res, next) => {
  try {
    const settings = await agentKeysService.getGlobalAgentSettings();
    res.json({ success: true, data: settings });
  } catch (err) {
    next(err);
  }
});

router.post('/admin/settings', authenticate, requireSuperAdmin, async (req, res, next) => {
  try {
    const settings = await agentKeysService.saveGlobalAgentSettings(req.body || {});
    res.json({ success: true, data: settings });
  } catch (err) {
    next(err);
  }
});

// Layer 1: API Gateway applied to all protected /api/agents routes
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
    await aiCreditsService.consumeAiCredits({
      businessId: req.businessId,
      userId: req.user?.id,
      featureKey: 'ai_knowledge_index',
      note: `Indexed knowledge: ${req.body.sourceName}`
    });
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
    await aiCreditsService.consumeAiCredits({
      businessId: req.businessId,
      userId: req.user?.id,
      featureKey: 'ai_evaluation',
      note: `Security evaluation on Agent #${req.params.id}`
    });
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
