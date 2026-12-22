import React, { useState, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import api from '../../services/api';
import AiwavoHeader from '../../components/AiwavoHeader';

const PROVIDER_DEFAULT_MODELS = {
  google_gemini: 'gemini-3.5-flash-lite',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-sonnet-latest'
};

export default function AdminAiAgents() {
  const { onToggleSidebar } = useOutletContext() || {};
  const [activeTab, setActiveTab] = useState('settings'); // 'overview' | 'agents' | 'settings'
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState(null);
  const [keys, setKeys] = useState([]);
  const [settings, setSettings] = useState({
    agent_global_enabled: 'true',
    agent_temperature: '0.3',
    agent_max_output_tokens: '1000',
    agent_rate_limit_per_min: '30'
  });

  // Add model form
  const [form, setForm] = useState({
    profileName: '',
    provider: 'google_gemini',
    modelName: 'gemini-3.5-flash-lite',
    apiKey: '',
    isEnabled: true,
    isDefault: true
  });
  const [testingKey, setTestingKey] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [savingTuning, setSavingTuning] = useState(false);
  const [creditPricing, setCreditPricing] = useState([]);
  const [savingPricing, setSavingPricing] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  useEffect(() => {
    loadAll();
  }, []);

  async function loadAll() {
    setLoading(true);
    try {
      const [ovRes, keysRes, setRes, pricingRes] = await Promise.all([
        api.get('/agents/admin/overview').catch(() => ({ data: { data: null } })),
        api.get('/agents/admin/keys').catch(() => ({ data: { data: [] } })),
        api.get('/agents/admin/settings').catch(() => ({ data: { data: null } })),
        api.get('/admin/ai-credits/pricing').catch(() => ({ data: { data: [] } }))
      ]);
      setOverview(ovRes.data?.data || null);
      setKeys(keysRes.data?.data || []);
      if (setRes.data?.data) setSettings(prev => ({ ...prev, ...setRes.data.data }));
      setCreditPricing(pricingRes.data?.data || []);
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to load AI Agents Admin settings.' });
    } finally {
      setLoading(false);
    }
  }

  async function handleTestDraftKey() {
    if (!form.apiKey.trim()) {
      setFeedback({ type: 'warning', text: 'Please paste an API key to test.' });
      return;
    }
    setTestingKey(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.post('/agents/admin/keys/test', {
        provider: form.provider,
        modelName: form.modelName,
        apiKey: form.apiKey
      });
      if (res.data?.success && res.data?.data?.valid !== false) {
        setFeedback({ type: 'success', text: `Key Verified: ${res.data?.data?.message || 'Live connection successful!'}` });
      } else {
        setFeedback({ type: 'danger', text: res.data?.message || res.data?.data?.message || 'Key verification failed.' });
      }
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.error?.message || err.response?.data?.message || 'Key verification failed.' });
    } finally {
      setTestingKey(false);
    }
  }

  async function handleAddModel(e) {
    e.preventDefault();
    if (!form.profileName.trim() || !form.apiKey.trim() || !form.modelName.trim()) return;
    setSavingKey(true);
    setFeedback({ type: '', text: '' });
    try {
      await api.post('/agents/admin/keys', form);
      setForm({
        profileName: '',
        provider: form.provider,
        modelName: PROVIDER_DEFAULT_MODELS[form.provider] || 'gemini-2.5-flash',
        apiKey: '',
        isEnabled: true,
        isDefault: keys.length === 0
      });
      setFeedback({ type: 'success', text: 'AI Agent Model verified & saved (AES-256-GCM encrypted)!' });
      loadAll();
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.error?.message || err.response?.data?.message || 'Failed to verify & add model.' });
    } finally {
      setSavingKey(false);
    }
  }

  async function handleToggleKey(item) {
    try {
      await api.patch(`/agents/admin/keys/${item.id}`, { isEnabled: !item.is_enabled });
      loadAll();
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to update key status.' });
    }
  }

  async function handleSetDefault(item) {
    try {
      await api.patch(`/agents/admin/keys/${item.id}`, { isDefault: true });
      setFeedback({ type: 'success', text: `"${item.profile_name}" set as primary default model.` });
      loadAll();
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to set default model.' });
    }
  }

  async function handleTestExisting(item) {
    setTestingKey(true);
    try {
      const res = await api.post(`/agents/admin/keys/${item.id}/test`);
      setFeedback({ type: 'success', text: `${item.profile_name}: ${res.data?.data?.message || 'Working!'}` });
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.error?.message || 'Active key test failed.' });
    } finally {
      setTestingKey(false);
    }
  }

  async function handleDeleteKey(id, name) {
    if (!window.confirm(`Delete AI model key "${name}"?`)) return;
    try {
      await api.delete(`/agents/admin/keys/${id}`);
      setFeedback({ type: 'success', text: `"${name}" deleted.` });
      loadAll();
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to delete key.' });
    }
  }

  async function handleMoveKey(index, delta) {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= keys.length) return;
    const reordered = [...keys];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    setKeys(reordered);
    try {
      const res = await api.post('/agents/admin/keys/reorder', {
        orderedIds: reordered.map(k => k.id)
      });
      if (res.data?.data) setKeys(res.data.data);
      setFeedback({ type: 'success', text: 'API Sequence order updated!' });
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to save API sequence order.' });
      loadAll();
    }
  }

  async function handleSaveTuning(e) {
    e?.preventDefault();
    setSavingTuning(true);
    try {
      await api.post('/agents/admin/settings', settings);
      setFeedback({ type: 'success', text: 'AI Agents tuning & limits saved!' });
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to save tuning settings.' });
    } finally {
      setSavingTuning(false);
    }
  }

  async function handleToggleGlobal(enabled) {
    const next = { ...settings, agent_global_enabled: enabled ? 'true' : 'false' };
    setSettings(next);
    try {
      await api.post('/agents/admin/settings', next);
    } catch {}
  }

  const activeDefaultKey = keys.find(k => k.is_default && k.is_enabled) || keys.find(k => k.is_enabled) || null;
  const globalActive = settings.agent_global_enabled === 'true';

  return (
    <div style={{ background: '#F8FAFC', minHeight: '100vh' }}>
      <AiwavoHeader
        title="AI Agents API & Model Setup"
        subtitle="Configure multi-model API keys, auto-fallback, and usage telemetry for AI Agent Builder"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="p-4" style={{ maxWidth: 1360, margin: '0 auto' }}>
        {/* TOP STATUS BANNER (MATCHES SCREENSHOTS 1, 2, 4, 5) */}
        <div
          className="bg-white rounded-4 p-3 px-4 mb-4 d-flex flex-wrap justify-content-between align-items-center gap-3"
          style={{ border: '1px solid #E2E8F0', boxShadow: '0 1px 4px rgba(15, 23, 42, 0.04)' }}
        >
          <div className="d-flex align-items-center gap-3">
            <div
              className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
              style={{ width: 42, height: 42, background: '#EFF6FF', color: '#0066FF' }}
            >
              <i className="bi bi-robot fs-5"></i>
            </div>
            <div>
              <div className="fw-bold small" style={{ color: '#0F172A' }}>
                AI Agents Key:{' '}
                {activeDefaultKey ? (
                  <span style={{ color: '#059669' }}>
                    Connected ({activeDefaultKey.provider.replace('google_', '')} · {activeDefaultKey.model_name} · {activeDefaultKey.key_masked})
                  </span>
                ) : (
                  <span className="text-warning">Using .env fallback (Add key below)</span>
                )}
              </div>
              <div className="text-muted" style={{ fontSize: 12 }}>
                Dedicated multi-model AI keys for AI Agent Builder (Google Gemini, OpenAI, Anthropic with Auto Fallback)
              </div>
            </div>
          </div>

          <div className="d-flex flex-wrap align-items-center gap-3">
            <button
              type="button"
              className="btn btn-sm bg-white rounded-3 px-3 fw-semibold"
              style={{ color: '#0066FF', border: '1px solid #BFDBFE' }}
              onClick={() => setActiveTab('settings')}
            >
              <i className="bi bi-key me-1"></i> Manage Agent Models
            </button>
            <div className="d-flex align-items-center gap-2">
              <span className={`badge ${globalActive ? 'bg-success' : 'bg-secondary'} rounded-2`}>
                {globalActive ? 'ACTIVE' : 'PAUSED'}
              </span>
              <span className="small fw-semibold text-dark">Global AI Agents</span>
              <div className="form-check form-switch m-0">
                <input
                  className="form-check-input"
                  type="checkbox"
                  style={{ cursor: 'pointer' }}
                  checked={globalActive}
                  onChange={e => handleToggleGlobal(e.target.checked)}
                />
              </div>
            </div>
          </div>
        </div>

        {feedback.text && (
          <div className={`alert alert-${feedback.type || 'info'} alert-dismissible fade show rounded-3 mb-4`} role="alert">
            {feedback.text}
            <button type="button" className="btn-close" onClick={() => setFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        {/* NAVIGATION TABS */}
        <ul className="nav nav-pills bg-white p-2 rounded-4 border mb-4 gap-2" style={{ borderColor: '#E2E8F0' }}>
          {[
            { id: 'overview', icon: 'bi-speedometer2', label: 'Overview & KPIs' },
            { id: 'agents', icon: 'bi-robot', label: `AI Agents (${overview?.totalAgents ?? 0})` },
            { id: 'settings', icon: 'bi-gear-fill', label: 'AI & Model Settings' }
          ].map(tab => {
            const active = activeTab === tab.id;
            return (
              <li key={tab.id} className="nav-item">
                <button
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className="nav-link rounded-3 fw-semibold"
                  style={{
                    fontSize: 13.5,
                    background: active ? 'linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%)' : 'transparent',
                    color: active ? '#FFFFFF' : '#334155'
                  }}
                >
                  <i className={`bi ${tab.icon} me-2`}></i>{tab.label}
                </button>
              </li>
            );
          })}
        </ul>

        {/* TAB 1: OVERVIEW & KPIS */}
        {activeTab === 'overview' && (
          <div>
            <div className="row g-3 mb-4">
              {[
                { label: 'Total AI Agents', value: overview?.totalAgents ?? 0, sub: `${overview?.publishedAgents ?? 0} published live`, icon: 'bi-robot', bg: '#EFF6FF', color: '#0066FF' },
                { label: 'Total AI Requests', value: overview?.totalRequests ?? 0, sub: `${overview?.successRequests ?? 0} successful • ${overview?.guardedRequests ?? 0} guarded`, icon: 'bi-cpu', bg: '#ECFDF5', color: '#059669' },
                { label: 'Avg Response Time', value: `${overview?.avgLatencyMs ?? 0} ms`, sub: 'Across all workspaces', icon: 'bi-lightning-charge', bg: '#FEF3C7', color: '#D97706' },
                { label: 'Total Tokens Used', value: (overview?.totalTokens ?? 0).toLocaleString('en-IN'), sub: 'Multi-model telemetry', icon: 'bi-bar-chart', bg: '#F0F9FF', color: '#0284C7' }
              ].map((kpi, idx) => (
                <div key={idx} className="col-sm-6 col-xl-3">
                  <div className="bg-white rounded-4 p-3 h-100 d-flex justify-content-between align-items-center" style={{ border: '1px solid #E2E8F0' }}>
                    <div>
                      <div className="text-muted small">{kpi.label}</div>
                      <div className="fw-bold fs-4 my-1 text-dark">{kpi.value}</div>
                      <div className="text-muted" style={{ fontSize: 11.5 }}>{kpi.sub}</div>
                    </div>
                    <div className="rounded-circle d-flex align-items-center justify-content-center" style={{ width: 42, height: 42, background: kpi.bg, color: kpi.color }}>
                      <i className={`bi ${kpi.icon} fs-5`}></i>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0' }}>
              <h6 className="fw-bold mb-3">AI Agents Service Readiness &amp; Health</h6>
              <div className="d-flex justify-content-between py-2 border-bottom small">
                <span className="text-muted">Primary Provider &amp; Model:</span>
                <span className="fw-semibold text-dark">{activeDefaultKey ? `${activeDefaultKey.provider} (${activeDefaultKey.model_name})` : 'Default .env Gemini'}</span>
              </div>
              <div className="d-flex justify-content-between py-2 border-bottom small">
                <span className="text-muted">Configured API Keys:</span>
                <span className="badge rounded-pill" style={{ background: '#EFF6FF', color: '#0066FF' }}>{keys.filter(k => k.is_enabled).length} Active Key(s)</span>
              </div>
              <div className="d-flex justify-content-between py-2 small">
                <span className="text-muted">Encryption at Rest:</span>
                <span className="badge bg-success-subtle text-success rounded-pill">AES-256-GCM Encrypted</span>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: ALL WORKSPACE AGENTS */}
        {activeTab === 'agents' && (
          <div className="bg-white rounded-4 overflow-hidden" style={{ border: '1px solid #E2E8F0' }}>
            <div className="px-4 py-3 border-bottom">
              <h6 className="fw-bold mb-0">All Client AI Agents ({overview?.agents?.length ?? 0})</h6>
            </div>
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0">
                <thead className="table-light">
                  <tr style={{ fontSize: 12 }}>
                    <th className="ps-4">ID</th>
                    <th>Agent Name</th>
                    <th>Business Workspace</th>
                    <th>Status</th>
                    <th>Versions</th>
                    <th>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {(overview?.agents || []).map(a => (
                    <tr key={a.id}>
                      <td className="ps-4 fw-semibold">#{a.id}</td>
                      <td className="fw-bold text-dark">{a.name}</td>
                      <td><span className="badge bg-light text-dark border">{a.business_name || `Tenant #${a.tenant_id}`}</span></td>
                      <td>
                        <span className={`badge rounded-pill ${a.status === 'published' ? 'bg-success-subtle text-success' : 'bg-secondary-subtle text-secondary'}`}>
                          {a.status}
                        </span>
                      </td>
                      <td className="small text-muted">Prompt v{a.active_prompt_version} • KB v{a.knowledge_version}</td>
                      <td className="small text-muted">{a.created_at ? new Date(a.created_at).toLocaleDateString('en-IN') : '-'}</td>
                    </tr>
                  ))}
                  {(!overview?.agents || overview.agents.length === 0) && (
                    <tr><td colSpan={6} className="text-center py-4 text-muted">No AI agents created yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: AI & MODEL SETTINGS (MATCHES SCREENSHOT 5) */}
        {activeTab === 'settings' && (
          <div className="d-flex flex-column gap-4">
            <div className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0' }}>
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <div>
                  <h6 className="fw-bold mb-1">AI Agents Models &amp; API Keys (Multi-Model + Auto Fallback)</h6>
                  <p className="text-muted small mb-0">
                    Connect multiple AI models (Google Gemini, OpenAI, Anthropic) dedicated to AI Agent Builder across all workspaces.
                  </p>
                </div>
                {activeDefaultKey && (
                  <button
                    type="button"
                    className="btn btn-sm bg-white rounded-3 px-3 fw-semibold"
                    style={{ color: '#0066FF', border: '1px solid #BFDBFE' }}
                    onClick={() => handleTestExisting(activeDefaultKey)}
                    disabled={testingKey}
                  >
                    <i className="bi bi-key me-1"></i> {testingKey ? 'Testing...' : 'Test Active Key'}
                  </button>
                )}
              </div>

              {/* Add AI Model Form */}
              <form onSubmit={handleAddModel} className="p-3 rounded-4 mb-4" style={{ background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <div className="fw-bold small mb-3 text-dark">Add AI Model (Verified Live Before Saving)</div>
                <div className="row g-2 mb-3">
                  <div className="col-md-3">
                    <label className="form-label small fw-semibold text-muted">Profile Name</label>
                    <input
                      className="form-control form-control-sm"
                      placeholder="e.g. Gemini Primary"
                      value={form.profileName}
                      onChange={e => setForm({ ...form, profileName: e.target.value })}
                      required
                    />
                  </div>
                  <div className="col-md-2">
                    <label className="form-label small fw-semibold text-muted">Provider</label>
                    <select
                      className="form-select form-select-sm"
                      value={form.provider}
                      onChange={e => {
                        const p = e.target.value;
                        setForm({ ...form, provider: p, modelName: PROVIDER_DEFAULT_MODELS[p] || '' });
                      }}
                    >
                      <option value="google_gemini">Google Gemini</option>
                      <option value="openai">OpenAI</option>
                      <option value="anthropic">Anthropic</option>
                    </select>
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small fw-semibold text-muted">Model Name</label>
                    <input
                      className="form-control form-control-sm"
                      list="ai-agent-model-suggestions"
                      placeholder="gemini-2.5-flash"
                      value={form.modelName}
                      onChange={e => setForm({ ...form, modelName: e.target.value })}
                      required
                    />
                    <datalist id="ai-agent-model-suggestions">
                      <option value="gemini-3.5-flash-lite" />
                      <option value="gemini-3.5-flash" />
                      <option value="gemini-3.6-flash" />
                      <option value="gemini-3.1-flash-lite" />
                      <option value="gpt-4o-mini" />
                      <option value="gpt-4o" />
                      <option value="claude-3-5-sonnet-latest" />
                    </datalist>
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted">API Key (AES-256-GCM Encrypted)</label>
                    <input
                      type="password"
                      className="form-control form-control-sm"
                      placeholder="Paste API key"
                      value={form.apiKey}
                      onChange={e => setForm({ ...form, apiKey: e.target.value })}
                      required
                    />
                  </div>
                </div>

                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                  <div className="d-flex align-items-center gap-4 small">
                    <label className="form-check-label d-flex align-items-center gap-2" style={{ cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        className="form-check-input m-0"
                        checked={form.isEnabled}
                        onChange={e => setForm({ ...form, isEnabled: e.target.checked })}
                      />
                      <span>Enabled</span>
                    </label>
                    <label className="form-check-label d-flex align-items-center gap-2" style={{ cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        className="form-check-input m-0"
                        checked={form.isDefault}
                        onChange={e => setForm({ ...form, isDefault: e.target.checked })}
                      />
                      <span>Set as Primary Default</span>
                    </label>
                  </div>

                  <div className="d-flex gap-2">
                    <button
                      type="button"
                      className="btn btn-sm bg-white rounded-3 px-3 fw-semibold"
                      style={{ color: '#0066FF', border: '1px solid #BFDBFE' }}
                      onClick={handleTestDraftKey}
                      disabled={testingKey}
                    >
                      <i className="bi bi-key me-1"></i> {testingKey ? 'Testing...' : 'Test Key'}
                    </button>
                    <button
                      type="submit"
                      className="btn btn-sm border-0 rounded-3 px-3 fw-semibold text-white"
                      style={{ background: 'linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%)' }}
                      disabled={savingKey}
                    >
                      <i className="bi bi-plus-circle me-1"></i> {savingKey ? 'Verifying & Saving...' : 'Verify & Add AI Model'}
                    </button>
                  </div>
                </div>
              </form>

              {/* Saved Keys Table */}
              {loading ? (
                <div className="text-center py-4 text-muted small">Loading configured AI Agent keys...</div>
              ) : keys.length === 0 ? (
                <div className="text-center py-4 text-muted small border rounded-3">
                  No custom AI Agent API keys added yet. Currently using backend <code>.env</code> fallback key.
                </div>
              ) : (
                <div>
                  <div className="alert alert-light border small py-2 px-3 mb-3 d-flex align-items-center gap-2">
                    <i className="bi bi-arrow-down-up text-primary"></i>
                    <span>
                      <strong>Execution Sequence:</strong> Enabled API keys run in order (<strong>#1 → #2 → #3</strong>). If #1 fails or hits quota, it automatically falls back to #2.
                    </span>
                  </div>
                  <div className="table-responsive">
                    <table className="table align-middle mb-0">
                      <thead className="table-light">
                        <tr style={{ fontSize: 12 }}>
                          <th>Sequence</th>
                          <th>Name</th>
                          <th>Provider</th>
                          <th>Model</th>
                          <th>Key</th>
                          <th>Use (ON/OFF)</th>
                          <th className="text-end">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {keys.map((k, idx) => (
                          <tr key={k.id}>
                            <td>
                              <div className="d-inline-flex align-items-center gap-1">
                                <span
                                  className="badge rounded-pill px-2 py-1 fw-bold"
                                  style={{
                                    background: idx === 0 ? '#EFF6FF' : '#F1F5F9',
                                    color: idx === 0 ? '#0066FF' : '#475569',
                                    fontSize: 11.5
                                  }}
                                >
                                  #{idx + 1}
                                </span>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-light border rounded-2 px-1 py-0"
                                  disabled={idx === 0}
                                  onClick={() => handleMoveKey(idx, -1)}
                                  title="Move Up"
                                >
                                  <i className="bi bi-arrow-up"></i>
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-light border rounded-2 px-1 py-0"
                                  disabled={idx === keys.length - 1}
                                  onClick={() => handleMoveKey(idx, 1)}
                                  title="Move Down"
                                >
                                  <i className="bi bi-arrow-down"></i>
                                </button>
                              </div>
                            </td>
                            <td className="fw-bold text-dark">
                              {k.profile_name}{' '}
                              {Boolean(k.is_default) && (
                                <span className="badge rounded-pill ms-1" style={{ background: '#EFF6FF', color: '#0066FF', fontSize: 10.5 }}>
                                  Default
                                </span>
                              )}
                            </td>
                            <td className="small text-capitalize">{k.provider.replace('google_', '')}</td>
                            <td><code style={{ color: '#0066FF' }}>{k.model_name}</code></td>
                            <td className="small text-muted">{k.key_masked}</td>
                            <td>
                              <div className="form-check form-switch m-0">
                                <input
                                  className="form-check-input"
                                  type="checkbox"
                                  style={{ cursor: 'pointer' }}
                                  checked={Boolean(k.is_enabled)}
                                  onChange={() => handleToggleKey(k)}
                                />
                              </div>
                            </td>
                            <td className="text-end">
                              <div className="d-inline-flex gap-1">
                                {!k.is_default && (
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-outline-primary rounded-2"
                                    onClick={() => handleSetDefault(k)}
                                  >
                                    Set Default
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-secondary rounded-2"
                                  onClick={() => handleTestExisting(k)}
                                  title="Test Key"
                                >
                                  Test
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-danger rounded-2"
                                  onClick={() => handleDeleteKey(k.id, k.profile_name)}
                                >
                                  Delete
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Tuning & Limits Card */}
            <form onSubmit={handleSaveTuning} className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0' }}>
              <h6 className="fw-bold mb-1">AI Agents Tuning &amp; Limits</h6>
              <p className="text-muted small mb-3">
                Configure response temperature, max output tokens, and per-user rate limits for AI Agent Builder.
              </p>

              <div className="row g-3 mb-3">
                <div className="col-md-4">
                  <label className="form-label small fw-semibold">Creativity Temperature (0.0 to 1.0)</label>
                  <input
                    className="form-control"
                    type="number"
                    step="0.1"
                    min="0"
                    max="1"
                    value={settings.agent_temperature}
                    onChange={e => setSettings({ ...settings, agent_temperature: e.target.value })}
                  />
                </div>
                <div className="col-md-4">
                  <label className="form-label small fw-semibold">Max Output Tokens</label>
                  <input
                    className="form-control"
                    type="number"
                    min="100"
                    max="8192"
                    value={settings.agent_max_output_tokens}
                    onChange={e => setSettings({ ...settings, agent_max_output_tokens: e.target.value })}
                  />
                </div>
                <div className="col-md-4">
                  <label className="form-label small fw-semibold">Rate Limit (Req/min/user)</label>
                  <input
                    className="form-control"
                    type="number"
                    min="1"
                    max="500"
                    value={settings.agent_rate_limit_per_min}
                    onChange={e => setSettings({ ...settings, agent_rate_limit_per_min: e.target.value })}
                  />
                </div>
              </div>

              <button
                type="submit"
                className="btn border-0 rounded-3 px-4 py-2 fw-semibold text-white"
                style={{ background: 'linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%)' }}
                disabled={savingTuning}
              >
                {savingTuning ? 'Saving...' : 'Save Tuning & Limits'}
              </button>
            </form>

            {/* AI Credits Deduction Rules Card */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingPricing(true);
                setFeedback({ type: '', text: '' });
                try {
                  const res = await api.put('/admin/ai-credits/pricing', { items: creditPricing });
                  if (res.data?.data) setCreditPricing(res.data.data);
                  setFeedback({ type: 'success', text: 'AI Credits deduction rules saved!' });
                } catch (err) {
                  setFeedback({ type: 'danger', text: err.response?.data?.message || 'Failed to save AI Credits pricing.' });
                } finally {
                  setSavingPricing(false);
                }
              }}
              className="card border-0 shadow-sm rounded-4 p-4 mt-4"
            >
              <h6 className="fw-bold mb-1">
                <i className="bi bi-stars me-2 text-warning"></i>AI Credits Deduction Rules (Per Feature)
              </h6>
              <p className="text-muted small mb-3">
                Set how many AI Credits are deducted from a client&apos;s balance each time an AI feature is used.
              </p>

              <div className="table-responsive mb-3">
                <table className="table table-sm align-middle mb-0">
                  <thead className="table-light">
                    <tr>
                      <th>AI Feature</th>
                      <th>Description</th>
                      <th style={{ width: 150 }}>Credits / Use</th>
                      <th style={{ width: 90 }} className="text-center">Active</th>
                    </tr>
                  </thead>
                  <tbody>
                    {creditPricing.map((item, idx) => (
                      <tr key={item.feature_key}>
                        <td className="fw-semibold small">{item.feature_label}</td>
                        <td className="text-muted small">{item.description}</td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            className="form-control form-control-sm"
                            value={item.credits_per_use}
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value || 0));
                              setCreditPricing(prev => prev.map((row, i) => i === idx ? { ...row, credits_per_use: val } : row));
                            }}
                          />
                        </td>
                        <td className="text-center">
                          <input
                            type="checkbox"
                            className="form-check-input"
                            checked={Boolean(item.is_active)}
                            onChange={(e) => {
                              const checked = e.target.checked ? 1 : 0;
                              setCreditPricing(prev => prev.map((row, i) => i === idx ? { ...row, is_active: checked } : row));
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <button
                  type="submit"
                  className="btn border-0 rounded-3 px-4 py-2 fw-semibold text-white"
                  style={{ background: 'linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%)' }}
                  disabled={savingPricing || creditPricing.length === 0}
                >
                  {savingPricing ? 'Saving...' : 'Save Credit Deduction Rules'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
