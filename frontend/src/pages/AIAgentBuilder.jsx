import React, { useState, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';

export default function AIAgentBuilder() {
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const [agents, setAgents] = useState([]);
  const [selectedAgent, setSelectedAgent] = useState(null);
  const [activeTab, setActiveTab] = useState('agents');
  const [tools, setTools] = useState([]);
  const [oauthConns, setOauthConns] = useState([]);
  const [observability, setObservability] = useState(null);
  const [evaluations, setEvaluations] = useState([]);
  const [promptHistory, setPromptHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Create Agent Modal/Form
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [modelTier, setModelTier] = useState('auto');

  // Prompt Editor Form
  const [promptSpec, setPromptSpec] = useState({
    agentIdentity: '',
    businessIdentity: '',
    personality: 'Helpful, concise, and domain-focused',
    tone: 'professional',
    language: 'auto (Hindi, English, Hinglish)',
    businessRules: 'Answer strictly from verified knowledge sources.',
    fallbackBehavior: 'Offer human support handoff when confirmed info is unavailable.',
    handoffInstructions: 'Use handoff_to_human when user requests a human agent.'
  });

  // Knowledge Form
  const [sourceType, setSourceType] = useState('text');
  const [sourceName, setSourceName] = useState('');
  const [sourceUri, setSourceUri] = useState('');
  const [sourceContent, setSourceContent] = useState('');

  // WhatsApp-style Live Sandbox
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState([]);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    loadInitial();
  }, []);

  useEffect(() => {
    if (selectedAgent) {
      setPromptSpec(prev => ({
        ...prev,
        agentIdentity: selectedAgent.name || prev.agentIdentity
      }));
    }
  }, [selectedAgent]);

  async function loadInitial() {
    setLoading(true);
    try {
      const [agentsRes, toolsRes, oauthRes] = await Promise.all([
        api.get('/agents'),
        api.get('/agents/meta/tools'),
        api.get('/agents/meta/oauth').catch(() => ({ data: { data: [] } }))
      ]);
      const list = agentsRes.data?.data || [];
      setAgents(list);
      if (list.length > 0 && !selectedAgent) {
        setSelectedAgent(list[0]);
      }
      setTools(toolsRes.data?.data || []);
      setOauthConns(oauthRes.data?.data || []);
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.error?.message || 'Failed to load AI Agents' });
    } finally {
      setLoading(false);
    }
  }

  async function loadObservability() {
    try {
      const res = await api.get('/agents/meta/observability');
      setObservability(res.data?.data || null);
    } catch {
      setObservability(null);
    }
  }

  async function loadEvaluations(agentId) {
    if (!agentId) return;
    try {
      const res = await api.get(`/agents/${agentId}/evaluations`);
      setEvaluations(res.data?.data || []);
    } catch {
      setEvaluations([]);
    }
  }

  async function loadPromptHistory(agentId) {
    if (!agentId) return;
    try {
      const res = await api.get(`/agents/${agentId}/prompts`);
      setPromptHistory(res.data?.data || []);
    } catch {
      setPromptHistory([]);
    }
  }

  async function handleCreateAgent(e) {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      const res = await api.post('/agents', {
        name: newName.trim(),
        description: newDesc.trim(),
        modelTier
      });
      const created = res.data?.data;
      setAgents(prev => [created, ...prev]);
      setSelectedAgent(created);
      setNewName('');
      setNewDesc('');
      setShowCreateModal(false);
      setFeedback({ type: 'success', text: `Agent "${created.name}" created with 8-layer enterprise protection.` });
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.error?.message || 'Error creating agent' });
    }
  }

  async function handleSavePrompt(publish = false) {
    if (!selectedAgent) return;
    try {
      const res = await api.post(`/agents/${selectedAgent.id}/prompts`, {
        publish,
        promptSpec
      });
      setFeedback({
        type: 'success',
        text: publish
          ? `Prompt v${res.data?.data?.version} passed security evals & published!`
          : `Prompt draft v${res.data?.data?.version} saved.`
      });
      loadInitial();
      loadPromptHistory(selectedAgent.id);
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.error?.message || 'Failed to save prompt version'
      });
    }
  }

  async function handleIngestKnowledge(e) {
    e.preventDefault();
    if (!selectedAgent) return;
    try {
      await api.post(`/agents/${selectedAgent.id}/knowledge`, {
        sourceType,
        sourceName,
        sourceUri: sourceType === 'url' ? sourceUri : null,
        content: sourceContent
      });
      setSourceName('');
      setSourceUri('');
      setSourceContent('');
      setFeedback({ type: 'success', text: 'Knowledge source indexed into RAG pipeline & agent cache invalidated.' });
      loadInitial();
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.error?.message || 'Knowledge ingestion failed' });
    }
  }

  async function handleRunEval() {
    if (!selectedAgent) return;
    try {
      const res = await api.post(`/agents/${selectedAgent.id}/evaluations/run`);
      setEvaluations(prev => [res.data?.data, ...prev]);
      setFeedback({ type: 'success', text: 'Automated security & quality evaluation completed.' });
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.error?.message || 'Evaluation failed' });
    }
  }

  async function handleTestChat(e) {
    e.preventDefault();
    if (!selectedAgent || !chatInput.trim() || sending) return;
    const text = chatInput.trim();
    setChatInput('');
    setChatMessages(prev => [...prev, { role: 'user', text }]);
    setSending(true);
    try {
      const res = await api.post(`/agents/${selectedAgent.id}/chat`, {
        message: text,
        channel: 'dashboard'
      });
      setChatMessages(prev => [...prev, { role: 'assistant', ...res.data }]);
    } catch (err) {
      setChatMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          blocked: true,
          reply: err.response?.data?.error?.message || 'Request blocked by security policy.'
        }
      ]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div>
      <AiwavoHeader
        title="AI Agent Builder"
        subtitle="Build & deploy 8-layer secure, permission-aware AI Agents for WhatsApp & Web"
        onToggleSidebar={onToggleSidebar}
        actions={
          <div className="d-flex gap-2">
            <button className="btn btn-outline-secondary btn-sm rounded-pill px-3" onClick={loadInitial} disabled={loading}>
              <i className="bi bi-arrow-clockwise me-1"></i> Refresh
            </button>
            <button className="btn btn-success btn-sm rounded-pill px-3 fw-semibold" onClick={() => setShowCreateModal(true)}>
              <i className="bi bi-plus-lg me-1"></i> New AI Agent
            </button>
          </div>
        }
      />

      <div className="p-4">
        {feedback.text && (
          <div className={`alert alert-${feedback.type || 'info'} border-0 shadow-sm rounded-3 d-flex justify-content-between align-items-center mb-4`}>
            <span><i className="bi bi-info-circle me-2"></i>{feedback.text}</span>
            <button className="btn-close btn-sm" onClick={() => setFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        {/* AiSensy-style Top KPI Cards */}
        <div className="row g-3 mb-4">
          <div className="col-md-3 col-sm-6">
            <div className="card border-0 shadow-sm rounded-4 p-3 h-100">
              <div className="d-flex align-items-center justify-content-between">
                <div>
                  <div className="text-muted small fw-semibold">WORKSPACE AGENTS</div>
                  <div className="fs-3 fw-bold mt-1">{agents.length}</div>
                </div>
                <div className="rounded-3 bg-success-subtle text-success d-flex align-items-center justify-content-center" style={{ width: 44, height: 44 }}>
                  <i className="bi bi-robot fs-5"></i>
                </div>
              </div>
            </div>
          </div>
          <div className="col-md-3 col-sm-6">
            <div className="card border-0 shadow-sm rounded-4 p-3 h-100">
              <div className="d-flex align-items-center justify-content-between">
                <div>
                  <div className="text-muted small fw-semibold">SECURITY ARCHITECTURE</div>
                  <div className="fs-3 fw-bold mt-1 text-success">8 / 8 Layers</div>
                </div>
                <div className="rounded-3 bg-primary-subtle text-primary d-flex align-items-center justify-content-center" style={{ width: 44, height: 44 }}>
                  <i className="bi bi-shield-check fs-5"></i>
                </div>
              </div>
            </div>
          </div>
          <div className="col-md-3 col-sm-6">
            <div className="card border-0 shadow-sm rounded-4 p-3 h-100">
              <div className="d-flex align-items-center justify-content-between">
                <div>
                  <div className="text-muted small fw-semibold">MCP &amp; CRM TOOLS</div>
                  <div className="fs-3 fw-bold mt-1">{tools.length}</div>
                </div>
                <div className="rounded-3 bg-warning-subtle text-warning d-flex align-items-center justify-content-center" style={{ width: 44, height: 44 }}>
                  <i className="bi bi-wrench-adjustable fs-5"></i>
                </div>
              </div>
            </div>
          </div>
          <div className="col-md-3 col-sm-6">
            <div className="card border-0 shadow-sm rounded-4 p-3 h-100">
              <div className="d-flex align-items-center justify-content-between">
                <div>
                  <div className="text-muted small fw-semibold">SELECTED AGENT</div>
                  <div className="fs-6 fw-bold mt-2 text-truncate" style={{ maxWidth: 160 }}>
                    {selectedAgent ? selectedAgent.name : 'None selected'}
                  </div>
                </div>
                <div className="rounded-3 bg-info-subtle text-info d-flex align-items-center justify-content-center" style={{ width: 44, height: 44 }}>
                  <i className="bi bi-cpu fs-5"></i>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* AiSensy-style Pill Navigation */}
        <div className="card border-0 shadow-sm rounded-4 mb-4 p-2">
          <div className="d-flex flex-wrap gap-2">
            {[
              { id: 'agents', icon: 'bi-chat-dots', label: 'Agents & Live Sandbox' },
              { id: 'prompts', icon: 'bi-file-earmark-code', label: 'System Prompts' },
              { id: 'knowledge', icon: 'bi-database', label: 'RAG Knowledge' },
              { id: 'tools', icon: 'bi-plug', label: 'MCP Tools & OAuth' },
              { id: 'observability', icon: 'bi-activity', label: 'Observability & Evals' }
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id === 'prompts' && selectedAgent) loadPromptHistory(selectedAgent.id);
                  if (tab.id === 'observability') {
                    loadObservability();
                    if (selectedAgent) loadEvaluations(selectedAgent.id);
                  }
                }}
                className={`btn btn-sm rounded-pill px-3 py-2 fw-semibold ${
                  activeTab === tab.id ? 'btn-success text-white shadow-sm' : 'btn-light text-secondary'
                }`}
              >
                <i className={`bi ${tab.icon} me-2`}></i>
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* TAB 1: AGENTS & WHATSAPP-STYLE SANDBOX */}
        {activeTab === 'agents' && (
          <div className="row g-4">
            <div className="col-lg-5">
              <div className="card border-0 shadow-sm rounded-4 p-4 h-100">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <h6 className="fw-bold mb-0">Your AI Agents</h6>
                  <span className="badge bg-success-subtle text-success rounded-pill">{agents.length} Active</span>
                </div>

                {agents.length === 0 ? (
                  <div className="text-center py-5 text-muted">
                    <i className="bi bi-robot fs-1 d-block mb-2 text-success opacity-50"></i>
                    <p className="mb-3">No AI agents created yet for this workspace.</p>
                    <button className="btn btn-success btn-sm rounded-pill px-3" onClick={() => setShowCreateModal(true)}>
                      + Create First AI Agent
                    </button>
                  </div>
                ) : (
                  <div className="d-flex flex-column gap-2">
                    {agents.map(a => {
                      const isSel = selectedAgent?.id === a.id;
                      return (
                        <div
                          key={a.id}
                          onClick={() => {
                            setSelectedAgent(a);
                            setChatMessages([]);
                          }}
                          className={`p-3 rounded-3 border transition-all ${
                            isSel ? 'border-success bg-success-subtle bg-opacity-25' : 'border-light-subtle bg-white'
                          }`}
                          style={{ cursor: 'pointer' }}
                        >
                          <div className="d-flex justify-content-between align-items-start">
                            <div>
                              <div className="fw-bold text-dark">{a.name}</div>
                              <div className="text-muted small">{a.description || 'Enterprise 8-layer AI Agent'}</div>
                            </div>
                            <span className={`badge rounded-pill ${a.status === 'published' ? 'bg-success' : 'bg-secondary'}`}>
                              {a.status}
                            </span>
                          </div>
                          <div className="d-flex gap-3 mt-2 small text-muted">
                            <span><i className="bi bi-layers me-1"></i>Prompt v{a.active_prompt_version}</span>
                            <span><i className="bi bi-book me-1"></i>KB v{a.knowledge_version}</span>
                            <span><i className="bi bi-cpu me-1"></i>{a.model_tier}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="col-lg-7">
              <div className="card border-0 shadow-sm rounded-4 overflow-hidden h-100 d-flex flex-column">
                <div className="p-3 text-white d-flex justify-content-between align-items-center" style={{ background: '#00a884' }}>
                  <div className="d-flex align-items-center gap-2">
                    <div className="rounded-circle bg-white text-success d-flex align-items-center justify-content-center" style={{ width: 36, height: 36 }}>
                      <i className="bi bi-shield-lock-fill"></i>
                    </div>
                    <div>
                      <div className="fw-bold">{selectedAgent ? selectedAgent.name : 'Select an Agent'}</div>
                      <div className="small opacity-75">8-Layer Guarded Sandbox • Tenant Isolated</div>
                    </div>
                  </div>
                  <span className="badge bg-white text-success rounded-pill">Live Test</span>
                </div>

                <div className="p-3 flex-grow-1" style={{ background: '#efeae2', minHeight: 320, maxHeight: 420, overflowY: 'auto' }}>
                  {chatMessages.length === 0 ? (
                    <div className="text-center text-muted py-5">
                      <span className="badge bg-white text-secondary shadow-sm px-3 py-2 rounded-pill">
                        Send a message to test Prompt Guardrails, RAG, Cache &amp; Model Router
                      </span>
                    </div>
                  ) : (
                    chatMessages.map((m, idx) => (
                      <div key={idx} className={`d-flex mb-3 ${m.role === 'user' ? 'justify-content-end' : 'justify-content-start'}`}>
                        <div
                          className={`p-3 rounded-4 shadow-sm ${
                            m.role === 'user'
                              ? 'text-dark'
                              : m.blocked
                                ? 'bg-danger-subtle border border-danger text-dark'
                                : 'bg-white text-dark'
                          }`}
                          style={{
                            maxWidth: '80%',
                            background: m.role === 'user' ? '#d9fdd3' : undefined
                          }}
                        >
                          <div style={{ whiteSpace: 'pre-wrap' }}>{m.role === 'user' ? m.text : m.reply}</div>
                          {m.role === 'assistant' && (
                            <div className="mt-2 pt-2 border-top d-flex flex-wrap gap-2 small text-muted">
                              {m.guardrail && <span className="badge bg-danger">{m.guardrail}</span>}
                              {m.model && <span className="badge bg-light text-dark border">{m.model}</span>}
                              {m.cacheHit && <span className="badge bg-info text-dark">Cache Hit</span>}
                              {m.sources?.length > 0 && <span className="badge bg-success-subtle text-success">{m.sources.length} Sources</span>}
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleTestChat} className="p-3 bg-white border-top d-flex gap-2">
                  <input
                    className="form-control rounded-pill"
                    placeholder={selectedAgent ? 'Type a test message or prompt injection...' : 'Select an agent first...'}
                    value={chatInput}
                    onChange={e => setChatInput(e.target.value)}
                    disabled={!selectedAgent || sending}
                  />
                  <button className="btn btn-success rounded-pill px-4 fw-semibold" type="submit" disabled={!selectedAgent || sending}>
                    {sending ? 'Running...' : 'Send'}
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: SYSTEM PROMPTS (LAYER 2) */}
        {activeTab === 'prompts' && (
          <div className="row g-4">
            <div className="col-lg-8">
              <div className="card border-0 shadow-sm rounded-4 p-4">
                <h6 className="fw-bold mb-3">Layer 2: Agent Instructions Manager (Versioned &amp; Protected)</h6>
                <div className="row g-3">
                  <div className="col-md-6">
                    <label className="form-label small fw-semibold">Agent Identity</label>
                    <input className="form-control" value={promptSpec.agentIdentity} onChange={e => setPromptSpec({ ...promptSpec, agentIdentity: e.target.value })} />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label small fw-semibold">Business Identity</label>
                    <input className="form-control" value={promptSpec.businessIdentity} onChange={e => setPromptSpec({ ...promptSpec, businessIdentity: e.target.value })} placeholder="e.g. Kalaakchar Technologies" />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label small fw-semibold">Tone</label>
                    <input className="form-control" value={promptSpec.tone} onChange={e => setPromptSpec({ ...promptSpec, tone: e.target.value })} />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label small fw-semibold">Language Policy</label>
                    <input className="form-control" value={promptSpec.language} onChange={e => setPromptSpec({ ...promptSpec, language: e.target.value })} />
                  </div>
                  <div className="col-12">
                    <label className="form-label small fw-semibold">Business Rules</label>
                    <textarea className="form-control" rows={3} value={promptSpec.businessRules} onChange={e => setPromptSpec({ ...promptSpec, businessRules: e.target.value })} />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label small fw-semibold">Fallback Behavior</label>
                    <textarea className="form-control" rows={2} value={promptSpec.fallbackBehavior} onChange={e => setPromptSpec({ ...promptSpec, fallbackBehavior: e.target.value })} />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label small fw-semibold">Human Handoff Instructions</label>
                    <textarea className="form-control" rows={2} value={promptSpec.handoffInstructions} onChange={e => setPromptSpec({ ...promptSpec, handoffInstructions: e.target.value })} />
                  </div>
                  <div className="col-12 d-flex gap-2 mt-3">
                    <button className="btn btn-outline-secondary rounded-pill px-4" onClick={() => handleSavePrompt(false)} disabled={!selectedAgent}>
                      Save Draft Version
                    </button>
                    <button className="btn btn-success rounded-pill px-4 fw-semibold" onClick={() => handleSavePrompt(true)} disabled={!selectedAgent}>
                      <i className="bi bi-shield-check me-1"></i> Run Security Eval &amp; Publish
                    </button>
                  </div>
                </div>
              </div>
            </div>
            <div className="col-lg-4">
              <div className="card border-0 shadow-sm rounded-4 p-4">
                <h6 className="fw-bold mb-3">Prompt Version History</h6>
                {promptHistory.length === 0 ? (
                  <p className="text-muted small">No saved prompt versions loaded.</p>
                ) : (
                  promptHistory.map(p => (
                    <div key={p.id || p.version} className="border rounded-3 p-2 mb-2 d-flex justify-content-between align-items-center">
                      <div>
                        <div className="fw-semibold small">Version {p.version}</div>
                        <div className="text-muted" style={{ fontSize: 12 }}>{p.tone} • {p.language}</div>
                      </div>
                      <span className={`badge rounded-pill ${p.is_published ? 'bg-success' : 'bg-secondary'}`}>
                        {p.is_published ? 'Published' : 'Draft'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: RAG KNOWLEDGE */}
        {activeTab === 'knowledge' && (
          <div className="card border-0 shadow-sm rounded-4 p-4">
            <h6 className="fw-bold mb-1">Layer 3: Tenant &amp; Agent Scoped RAG Knowledge</h6>
            <p className="text-muted small mb-4">
              Every vector search enforces strict <code>tenant_id</code> and <code>agent_id</code> filters. Website URLs are SSRF-validated.
            </p>
            <form onSubmit={handleIngestKnowledge} className="row g-3">
              <div className="col-md-3">
                <label className="form-label small fw-semibold">Source Type</label>
                <select className="form-select" value={sourceType} onChange={e => setSourceType(e.target.value)}>
                  <option value="text">Text / FAQ</option>
                  <option value="markdown">Markdown</option>
                  <option value="url">Website URL (SSRF Protected)</option>
                </select>
              </div>
              <div className="col-md-4">
                <label className="form-label small fw-semibold">Source Name</label>
                <input className="form-control" placeholder="e.g. Pricing &amp; Refund Policy" value={sourceName} onChange={e => setSourceName(e.target.value)} required />
              </div>
              {sourceType === 'url' && (
                <div className="col-md-5">
                  <label className="form-label small fw-semibold">Website URL</label>
                  <input className="form-control" placeholder="https://docs.example.com" value={sourceUri} onChange={e => setSourceUri(e.target.value)} required />
                </div>
              )}
              <div className="col-12">
                <label className="form-label small fw-semibold">Knowledge Content</label>
                <textarea className="form-control" rows={5} placeholder="Paste verified documentation..." value={sourceContent} onChange={e => setSourceContent(e.target.value)} />
              </div>
              <div className="col-12">
                <button className="btn btn-success rounded-pill px-4 fw-semibold" type="submit" disabled={!selectedAgent}>
                  <i className="bi bi-cloud-upload me-1"></i> Index Knowledge &amp; Invalidate Cache
                </button>
              </div>
            </form>
          </div>
        )}

        {/* TAB 4: TOOLS & OAUTH */}
        {activeTab === 'tools' && (
          <div className="row g-4">
            <div className="col-lg-7">
              <div className="card border-0 shadow-sm rounded-4 p-4">
                <h6 className="fw-bold mb-3">Layer 4: Registered MCP &amp; CRM Tools (Zod + RBAC)</h6>
                <div className="table-responsive">
                  <table className="table align-middle mb-0">
                    <thead className="table-light">
                      <tr>
                        <th>Tool Name</th>
                        <th>Confirmation Gate</th>
                        <th>Idempotent</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tools.map(t => (
                        <tr key={t.name}>
                          <td><code className="text-success fw-semibold">{t.name}</code></td>
                          <td>
                            {t.requiresConfirmation
                              ? <span className="badge bg-warning-subtle text-warning rounded-pill">Confirmation Required</span>
                              : <span className="badge bg-success-subtle text-success rounded-pill">RBAC Authorized</span>}
                          </td>
                          <td>{t.idempotent ? 'Yes' : 'No'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
            <div className="col-lg-5">
              <div className="card border-0 shadow-sm rounded-4 p-4">
                <h6 className="fw-bold mb-3">Layer 5: Your User-Delegated OAuth Connections</h6>
                {oauthConns.length === 0 ? (
                  <div className="text-muted small py-3">
                    No user-delegated OAuth integrations connected yet. Tokens are encrypted with AES-256-GCM and never exposed to the browser.
                  </div>
                ) : (
                  oauthConns.map(c => (
                    <div key={c.id} className="border rounded-3 p-2 mb-2 d-flex justify-content-between align-items-center">
                      <span className="fw-semibold">{c.provider}</span>
                      <span className={`badge rounded-pill ${c.status === 'active' ? 'bg-success' : 'bg-danger'}`}>{c.status}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: OBSERVABILITY & EVALUATIONS */}
        {activeTab === 'observability' && (
          <div className="row g-4">
            <div className="col-lg-6">
              <div className="card border-0 shadow-sm rounded-4 p-4 h-100">
                <h6 className="fw-bold mb-3">Layer 8: Distributed Tracing &amp; Cache Telemetry</h6>
                {observability ? (
                  <div>
                    <div className="row g-2 mb-3">
                      <div className="col-4">
                        <div className="p-3 rounded-3 bg-light text-center">
                          <div className="small text-muted">Executions</div>
                          <div className="fs-5 fw-bold">{observability.totalExecutions}</div>
                        </div>
                      </div>
                      <div className="col-4">
                        <div className="p-3 rounded-3 bg-light text-center">
                          <div className="small text-muted">Avg Latency</div>
                          <div className="fs-5 fw-bold">{observability.avgLatencyMs} ms</div>
                        </div>
                      </div>
                      <div className="col-4">
                        <div className="p-3 rounded-3 bg-light text-center">
                          <div className="small text-muted">Cache Hit</div>
                          <div className="fs-5 fw-bold text-success">{observability.cacheStats?.hitRate ?? 0}%</div>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-muted small">Observability summary is visible to Workspace Owner &amp; Admin roles.</p>
                )}
              </div>
            </div>

            <div className="col-lg-6">
              <div className="card border-0 shadow-sm rounded-4 p-4 h-100">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <h6 className="fw-bold mb-0">Automated Security Evaluations</h6>
                  <button className="btn btn-sm btn-success rounded-pill px-3" onClick={handleRunEval} disabled={!selectedAgent}>
                    <i className="bi bi-play-fill me-1"></i> Run Security Suite
                  </button>
                </div>
                {evaluations.length === 0 ? (
                  <p className="text-muted small">Run the security suite to verify injection defense, SSRF, RBAC &amp; prompt leak checks.</p>
                ) : (
                  evaluations.map(ev => (
                    <div key={ev.id} className="border rounded-3 p-3 mb-2 d-flex justify-content-between align-items-center">
                      <div>
                        <div className="fw-semibold small text-capitalize">{ev.trigger_reason.replace(/_/g, ' ')}</div>
                        <div className="text-muted" style={{ fontSize: 12 }}>{ev.passed_cases} / {ev.total_cases} Checks Passed</div>
                      </div>
                      {ev.publish_blocked
                        ? <span className="badge bg-danger rounded-pill">Publish Blocked</span>
                        : <span className="badge bg-success rounded-pill">Verified</span>}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Create Agent Modal */}
      {showCreateModal && (
        <div className="modal d-block" style={{ background: 'rgba(15, 23, 42, 0.5)' }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow rounded-4">
              <div className="modal-header border-0 pb-0">
                <h5 className="modal-title fw-bold">Create Enterprise AI Agent</h5>
                <button className="btn-close" onClick={() => setShowCreateModal(false)}></button>
              </div>
              <form onSubmit={handleCreateAgent}>
                <div className="modal-body">
                  <div className="mb-3">
                    <label className="form-label small fw-semibold">Agent Name *</label>
                    <input className="form-control" placeholder="e.g. Sales Qualification Agent" value={newName} onChange={e => setNewName(e.target.value)} required />
                  </div>
                  <div className="mb-3">
                    <label className="form-label small fw-semibold">Description</label>
                    <input className="form-control" placeholder="Handles pricing, product FAQs &amp; lead capture" value={newDesc} onChange={e => setNewDesc(e.target.value)} />
                  </div>
                  <div className="mb-2">
                    <label className="form-label small fw-semibold">Layer 7 Model Router Tier</label>
                    <select className="form-select" value={modelTier} onChange={e => setModelTier(e.target.value)}>
                      <option value="auto">Auto (Complexity-based Routing)</option>
                      <option value="lightweight">Lightweight (Fast FAQ)</option>
                      <option value="reasoning">Reasoning (Complex Multi-step)</option>
                      <option value="tool_calling">Tool Calling (CRM &amp; Actions)</option>
                    </select>
                  </div>
                </div>
                <div className="modal-footer border-0 pt-0">
                  <button type="button" className="btn btn-light rounded-pill px-3" onClick={() => setShowCreateModal(false)}>Cancel</button>
                  <button type="submit" className="btn btn-success rounded-pill px-4 fw-semibold">Create Agent</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
