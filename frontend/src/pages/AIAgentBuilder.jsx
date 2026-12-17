import React, { useState, useEffect, useRef } from 'react';
import { useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';

export default function AIAgentBuilder() {
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const [agents, setAgents] = useState([]);
  const [selectedAgent, setSelectedAgent] = useState(null);
  const [studioMode, setStudioMode] = useState(false);
  const [activeTab, setActiveTab] = useState('sandbox');
  const [tools, setTools] = useState([]);
  const [oauthConns, setOauthConns] = useState([]);
  const [observability, setObservability] = useState(null);
  const [evaluations, setEvaluations] = useState([]);
  const [promptHistory, setPromptHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Filters & View Mode for Overview
  const [searchQuery, setSearchQuery] = useState('');
  const [channelFilter, setChannelFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [viewMode, setViewMode] = useState('grid');

  // Create Agent Modal & Info Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState('');
  const [creatingAgent, setCreatingAgent] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const recognitionRef = useRef(null);
  const [createForm, setCreateForm] = useState({
    description: '',
    website: '',
    businessType: 'E-commerce',
    specialInstructions: '',
    agentName: '',
    greetingMessage: ''
  });
  const [modelTier, setModelTier] = useState('auto');

  const BUSINESS_TYPES = [
    'E-commerce',
    'Service',
    'Real estate',
    'Healthcare',
    'Education',
    'Travel',
    'Automotive',
    'IT Services',
    'SAAS/Apps',
    'Gaming',
    'Entertainment',
    'Finance and Banking',
    'Hotel and Lodging',
    'Beauty, Spa and Salon',
    'Clothing and Apparel',
    'Event Planning and Service',
    'Food and Grocery',
    'Professional Services',
    'Public Service',
    'Non-profit',
    'Shopping and Retail',
    'Restaurant',
    'Other'
  ];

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

  // Live Sandbox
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

  useEffect(() => {
    if (!showCreateModal) {
      stopVoiceInput();
      return;
    }
    const onKeyDown = (e) => {
      if (e.ctrlKey && e.shiftKey && e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        startVoiceInput();
      }
    };
    const onKeyUp = (e) => {
      if (e.code === 'Space' && isListening) {
        stopVoiceInput();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [showCreateModal, isListening]);

  function startVoiceInput() {
    setVoiceError('');
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceError('Voice input is not supported in this browser. Please use Chrome or Edge.');
      return;
    }
    if (isListening && recognitionRef.current) return;

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'en-IN';
      recognition.interimResults = true;
      recognition.continuous = true;

      let finalTranscript = '';
      recognition.onstart = () => setIsListening(true);
      recognition.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalTranscript += transcript + ' ';
            setCreateForm(prev => ({
              ...prev,
              description: (prev.description ? prev.description.trimEnd() + ' ' : '') + transcript.trim()
            }));
          } else {
            interim += transcript;
          }
        }
      };
      recognition.onerror = (err) => {
        setIsListening(false);
        if (err.error === 'not-allowed') {
          setVoiceError('Microphone permission denied. Please allow mic access in browser settings.');
        } else if (err.error !== 'aborted') {
          setVoiceError(`Voice input error: ${err.error}`);
        }
      };
      recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      setIsListening(false);
      setVoiceError('Unable to start microphone.');
    }
  }

  function stopVoiceInput() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (_) {}
      recognitionRef.current = null;
    }
    setIsListening(false);
  }

  async function loadInitial() {
    setLoading(true);
    try {
      const [agentsRes, toolsRes, oauthRes, obsRes] = await Promise.all([
        api.get('/agents'),
        api.get('/agents/meta/tools'),
        api.get('/agents/meta/oauth').catch(() => ({ data: { data: [] } })),
        api.get('/agents/meta/observability').catch(() => ({ data: { data: null } }))
      ]);
      const list = agentsRes.data?.data || [];
      setAgents(list);
      if (list.length > 0 && !selectedAgent) {
        setSelectedAgent(list[0]);
      }
      setTools(toolsRes.data?.data || []);
      setOauthConns(oauthRes.data?.data || []);
      setObservability(obsRes.data?.data || null);
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.error?.message || 'Failed to load AI Agents' });
    } finally {
      setLoading(false);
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

  function openInStudio(agent, tab = 'sandbox') {
    const target = agent || selectedAgent || agents[0];
    if (!target) {
      setShowCreateModal(true);
      return;
    }
    setSelectedAgent(target);
    setActiveTab(tab);
    setStudioMode(true);
    setChatMessages([]);
    if (tab === 'prompts') loadPromptHistory(target.id);
    if (tab === 'observability') loadEvaluations(target.id);
  }

  async function handleCreateAgent(e) {
    e.preventDefault();
    const derivedName =
      createForm.agentName.trim() ||
      (createForm.website ? createForm.website.replace(/^https?:\/\//i, '').split('/')[0] : '') ||
      `${createForm.businessType} AI Agent`;

    if (!createForm.description.trim() && !createForm.website.trim() && !createForm.agentName.trim()) {
      setFeedback({ type: 'warning', text: 'Please describe your agent or provide a website URL.' });
      return;
    }

    setCreatingAgent(true);
    try {
      const combinedRules = [
        createForm.description.trim(),
        createForm.specialInstructions.trim() ? `Special Instructions: ${createForm.specialInstructions.trim()}` : '',
        createForm.greetingMessage.trim() ? `Greeting Message (use verbatim as first message): "${createForm.greetingMessage.trim()}"` : ''
      ]
        .filter(Boolean)
        .join('\n\n');

      const res = await api.post('/agents', {
        name: derivedName,
        description: createForm.description.trim() || `${createForm.businessType} Assistant`,
        modelTier,
        promptSpec: {
          agentIdentity: derivedName,
          businessIdentity: `${derivedName} (${createForm.businessType})`,
          businessRules: combinedRules || 'Answer strictly from verified knowledge sources.'
        }
      });
      const created = res.data?.data;

      // Index website or description as first RAG knowledge page
      if (created?.id) {
        if (createForm.website.trim()) {
          await api.post(`/agents/${created.id}/knowledge`, {
            sourceType: 'url',
            sourceName: 'Primary Website',
            sourceUri: createForm.website.trim()
          }).catch(() => {});
        } else if (createForm.description.trim()) {
          await api.post(`/agents/${created.id}/knowledge`, {
            sourceType: 'text',
            sourceName: 'Business Overview',
            content: createForm.description.trim()
          }).catch(() => {});
        }
      }

      setAgents(prev => [created, ...prev]);
      setSelectedAgent(created);
      setCreateForm({
        description: '',
        website: '',
        businessType: 'E-commerce',
        specialInstructions: '',
        agentName: '',
        greetingMessage: ''
      });
      setShowCreateModal(false);
      setFeedback({ type: 'success', text: `Agent "${created.name}" created with 8-layer enterprise protection.` });
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.error?.message || 'Error creating agent' });
    } finally {
      setCreatingAgent(false);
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

  const publishedCount = agents.filter(a => a.status === 'published').length;
  const filteredAgents = agents.filter(a => {
    const matchSearch =
      !searchQuery.trim() ||
      a.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.description?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === 'all' || a.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const formatCreatedDate = (dt) => {
    if (!dt) return 'Today';
    const d = new Date(dt);
    if (Number.isNaN(d.getTime())) return 'Today';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  return (
    <div style={{ background: '#f8fafc', minHeight: '100vh' }}>
      <AiwavoHeader
        title="AI Agent Studio"
        subtitle="Create, train and deploy 8-layer secure AI agents for WhatsApp, website and API"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="p-4">
        {feedback.text && (
          <div className={`alert alert-${feedback.type || 'info'} border-0 shadow-sm rounded-3 d-flex justify-content-between align-items-center mb-4`}>
            <span><i className="bi bi-info-circle me-2"></i>{feedback.text}</span>
            <button className="btn-close btn-sm" onClick={() => setFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        {!studioMode ? (
          <>
            {/* HERO BANNER — AI Agent Studio */}
            <div
              className="rounded-4 p-4 p-lg-5 mb-4 border shadow-sm position-relative overflow-hidden"
              style={{
                background: 'linear-gradient(135deg, #EFF6FF 0%, #E0F2FE 55%, #ECFEFF 100%)',
                borderColor: 'var(--brand-border, #7DD3FC)'
              }}
            >
              <div className="row align-items-center g-4">
                <div className="col-lg-7">
                  <span
                    className="badge rounded-pill px-3 py-2 mb-3 fw-semibold"
                    style={{ background: '#DBEAFE', color: 'var(--brand-primary-dark, #0048E8)', fontSize: 12 }}
                  >
                    AI Agent Builder
                  </span>
                  <h1 className="fw-bold mb-2" style={{ fontSize: '2.2rem', color: '#0f172a' }}>
                    AI Agent <span style={{ color: 'var(--brand-primary, #0066FF)' }}>Studio</span>
                  </h1>
                  <p className="text-secondary mb-4" style={{ maxWidth: 520, fontSize: '0.98rem' }}>
                    Create, train and deploy AI agents for WhatsApp, your website and more — using your business knowledge, documents and tools.
                  </p>
                  <div className="d-flex flex-wrap gap-2">
                    <button
                      className="btn text-white fw-semibold px-4 py-2 rounded-3 shadow-sm"
                      style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%))', border: 'none' }}
                      onClick={() => setShowCreateModal(true)}
                    >
                      <i className="bi bi-plus-lg me-2"></i>Create New Agent
                    </button>
                    <button
                      className="btn bg-white border fw-semibold px-3 py-2 rounded-3 text-dark shadow-sm"
                      onClick={() => setShowGuideModal('how')}
                    >
                      <i className="bi bi-play-circle me-2 text-primary"></i>How it Works
                    </button>
                    <button
                      className="btn bg-white border fw-semibold px-3 py-2 rounded-3 text-dark shadow-sm"
                      onClick={() => setShowGuideModal('docs')}
                    >
                      <i className="bi bi-book me-2 text-secondary"></i>Documentation
                    </button>
                  </div>
                </div>

                {/* Right side Channel Cards + AI Bot Graphic */}
                <div className="col-lg-5">
                  <div className="d-flex align-items-center justify-content-lg-end gap-3 flex-wrap">
                    <div
                      className="rounded-4 d-none d-md-flex flex-column align-items-center justify-content-center shadow-sm"
                      style={{
                        width: 120,
                        height: 132,
                        background: 'linear-gradient(180deg, #ffffff 0%, #EFF6FF 100%)',
                        border: '1px solid #BFDBFE'
                      }}
                    >
                      <div
                        className="rounded-circle d-flex align-items-center justify-content-center mb-2 shadow-sm"
                        style={{ width: 58, height: 58, background: 'var(--brand-gradient, linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%))', color: '#fff' }}
                      >
                        <i className="bi bi-robot fs-3"></i>
                      </div>
                      <span className="badge rounded-pill" style={{ background: 'var(--brand-primary, #0066FF)', color: '#fff', fontSize: 11 }}>
                        8-Layer AI
                      </span>
                    </div>

                    <div className="d-flex flex-column gap-2" style={{ minWidth: 220 }}>
                      <div className="bg-white rounded-3 px-3 py-2 shadow-sm d-flex align-items-center gap-2 border">
                        <div className="rounded-circle bg-success-subtle text-success d-flex align-items-center justify-content-center" style={{ width: 32, height: 32 }}>
                          <i className="bi bi-whatsapp"></i>
                        </div>
                        <div>
                          <div className="fw-bold small text-dark">WhatsApp</div>
                          <div className="text-muted" style={{ fontSize: 11 }}>AI Support &amp; Sales</div>
                        </div>
                      </div>
                      <div className="bg-white rounded-3 px-3 py-2 shadow-sm d-flex align-items-center gap-2 border">
                        <div className="rounded-circle bg-primary-subtle text-primary d-flex align-items-center justify-content-center" style={{ width: 32, height: 32 }}>
                          <i className="bi bi-globe"></i>
                        </div>
                        <div>
                          <div className="fw-bold small text-dark">Website Widget</div>
                          <div className="text-muted" style={{ fontSize: 11 }}>Chat on your website</div>
                        </div>
                      </div>
                      <div className="bg-white rounded-3 px-3 py-2 shadow-sm d-flex align-items-center gap-2 border">
                        <div className="rounded-circle d-flex align-items-center justify-content-center" style={{ width: 32, height: 32, background: '#ECFEFF', color: '#0284C7' }}>
                          <i className="bi bi-code-slash"></i>
                        </div>
                        <div>
                          <div className="fw-bold small text-dark">API Integration</div>
                          <div className="text-muted" style={{ fontSize: 11 }}>Connect with your apps</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 4 KPI CARDS */}
            <div className="row g-3 mb-4">
              <div className="col-lg-3 col-sm-6">
                <div className="card border rounded-4 shadow-sm p-3 h-100 bg-white">
                  <div className="d-flex align-items-center gap-3">
                    <div className="rounded-3 d-flex align-items-center justify-content-center" style={{ width: 46, height: 46, background: 'var(--brand-tint, #EFF6FF)', color: 'var(--brand-primary, #0066FF)' }}>
                      <i className="bi bi-robot fs-4"></i>
                    </div>
                    <div>
                      <div className="text-muted small">Total Agents</div>
                      <div className="fs-4 fw-bold text-dark">{agents.length}</div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="col-lg-3 col-sm-6">
                <div className="card border rounded-4 shadow-sm p-3 h-100 bg-white">
                  <div className="d-flex align-items-center gap-3">
                    <div className="rounded-3 d-flex align-items-center justify-content-center bg-success-subtle text-success" style={{ width: 46, height: 46 }}>
                      <i className="bi bi-layers fs-4"></i>
                    </div>
                    <div>
                      <div className="text-muted small">Published Agents</div>
                      <div className="fs-4 fw-bold text-dark">{publishedCount}</div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="col-lg-3 col-sm-6">
                <div className="card border rounded-4 shadow-sm p-3 h-100 bg-white">
                  <div className="d-flex align-items-center gap-3">
                    <div className="rounded-3 d-flex align-items-center justify-content-center bg-primary-subtle text-primary" style={{ width: 46, height: 46 }}>
                      <i className="bi bi-chat-square-text fs-4"></i>
                    </div>
                    <div>
                      <div className="text-muted small">Total Executions</div>
                      <div className="fs-4 fw-bold text-dark">{observability?.totalExecutions ?? 0}</div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="col-lg-3 col-sm-6">
                <div className="card border rounded-4 shadow-sm p-3 h-100 bg-white">
                  <div className="d-flex align-items-center gap-3">
                    <div className="rounded-3 d-flex align-items-center justify-content-center bg-warning-subtle text-warning" style={{ width: 46, height: 46 }}>
                      <i className="bi bi-shield-check fs-4"></i>
                    </div>
                    <div>
                      <div className="text-muted small">Security &amp; Tools</div>
                      <div className="fs-4 fw-bold text-dark">8 Layers • {tools.length}</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* MY AI AGENTS SECTION */}
            <div className="card border rounded-4 shadow-sm p-4 mb-4 bg-white">
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
                <h5 className="fw-bold mb-0 text-dark">My AI Agents ({filteredAgents.length})</h5>
                <div className="d-flex flex-wrap align-items-center gap-2">
                  <div className="input-group input-group-sm" style={{ width: 220 }}>
                    <span className="input-group-text bg-white border-end-0 text-muted">
                      <i className="bi bi-search"></i>
                    </span>
                    <input
                      type="text"
                      className="form-control border-start-0"
                      placeholder="Search agents..."
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                    />
                  </div>
                  <select
                    className="form-select form-select-sm"
                    style={{ width: 135 }}
                    value={channelFilter}
                    onChange={e => setChannelFilter(e.target.value)}
                  >
                    <option value="all">All Channels</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="web_widget">Website Widget</option>
                    <option value="api">API</option>
                  </select>
                  <select
                    className="form-select form-select-sm"
                    style={{ width: 120 }}
                    value={statusFilter}
                    onChange={e => setStatusFilter(e.target.value)}
                  >
                    <option value="all">All Status</option>
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                  </select>
                  <div className="btn-group btn-group-sm">
                    <button
                      className={`btn ${viewMode === 'grid' ? 'text-white' : 'btn-outline-secondary'}`}
                      style={viewMode === 'grid' ? { background: 'var(--brand-primary, #0066FF)', borderColor: 'var(--brand-primary, #0066FF)' } : {}}
                      onClick={() => setViewMode('grid')}
                      title="Grid view"
                    >
                      <i className="bi bi-grid-fill"></i>
                    </button>
                    <button
                      className={`btn ${viewMode === 'list' ? 'text-white' : 'btn-outline-secondary'}`}
                      style={viewMode === 'list' ? { background: 'var(--brand-primary, #0066FF)', borderColor: 'var(--brand-primary, #0066FF)' } : {}}
                      onClick={() => setViewMode('list')}
                      title="List view"
                    >
                      <i className="bi bi-list-ul"></i>
                    </button>
                  </div>
                </div>
              </div>

              {loading ? (
                <div className="text-center py-5 text-muted">Loading AI Agents...</div>
              ) : filteredAgents.length === 0 ? (
                <div className="text-center py-5 text-muted">
                  <i className="bi bi-robot fs-1 d-block mb-2" style={{ color: 'var(--brand-primary, #0066FF)', opacity: 0.6 }}></i>
                  <p className="mb-3">No AI agents found. Create your first 8-layer secure AI Agent.</p>
                  <button
                    className="btn text-white btn-sm rounded-3 px-4 py-2 fw-semibold"
                    style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%))', border: 'none' }}
                    onClick={() => setShowCreateModal(true)}
                  >
                    + Create New Agent
                  </button>
                </div>
              ) : (
                <div className="row g-3">
                  {filteredAgents.map((agent, idx) => {
                    const iconColors = [
                      { bg: '#EFF6FF', color: '#0066FF', icon: 'bi-laptop' },
                      { bg: '#ECFEFF', color: '#0284C7', icon: 'bi-display' },
                      { bg: '#E0F2FE', color: '#0048E8', icon: 'bi-buildings' }
                    ];
                    const style = iconColors[idx % iconColors.length];

                    return (
                      <div key={agent.id} className={viewMode === 'grid' ? 'col-lg-4 col-md-6' : 'col-12'}>
                        <div className="card border rounded-4 p-3 h-100 shadow-sm bg-white">
                          <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                            <div className="d-flex gap-3 align-items-start">
                              <div
                                className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
                                style={{ width: 44, height: 44, background: style.bg, color: style.color }}
                              >
                                <i className={`bi ${style.icon} fs-5`}></i>
                              </div>
                              <div>
                                <div className="fw-bold text-dark" style={{ fontSize: '0.96rem' }}>
                                  {agent.name}
                                </div>
                                <div className="text-muted small text-truncate" style={{ maxWidth: 190 }}>
                                  {agent.description || agent.slug}
                                </div>
                                <div className="d-flex align-items-center gap-2 mt-2">
                                  <span className="badge rounded-circle p-1 bg-success-subtle text-success" title="WhatsApp">
                                    <i className="bi bi-whatsapp"></i>
                                  </span>
                                  <span className="badge rounded-circle p-1 bg-primary-subtle text-primary" title="Website Widget">
                                    <i className="bi bi-globe"></i>
                                  </span>
                                  <span className="badge rounded-circle p-1" style={{ background: '#EFF6FF', color: '#0066FF' }} title="API">
                                    <i className="bi bi-code-slash"></i>
                                  </span>
                                </div>
                              </div>
                            </div>
                            <span
                              className={`badge rounded-pill px-2 py-1 ${
                                agent.status === 'published'
                                  ? 'bg-success-subtle text-success'
                                  : 'bg-secondary-subtle text-secondary'
                              }`}
                              style={{ fontSize: 11 }}
                            >
                              ● {agent.status === 'published' ? 'Published' : 'Draft'}
                            </span>
                          </div>

                          <div className="row g-2 my-2 pt-2 border-top text-muted small">
                            <div className="col-4">
                              <div className="fw-bold text-dark">v{agent.active_prompt_version}</div>
                              <div style={{ fontSize: 11 }}>Prompt</div>
                            </div>
                            <div className="col-4">
                              <div className="fw-bold text-dark">v{agent.knowledge_version}</div>
                              <div style={{ fontSize: 11 }}>Knowledge</div>
                            </div>
                            <div className="col-4">
                              <div className="fw-bold text-dark text-truncate">{formatCreatedDate(agent.created_at)}</div>
                              <div style={{ fontSize: 11 }}>Created</div>
                            </div>
                          </div>

                          <button
                            className="btn w-100 mt-auto fw-semibold rounded-3 py-2"
                            style={{ background: 'var(--brand-tint, #EFF6FF)', color: 'var(--brand-primary, #0066FF)', border: '1px solid #DBEAFE' }}
                            onClick={() => openInStudio(agent, 'sandbox')}
                          >
                            Open in Studio <i className="bi bi-arrow-right ms-1"></i>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* GET STARTED WITH AI AGENTS (4-STEP FOOTER CARDS) */}
            <h6 className="fw-bold text-dark mb-3">Get Started with AI Agents</h6>
            <div className="row g-3">
              {[
                {
                  tab: 'knowledge',
                  title: 'Add Knowledge',
                  sub: 'Website, documents, FAQs and more',
                  icon: 'bi-link-45deg',
                  bg: '#EFF6FF',
                  color: '#0066FF'
                },
                {
                  tab: 'prompts',
                  title: 'Configure Behaviour',
                  sub: 'Set personality, tone and instructions',
                  icon: 'bi-gear',
                  bg: '#e0f2fe',
                  color: '#0284c7'
                },
                {
                  tab: 'sandbox',
                  title: 'Test Your Agent',
                  sub: 'Try it in the playground',
                  icon: 'bi-play-fill',
                  bg: '#ccfbf1',
                  color: '#0d9488'
                },
                {
                  tab: 'observability',
                  title: 'Deploy & Go Live',
                  sub: 'On WhatsApp, website or via API',
                  icon: 'bi-rocket-takeoff',
                  bg: '#dcfce7',
                  color: '#16a34a'
                }
              ].map(step => (
                <div key={step.tab} className="col-lg-3 col-sm-6">
                  <div
                    className="card border rounded-4 p-3 shadow-sm bg-white h-100 d-flex flex-row align-items-center justify-content-between"
                    style={{ cursor: 'pointer' }}
                    onClick={() => openInStudio(selectedAgent || agents[0], step.tab)}
                  >
                    <div className="d-flex align-items-center gap-3">
                      <div
                        className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
                        style={{ width: 42, height: 42, background: step.bg, color: step.color }}
                      >
                        <i className={`bi ${step.icon} fs-5`}></i>
                      </div>
                      <div>
                        <div className="fw-bold small text-dark">{step.title}</div>
                        <div className="text-muted" style={{ fontSize: 12 }}>{step.sub}</div>
                      </div>
                    </div>
                    <i className="bi bi-arrow-right text-muted"></i>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          /* AGENT STUDIO WORKSPACE (8-LAYER CONFIGURATION & LIVE SANDBOX) */
          <div>
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
              <div className="d-flex align-items-center gap-3">
                <button
                  className="btn btn-white bg-white border rounded-pill px-3 btn-sm fw-semibold shadow-sm"
                  onClick={() => setStudioMode(false)}
                >
                  <i className="bi bi-arrow-left me-1"></i> Back to AI Agent Studio
                </button>
                <div>
                  <h5 className="fw-bold mb-0">{selectedAgent?.name}</h5>
                  <small className="text-muted">
                    Prompt v{selectedAgent?.active_prompt_version} • KB v{selectedAgent?.knowledge_version} • {selectedAgent?.model_tier}
                  </small>
                </div>
              </div>

              <div className="d-flex flex-wrap gap-2">
                {[
                  { id: 'sandbox', icon: 'bi-chat-dots', label: 'Playground' },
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
                      if (tab.id === 'observability' && selectedAgent) loadEvaluations(selectedAgent.id);
                    }}
                    className={`btn btn-sm rounded-pill px-3 fw-semibold ${
                      activeTab === tab.id ? 'text-white shadow-sm' : 'btn-white bg-white border text-secondary'
                    }`}
                    style={activeTab === tab.id ? { background: 'var(--brand-primary, #0066FF)' } : {}}
                  >
                    <i className={`bi ${tab.icon} me-1`}></i> {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {activeTab === 'sandbox' && (
              <div className="card border-0 shadow-sm rounded-4 overflow-hidden">
                <div className="p-3 text-white d-flex justify-content-between align-items-center" style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%))' }}>
                  <div className="d-flex align-items-center gap-2">
                    <i className="bi bi-shield-lock-fill fs-5"></i>
                    <div>
                      <div className="fw-bold">{selectedAgent?.name} — 8-Layer Playground</div>
                      <div className="small opacity-75">Prompt Injection Guard, Tenant RAG, Cache &amp; Model Router Active</div>
                    </div>
                  </div>
                  <span className="badge bg-white text-dark rounded-pill">Protected</span>
                </div>

                <div className="p-4" style={{ background: '#f8fafc', minHeight: 320, maxHeight: 420, overflowY: 'auto' }}>
                  {chatMessages.length === 0 ? (
                    <div className="text-center text-muted py-5">
                      Send a message to test RAG retrieval, prompt injection defense, or tool authorization.
                    </div>
                  ) : (
                    chatMessages.map((m, idx) => (
                      <div key={idx} className={`d-flex mb-3 ${m.role === 'user' ? 'justify-content-end' : 'justify-content-start'}`}>
                        <div
                          className={`p-3 rounded-4 shadow-sm ${
                            m.role === 'user'
                              ? 'text-white'
                              : m.blocked
                                ? 'bg-danger-subtle border border-danger text-dark'
                                : 'bg-white border text-dark'
                          }`}
                          style={{
                            maxWidth: '78%',
                            background: m.role === 'user' ? 'var(--brand-primary, #0066FF)' : undefined
                          }}
                        >
                          <div style={{ whiteSpace: 'pre-wrap' }}>{m.role === 'user' ? m.text : m.reply}</div>
                          {m.role === 'assistant' && (
                            <div className="mt-2 pt-2 border-top d-flex flex-wrap gap-2 small">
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
                    placeholder="Ask a question or test a prompt injection..."
                    value={chatInput}
                    onChange={e => setChatInput(e.target.value)}
                    disabled={sending}
                  />
                  <button
                    className="btn text-white rounded-pill px-4 fw-semibold"
                    style={{ background: 'var(--brand-primary, #0066FF)' }}
                    type="submit"
                    disabled={sending}
                  >
                    {sending ? 'Running...' : 'Send'}
                  </button>
                </form>
              </div>
            )}

            {activeTab === 'prompts' && (
              <div className="row g-4">
                <div className="col-lg-8">
                  <div className="card border-0 shadow-sm rounded-4 p-4 bg-white">
                    <h6 className="fw-bold mb-3">Layer 2: System Prompt Instructions Manager</h6>
                    <div className="row g-3">
                      <div className="col-md-6">
                        <label className="form-label small fw-semibold">Agent Identity</label>
                        <input className="form-control" value={promptSpec.agentIdentity} onChange={e => setPromptSpec({ ...promptSpec, agentIdentity: e.target.value })} />
                      </div>
                      <div className="col-md-6">
                        <label className="form-label small fw-semibold">Business Identity</label>
                        <input className="form-control" value={promptSpec.businessIdentity} onChange={e => setPromptSpec({ ...promptSpec, businessIdentity: e.target.value })} />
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
                      <div className="col-12 d-flex gap-2 mt-2">
                        <button className="btn btn-outline-secondary rounded-pill px-4" onClick={() => handleSavePrompt(false)}>
                          Save Draft Version
                        </button>
                        <button className="btn text-white rounded-pill px-4 fw-semibold" style={{ background: 'var(--brand-primary, #0066FF)' }} onClick={() => handleSavePrompt(true)}>
                          <i className="bi bi-shield-check me-1"></i> Run Security Eval &amp; Publish
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="col-lg-4">
                  <div className="card border-0 shadow-sm rounded-4 p-4 bg-white">
                    <h6 className="fw-bold mb-3">Prompt Version History</h6>
                    {promptHistory.length === 0 ? (
                      <p className="text-muted small">No saved prompt versions yet.</p>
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

            {activeTab === 'knowledge' && (
              <div className="card border-0 shadow-sm rounded-4 p-4 bg-white">
                <h6 className="fw-bold mb-1">Layer 3: Tenant &amp; Agent Scoped RAG Knowledge</h6>
                <p className="text-muted small mb-4">
                  Every vector search enforces <code>tenant_id</code> and <code>agent_id</code> filters. Website URLs are SSRF-validated.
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
                    <input className="form-control" placeholder="e.g. Pricing &amp; FAQ" value={sourceName} onChange={e => setSourceName(e.target.value)} required />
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
                    <button className="btn text-white rounded-pill px-4 fw-semibold" style={{ background: 'var(--brand-primary, #0066FF)' }} type="submit">
                      <i className="bi bi-cloud-upload me-1"></i> Index Knowledge &amp; Invalidate Cache
                    </button>
                  </div>
                </form>
              </div>
            )}

            {activeTab === 'tools' && (
              <div className="row g-4">
                <div className="col-lg-7">
                  <div className="card border-0 shadow-sm rounded-4 p-4 bg-white">
                    <h6 className="fw-bold mb-3">Layer 4: Registered MCP &amp; CRM Tools</h6>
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
                            <td><code style={{ color: 'var(--brand-primary, #0066FF)' }}>{t.name}</code></td>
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
                <div className="col-lg-5">
                  <div className="card border-0 shadow-sm rounded-4 p-4 bg-white">
                    <h6 className="fw-bold mb-3">Layer 5: User-Delegated OAuth Connections</h6>
                    {oauthConns.length === 0 ? (
                      <p className="text-muted small mb-0">
                        No user-delegated OAuth integrations connected yet. All tokens are AES-256-GCM encrypted at rest.
                      </p>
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

            {activeTab === 'observability' && (
              <div className="row g-4">
                <div className="col-lg-6">
                  <div className="card border-0 shadow-sm rounded-4 p-4 bg-white h-100">
                    <h6 className="fw-bold mb-3">Layer 8: Execution Traces &amp; Cache Telemetry</h6>
                    {observability ? (
                      <div className="row g-2">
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
                    ) : (
                      <p className="text-muted small">Observability metrics are available to Owner &amp; Admin roles.</p>
                    )}
                  </div>
                </div>

                <div className="col-lg-6">
                  <div className="card border-0 shadow-sm rounded-4 p-4 bg-white h-100">
                    <div className="d-flex justify-content-between align-items-center mb-3">
                      <h6 className="fw-bold mb-0">Automated Security Evaluations</h6>
                      <button className="btn btn-sm text-white rounded-pill px-3" style={{ background: 'var(--brand-primary, #0066FF)' }} onClick={handleRunEval}>
                        <i className="bi bi-play-fill me-1"></i> Run Security Suite
                      </button>
                    </div>
                    {evaluations.length === 0 ? (
                      <p className="text-muted small">Run the evaluation suite to verify injection, SSRF, RBAC &amp; prompt leak defense.</p>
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
        )}
      </div>

      {/* Create Agent Modal — Set up your AI Agent */}
      {showCreateModal && (
        <div className="modal d-block" style={{ background: 'rgba(15, 23, 42, 0.55)', overflowY: 'auto' }}>
          <div className="modal-dialog modal-dialog-centered modal-lg" style={{ maxWidth: 580 }}>
            <div className="modal-content border-0 shadow-lg rounded-4 overflow-hidden">
              {/* Top Modal Header */}
              <div className="modal-header bg-white border-bottom px-4 py-3 d-flex align-items-center justify-content-between">
                <div className="d-flex align-items-center gap-2">
                  <span
                    className="rounded-2 d-inline-flex align-items-center justify-content-center text-white"
                    style={{ width: 28, height: 28, background: 'var(--brand-primary, #0066FF)' }}
                  >
                    <i className="bi bi-chat-square-text-fill" style={{ fontSize: 13 }}></i>
                  </span>
                  <h6 className="modal-title fw-bold mb-0" style={{ color: '#0f172a' }}>
                    Set up your AI Agent
                  </h6>
                </div>
                <button type="button" className="btn-close" onClick={() => setShowCreateModal(false)}></button>
              </div>

              <form onSubmit={handleCreateAgent}>
                <div className="modal-body px-4 py-4" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
                  {/* Centered Icon & Title */}
                  <div className="text-center mb-4">
                    <div
                      className="rounded-3 d-inline-flex align-items-center justify-content-center mb-3"
                      style={{
                        width: 48,
                        height: 48,
                        background: 'var(--brand-tint, #EFF6FF)',
                        color: 'var(--brand-primary, #0066FF)',
                        border: '1px solid #DBEAFE'
                      }}
                    >
                      <i className="bi bi-globe fs-4"></i>
                    </div>
                    <h4 className="fw-bold mb-1" style={{ color: '#0f172a' }}>Let's build your agent</h4>
                    <p className="text-muted small mb-0">
                      Describe it in your own words, give us your website, or both.
                    </p>
                  </div>

                  {/* Describe your agent */}
                  <div className="mb-3">
                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <label className="form-label small fw-bold mb-0 text-dark">Describe your agent</label>
                      {/* Hold to talk button commented out for now
                      <button
                        type="button"
                        onMouseDown={startVoiceInput}
                        onMouseUp={stopVoiceInput}
                        onMouseLeave={() => { if (isListening) stopVoiceInput(); }}
                        onTouchStart={(e) => { e.preventDefault(); startVoiceInput(); }}
                        onTouchEnd={(e) => { e.preventDefault(); stopVoiceInput(); }}
                        title="Hold to speak or press Ctrl+Shift+Space"
                        className="btn btn-sm rounded-pill px-2 py-1 fw-semibold border-0"
                        style={{
                          background: isListening ? '#FEE2E2' : 'var(--brand-tint, #EFF6FF)',
                          color: isListening ? '#DC2626' : 'var(--brand-primary, #0066FF)',
                          fontSize: 11
                        }}
                      >
                        <i className={`bi ${isListening ? 'bi-record-circle-fill' : 'bi-mic-fill'} me-1`}></i>
                        {isListening ? 'Listening... Release to stop' : 'Hold to talk'}
                      </button>
                      */}
                    </div>
                    {voiceError && (
                      <div className="text-danger small mb-1" style={{ fontSize: 11.5 }}>
                        <i className="bi bi-exclamation-circle me-1"></i>{voiceError}
                      </div>
                    )}
                    <textarea
                      className="form-control rounded-3"
                      rows={3}
                      placeholder="e.g. We're Glow Studio, a salon in Pune for haircuts, colour and bridal makeup. The agent should answer prices, book appointments, and hand bridal enquiries to our team. Keep replies short and friendly."
                      value={createForm.description}
                      onChange={e => setCreateForm({ ...createForm, description: e.target.value })}
                    />
                    <div className="form-text" style={{ fontSize: 11.5 }}>
                      What you sell, who you serve, and what the agent should do. Without a website, this becomes its first knowledge page.
                    </div>
                  </div>

                  {/* Website */}
                  <div className="mb-3">
                    <label className="form-label small fw-bold text-dark mb-1">
                      Website <span className="text-danger">*</span>
                    </label>
                    <input
                      type="url"
                      className="form-control rounded-3"
                      placeholder="https://yourstore.com"
                      value={createForm.website}
                      onChange={e => setCreateForm({ ...createForm, website: e.target.value })}
                    />
                    <div className="form-text" style={{ fontSize: 11.5 }}>
                      We'll crawl this to build your agent's knowledge (SSRF-protected).
                    </div>
                  </div>

                  {/* Business type */}
                  <div className="mb-3">
                    <label className="form-label small fw-bold text-dark mb-1">Business type</label>
                    <select
                      className="form-select rounded-3 bg-light"
                      value={createForm.businessType}
                      onChange={e => setCreateForm({ ...createForm, businessType: e.target.value })}
                    >
                      {BUSINESS_TYPES.map(bt => (
                        <option key={bt} value={bt}>{bt}</option>
                      ))}
                    </select>
                    <div className="form-text" style={{ fontSize: 11.5 }}>
                      {createForm.businessType === 'E-commerce'
                        ? 'Your agent can recommend products and take payment with a checkout link.'
                        : `Configured with tailored workflows and guardrails for ${createForm.businessType}.`}
                    </div>
                  </div>

                  {/* Anything special it should know? */}
                  <div className="mb-3">
                    <label className="form-label small fw-bold text-dark mb-1">Anything special it should know?</label>
                    <textarea
                      className="form-control rounded-3"
                      rows={2}
                      placeholder="Optional instructions — e.g. Never promise same-day delivery. Always mention the festive 15% off above ₹1,000."
                      value={createForm.specialInstructions}
                      onChange={e => setCreateForm({ ...createForm, specialInstructions: e.target.value })}
                    />
                  </div>

                  {/* Agent / business name */}
                  <div className="mb-3">
                    <label className="form-label small fw-bold text-dark mb-1">Agent / business name</label>
                    <input
                      type="text"
                      className="form-control rounded-3"
                      placeholder="How the agent introduces itself"
                      value={createForm.agentName}
                      onChange={e => setCreateForm({ ...createForm, agentName: e.target.value })}
                    />
                  </div>

                  {/* Greeting message */}
                  <div className="mb-1">
                    <label className="form-label small fw-bold text-dark mb-1">Greeting message</label>
                    <input
                      type="text"
                      className="form-control rounded-3"
                      placeholder="Sent word-for-word as the first message (optional)"
                      value={createForm.greetingMessage}
                      onChange={e => setCreateForm({ ...createForm, greetingMessage: e.target.value })}
                    />
                  </div>
                </div>

                {/* Sticky Footer */}
                <div className="modal-footer bg-white border-top px-4 py-3 d-flex justify-content-end gap-2">
                  <button
                    type="button"
                    className="btn btn-light rounded-3 px-3"
                    onClick={() => setShowCreateModal(false)}
                    disabled={creatingAgent}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn text-white rounded-3 px-4 fw-semibold shadow-sm"
                    style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%))', border: 'none' }}
                    disabled={creatingAgent}
                  >
                    <i className="bi bi-stars me-2"></i>
                    {creatingAgent ? 'Creating...' : 'Create agent'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* How it Works / Documentation Modal */}
      {showGuideModal && (
        <div className="modal d-block" style={{ background: 'rgba(15, 23, 42, 0.5)' }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow rounded-4">
              <div className="modal-header border-0">
                <h5 className="modal-title fw-bold">
                  {showGuideModal === 'how' ? 'How AI Agent Studio Works' : '8-Layer Architecture Documentation'}
                </h5>
                <button className="btn-close" onClick={() => setShowGuideModal('')}></button>
              </div>
              <div className="modal-body pt-0 small text-secondary">
                <ol className="ps-3 mb-0 d-flex flex-column gap-2">
                  <li><strong>API Gateway &amp; Rate Limiting:</strong> Zod validation, request IDs &amp; Redis rate limits.</li>
                  <li><strong>System Prompts:</strong> Versioned instructions isolated from untrusted knowledge.</li>
                  <li><strong>RAG Knowledge:</strong> Tenant &amp; Agent scoped vector search with SSRF-safe URLs.</li>
                  <li><strong>MCP Tools &amp; RBAC:</strong> Permission-checked CRM/WhatsApp tools with confirmation gates.</li>
                  <li><strong>Guardrails &amp; Evals:</strong> Prompt injection blocking &amp; automated publish gates.</li>
                </ol>
              </div>
              <div className="modal-footer border-0">
                <button className="btn text-white rounded-pill px-4" style={{ background: 'var(--brand-primary, #0066FF)' }} onClick={() => setShowGuideModal('')}>Got it</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
