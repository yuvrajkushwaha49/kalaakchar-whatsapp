import React, { useState, useEffect } from 'react';
import api from '../services/api';

export default function AIAgentBuilder() {
  const [agents, setAgents] = useState([]);
  const [selectedAgent, setSelectedAgent] = useState(null);
  const [activeTab, setActiveTab] = useState('agents');
  const [tools, setTools] = useState([]);
  const [observability, setObservability] = useState(null);
  const [evaluations, setEvaluations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  // New Agent Form
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [modelTier, setModelTier] = useState('auto');

  // Knowledge Form
  const [sourceType, setSourceType] = useState('text');
  const [sourceName, setSourceName] = useState('');
  const [sourceUri, setSourceUri] = useState('');
  const [sourceContent, setSourceContent] = useState('');

  // Sandbox Chat
  const [chatInput, setChatInput] = useState('');
  const [chatReply, setChatReply] = useState(null);

  useEffect(() => {
    loadInitial();
  }, []);

  async function loadInitial() {
    setLoading(true);
    try {
      const [agentsRes, toolsRes] = await Promise.all([
        api.get('/agents'),
        api.get('/agents/meta/tools')
      ]);
      const list = agentsRes.data?.data || [];
      setAgents(list);
      if (list.length > 0 && !selectedAgent) {
        setSelectedAgent(list[0]);
      }
      setTools(toolsRes.data?.data || []);
    } catch (err) {
      setStatusMsg(err.response?.data?.error?.message || 'Failed to load AI Agents');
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
      setStatusMsg('AI Agent created with 8-layer security defaults.');
    } catch (err) {
      setStatusMsg(err.response?.data?.error?.message || 'Error creating agent');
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
      setStatusMsg('Knowledge source indexed and agent cache invalidated.');
    } catch (err) {
      setStatusMsg(err.response?.data?.error?.message || 'Knowledge ingestion failed');
    }
  }

  async function handleRunEval() {
    if (!selectedAgent) return;
    try {
      const res = await api.post(`/agents/${selectedAgent.id}/evaluations/run`);
      setEvaluations(prev => [res.data?.data, ...prev]);
      setStatusMsg('Security & quality evaluation completed.');
    } catch (err) {
      setStatusMsg(err.response?.data?.error?.message || 'Evaluation failed');
    }
  }

  async function handleTestChat(e) {
    e.preventDefault();
    if (!selectedAgent || !chatInput.trim()) return;
    try {
      const res = await api.post(`/agents/${selectedAgent.id}/chat`, {
        message: chatInput.trim(),
        channel: 'dashboard'
      });
      setChatReply(res.data);
    } catch (err) {
      setChatReply({ blocked: true, reply: err.response?.data?.error?.message || 'Request blocked' });
    }
  }

  return (
    <div className="container-fluid py-4">
      <div className="d-flex justify-content-between align-items-center mb-4">
        <div>
          <h3 className="fw-bold mb-1">Enterprise AI Agent Builder (8-Layer Security)</h3>
          <p className="text-muted mb-0">
            API Gateway, Versioned Prompts, Tenant-Isolated RAG, MCP Tools, RBAC/OAuth, Guardrails, Cache/Router &amp; Evals
          </p>
        </div>
        <button className="btn btn-outline-secondary btn-sm" onClick={loadInitial} disabled={loading}>
          <i className="bi bi-arrow-clockwise me-1"></i> Refresh
        </button>
      </div>

      {statusMsg && (
        <div className="alert alert-info py-2 d-flex justify-content-between align-items-center">
          <span>{statusMsg}</span>
          <button className="btn-close btn-sm" onClick={() => setStatusMsg('')}></button>
        </div>
      )}

      <ul className="nav nav-tabs mb-4">
        <li className="nav-item">
          <button className={`nav-link ${activeTab === 'agents' ? 'active' : ''}`} onClick={() => setActiveTab('agents')}>
            1. Agents &amp; Sandbox
          </button>
        </li>
        <li className="nav-item">
          <button className={`nav-link ${activeTab === 'knowledge' ? 'active' : ''}`} onClick={() => setActiveTab('knowledge')}>
            2. RAG Knowledge
          </button>
        </li>
        <li className="nav-item">
          <button className={`nav-link ${activeTab === 'tools' ? 'active' : ''}`} onClick={() => setActiveTab('tools')}>
            3. Tools &amp; Guardrails
          </button>
        </li>
        <li className="nav-item">
          <button
            className={`nav-link ${activeTab === 'observability' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('observability');
              loadObservability();
              if (selectedAgent) loadEvaluations(selectedAgent.id);
            }}
          >
            4. Observability &amp; Evaluations
          </button>
        </li>
      </ul>

      {activeTab === 'agents' && (
        <div className="row g-4">
          <div className="col-md-5">
            <div className="card shadow-sm border-0 p-3 mb-3">
              <h6 className="fw-bold mb-3">Create New AI Agent</h6>
              <form onSubmit={handleCreateAgent}>
                <input
                  className="form-control mb-2"
                  placeholder="Agent Name (e.g. Sales Qualification Agent)"
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  required
                />
                <input
                  className="form-control mb-2"
                  placeholder="Description"
                  value={newDesc}
                  onChange={e => setNewDesc(e.target.value)}
                />
                <select className="form-select mb-3" value={modelTier} onChange={e => setModelTier(e.target.value)}>
                  <option value="auto">Model Router: Auto (Complexity-based)</option>
                  <option value="lightweight">Lightweight (Fast FAQ)</option>
                  <option value="reasoning">Reasoning (Complex Queries)</option>
                  <option value="tool_calling">Tool Calling (CRM &amp; Actions)</option>
                </select>
                <button className="btn btn-success w-100" type="submit">Create Agent</button>
              </form>
            </div>

            <div className="card shadow-sm border-0 p-3">
              <h6 className="fw-bold mb-2">Workspace Agents ({agents.length})</h6>
              {agents.map(a => (
                <div
                  key={a.id}
                  className={`p-2 rounded mb-2 border ${selectedAgent?.id === a.id ? 'border-success bg-light' : ''}`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => setSelectedAgent(a)}
                >
                  <div className="fw-semibold">{a.name}</div>
                  <small className="text-muted">Status: {a.status} • Prompt v{a.active_prompt_version} • KB v{a.knowledge_version}</small>
                </div>
              ))}
            </div>
          </div>

          <div className="col-md-7">
            <div className="card shadow-sm border-0 p-3">
              <h6 className="fw-bold mb-2">
                8-Layer Security Sandbox {selectedAgent ? `— ${selectedAgent.name}` : ''}
              </h6>
              <form onSubmit={handleTestChat} className="d-flex gap-2 mb-3">
                <input
                  className="form-control"
                  placeholder="Test prompt injection, RAG query, or product question..."
                  value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  disabled={!selectedAgent}
                />
                <button className="btn btn-primary" type="submit" disabled={!selectedAgent}>Send</button>
              </form>
              {chatReply && (
                <div className={`p-3 rounded border ${chatReply.blocked ? 'border-danger bg-danger-subtle' : 'bg-light'}`}>
                  <div className="small text-muted mb-1">
                    Request ID: <code>{chatReply.requestId}</code> • Cache Hit: {String(Boolean(chatReply.cacheHit))} • Model: {chatReply.model || 'guardrail'}
                  </div>
                  <div className="fw-normal">{chatReply.reply}</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'knowledge' && (
        <div className="card shadow-sm border-0 p-4">
          <h6 className="fw-bold mb-3">Ingest Tenant &amp; Agent Scoped Knowledge (SSRF Protected)</h6>
          <form onSubmit={handleIngestKnowledge} className="row g-3">
            <div className="col-md-3">
              <select className="form-select" value={sourceType} onChange={e => setSourceType(e.target.value)}>
                <option value="text">Text / FAQ</option>
                <option value="markdown">Markdown</option>
                <option value="url">Website URL (SSRF Checked)</option>
              </select>
            </div>
            <div className="col-md-4">
              <input className="form-control" placeholder="Source Name" value={sourceName} onChange={e => setSourceName(e.target.value)} required />
            </div>
            {sourceType === 'url' && (
              <div className="col-md-5">
                <input className="form-control" placeholder="https://docs.example.com" value={sourceUri} onChange={e => setSourceUri(e.target.value)} required />
              </div>
            )}
            <div className="col-12">
              <textarea
                className="form-control"
                rows={4}
                placeholder="Paste verified documentation content..."
                value={sourceContent}
                onChange={e => setSourceContent(e.target.value)}
              />
            </div>
            <div className="col-12">
              <button className="btn btn-success" type="submit" disabled={!selectedAgent}>Index into RAG Pipeline</button>
            </div>
          </form>
        </div>
      )}

      {activeTab === 'tools' && (
        <div className="card shadow-sm border-0 p-4">
          <h6 className="fw-bold mb-3">Registered MCP &amp; CRM Tools (RBAC + Zod + Idempotency)</h6>
          <div className="table-responsive">
            <table className="table table-sm">
              <thead>
                <tr>
                  <th>Tool Name</th>
                  <th>Confirmation Gate</th>
                  <th>Idempotent</th>
                </tr>
              </thead>
              <tbody>
                {tools.map(t => (
                  <tr key={t.name}>
                    <td><code>{t.name}</code></td>
                    <td>{t.requiresConfirmation ? 'Required' : 'Auto-allowed (RBAC)'}</td>
                    <td>{t.idempotent ? 'Yes' : 'No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'observability' && (
        <div className="row g-4">
          <div className="col-md-6">
            <div className="card shadow-sm border-0 p-3">
              <h6 className="fw-bold mb-3">Execution Traces &amp; Cache Telemetry</h6>
              {observability ? (
                <div>
                  <p className="mb-1">Total Executions: <strong>{observability.totalExecutions}</strong></p>
                  <p className="mb-1">Avg Latency: <strong>{observability.avgLatencyMs} ms</strong></p>
                  <p className="mb-3">Cache Hit Rate: <strong>{observability.cacheStats?.hitRate ?? 0}%</strong></p>
                </div>
              ) : (
                <p className="text-muted">Observability summary available for Owner/Admin roles.</p>
              )}
            </div>
          </div>
          <div className="col-md-6">
            <div className="card shadow-sm border-0 p-3">
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h6 className="fw-bold mb-0">Automated Security Evaluations</h6>
                <button className="btn btn-sm btn-primary" onClick={handleRunEval} disabled={!selectedAgent}>Run Security Eval</button>
              </div>
              {evaluations.map(ev => (
                <div key={ev.id} className="border rounded p-2 mb-2">
                  <div className="fw-semibold">
                    {ev.trigger_reason} — {ev.passed_cases}/{ev.total_cases} Passed
                    {ev.publish_blocked ? <span className="badge bg-danger ms-2">Publish Blocked</span> : <span className="badge bg-success ms-2">Verified</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
