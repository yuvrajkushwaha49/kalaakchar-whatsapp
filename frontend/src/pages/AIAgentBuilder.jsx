import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';

export default function AIAgentBuilder() {
  const navigate = useNavigate();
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
  const [knowledgeSources, setKnowledgeSources] = useState([]);
  const [activeStudioSection, setActiveStudioSection] = useState('profile');
  const [knowledgeInputMode, setKnowledgeInputMode] = useState(''); // '' | 'crawl' | 'paste'
  const [showTestChatModal, setShowTestChatModal] = useState(false);
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [lastSavedText, setLastSavedText] = useState('All changes saved');
  const [enabledSkills, setEnabledSkills] = useState({
    faq_support: true,
    human_handoff: true,
    lead_qualification: false,
    callback_booking: false
  });
  const [responseLength, setResponseLength] = useState('medium');
  const [agentWebsite, setAgentWebsite] = useState('');
  const [greetingMsg, setGreetingMsg] = useState('');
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
    agentIdentity: "Priya (Sales Ma'am)",
    businessIdentity: '',
    personality: 'Warm, polite, confident Indian Sales Ma\'am — addresses customers respectfully ("Ji", "Sir/Ma\'am"), explains product benefits clearly, and gently guides them to book a demo or callback.',
    tone: 'friendly',
    language: 'auto (Hindi, English, Hinglish)',
    businessRules: 'Answer strictly from verified knowledge sources. Talk like a polite, helpful Sales Ma\'am — greet warmly, understand customer needs, and offer a callback or demo.',
    fallbackBehavior: 'Politely say you are checking with the senior team and offer a quick callback.',
    handoffInstructions: 'Use handoff_to_human when user requests a human agent or callback.'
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

  function openInStudio(agent, section = 'profile') {
    const target = agent || selectedAgent || agents[0];
    if (!target) {
      setShowCreateModal(true);
      return;
    }
    setSelectedAgent(target);
    setActiveStudioSection(section);
    setStudioMode(true);
    setChatMessages([]);
    loadPromptHistory(target.id);
    loadKnowledgeSources(target.id);
    loadEvaluations(target.id);
  }

  async function loadKnowledgeSources(agentId) {
    if (!agentId) return;
    try {
      const res = await api.get(`/agents/${agentId}/knowledge`);
      setKnowledgeSources(res.data?.data || []);
    } catch {
      setKnowledgeSources([]);
    }
  }

  async function handleDeleteKnowledge(sourceId) {
    if (!selectedAgent) return;
    try {
      await api.delete(`/agents/${selectedAgent.id}/knowledge/${sourceId}`);
      setKnowledgeSources(prev => prev.filter(s => s.id !== sourceId));
      setFeedback({ type: 'success', text: 'Knowledge source removed.' });
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.error?.message || 'Failed to delete knowledge source' });
    }
  }

  async function handleUploadKnowledgeFile(file) {
    if (!file || !selectedAgent) return;
    try {
      const text = await file.text();
      await api.post(`/agents/${selectedAgent.id}/knowledge`, {
        sourceType: 'file',
        sourceName: file.name,
        content: text.slice(0, 95000),
        mimeType: file.type || 'text/plain'
      });
      setFeedback({ type: 'success', text: `File "${file.name}" uploaded & indexed.` });
      loadKnowledgeSources(selectedAgent.id);
      loadInitial();
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.error?.message || 'File upload failed' });
    }
  }

  function scrollToSection(sectionId) {
    setActiveStudioSection(sectionId);
    const el = document.getElementById(`studio-sec-${sectionId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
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
    setSavingPrompt(true);
    try {
      const enrichedSpec = {
        ...promptSpec,
        personality: `${promptSpec.personality || ''} (Response length: ${responseLength})${greetingMsg ? ` | Greeting: "${greetingMsg}"` : ''}`.trim(),
        allowedActions: Object.entries(enabledSkills)
          .filter(([, on]) => on)
          .map(([k]) => k)
      };
      const res = await api.post(`/agents/${selectedAgent.id}/prompts`, {
        publish,
        promptSpec: enrichedSpec
      });
      setLastSavedText('All changes saved');
      setFeedback({
        type: 'success',
        text: publish
          ? `Prompt v${res.data?.data?.version} verified & published!`
          : `All changes saved (v${res.data?.data?.version}).`
      });
      loadInitial();
      loadPromptHistory(selectedAgent.id);
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.error?.message || 'Failed to save prompt version'
      });
    } finally {
      setSavingPrompt(false);
    }
  }

  async function handleIngestKnowledge(e) {
    e.preventDefault();
    if (!selectedAgent) return;
    try {
      await api.post(`/agents/${selectedAgent.id}/knowledge`, {
        sourceType,
        sourceName: sourceName || (sourceType === 'url' ? sourceUri : 'Pasted Knowledge'),
        sourceUri: sourceType === 'url' ? sourceUri : null,
        content: sourceContent
      });
      setSourceName('');
      setSourceUri('');
      setSourceContent('');
      setKnowledgeInputMode('');
      setFeedback({ type: 'success', text: 'Knowledge source added & indexed.' });
      loadKnowledgeSources(selectedAgent.id);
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

      <div className="p-4" style={{ maxWidth: 1320, margin: '0 auto' }}>
        {feedback.text && (
          <div className={`alert alert-${feedback.type || 'info'} border-0 shadow-sm rounded-3 d-flex justify-content-between align-items-center mb-4`}>
            <span><i className="bi bi-info-circle me-2"></i>{feedback.text}</span>
            <button className="btn-close btn-sm" onClick={() => setFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        {!studioMode ? (
          <>
            {/* SCREENSHOT 1: CHAT AGENT SETUP CARD */}
            <div className="bg-white rounded-4 p-4 mb-4" style={{ border: '1px solid #E2E8F0', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)', maxWidth: 680 }}>
              <div className="d-flex align-items-start gap-3 mb-3">
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center text-white flex-shrink-0"
                  style={{
                    width: 44,
                    height: 44,
                    background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))'
                  }}
                >
                  <i className="bi bi-chat-left-text-fill fs-5"></i>
                </div>
                <div>
                  <h5 className="fw-bold mb-0" style={{ color: '#0F172A' }}>Chat agent</h5>
                  <p className="text-muted small mb-0">Answers sales, support &amp; product questions</p>
                </div>
              </div>

              <p className="text-secondary mb-4" style={{ fontSize: 14, lineHeight: 1.55 }}>
                One agent across every conversation — greets, recommends, answers and qualifies using your business brief and connected tools.
              </p>

              <div className="d-flex flex-wrap gap-2">
                <button
                  className="btn border-0 rounded-3 px-3 py-2 fw-semibold text-white d-inline-flex align-items-center gap-2"
                  style={{
                    fontSize: 13.5,
                    background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))',
                    boxShadow: '0 4px 12px rgba(0, 102, 255, 0.25)'
                  }}
                  onClick={() => (agents.length > 0 ? openInStudio(selectedAgent || agents[0], 'profile') : setShowCreateModal(true))}
                >
                  <i className="bi bi-stars"></i>
                  <span>{agents.length > 0 ? 'Set up' : 'Set up'}</span>
                </button>
                <button
                  className="btn bg-white rounded-3 px-3 py-2 fw-semibold d-inline-flex align-items-center gap-2"
                  style={{ fontSize: 13.5, color: '#00A844', border: '1px solid #A7F3D0' }}
                  onClick={() => navigate('/billing')}
                >
                  <i className="bi bi-credit-card"></i>
                  <span>Manage AI messages plan</span>
                </button>
                {agents.length > 0 && (
                  <button
                    className="btn btn-light border rounded-3 px-3 py-2 fw-semibold ms-auto"
                    style={{ fontSize: 13.5, color: '#334155' }}
                    onClick={() => setShowCreateModal(true)}
                  >
                    <i className="bi bi-plus-lg me-1"></i> New Agent
                  </button>
                )}
              </div>
            </div>

            {/* EXISTING AGENTS LIST */}
            {agents.length > 0 && (
              <div className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0', boxShadow: '0 1px 4px rgba(15, 23, 42, 0.03)' }}>
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
                  <h6 className="fw-bold mb-0 text-dark">Your AI Agents ({filteredAgents.length})</h6>
                  <div className="input-group input-group-sm" style={{ maxWidth: 240 }}>
                    <span className="input-group-text bg-light border-end-0 text-muted">
                      <i className="bi bi-search"></i>
                    </span>
                    <input
                      type="text"
                      className="form-control bg-light border-start-0"
                      placeholder="Search agents..."
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                    />
                  </div>
                </div>

                <div className="row g-3">
                  {filteredAgents.map(agent => {
                    const isPub = agent.status === 'published';
                    return (
                      <div key={agent.id} className="col-lg-4 col-md-6">
                        <div className="rounded-4 p-3 h-100 bg-white d-flex flex-column" style={{ border: '1px solid #E2E8F0' }}>
                          <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                            <div className="d-flex gap-2 align-items-center min-w-0">
                              <div className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0" style={{ width: 38, height: 38, background: '#ECFDF5', color: '#00A844' }}>
                                <i className="bi bi-chat-left-text-fill"></i>
                              </div>
                              <div className="min-w-0">
                                <div className="fw-bold text-dark text-truncate" style={{ fontSize: 14 }}>{agent.name}</div>
                                <div className="text-muted text-truncate" style={{ fontSize: 12 }}>{agent.description || agent.slug}</div>
                              </div>
                            </div>
                            <span
                              className="badge rounded-pill px-2 py-1 flex-shrink-0"
                              style={{ fontSize: 11, background: isPub ? '#ECFDF5' : '#F1F5F9', color: isPub ? '#059669' : '#64748B' }}
                            >
                              {isPub ? 'AI on' : 'Draft'}
                            </span>
                          </div>
                          <div className="d-flex justify-content-between text-muted small pt-2 mb-3 border-top" style={{ borderColor: '#F1F5F9' }}>
                            <span>Prompt v{agent.active_prompt_version} • KB v{agent.knowledge_version}</span>
                            <span>{formatCreatedDate(agent.created_at)}</span>
                          </div>
                          <button
                            className="btn w-100 mt-auto fw-semibold rounded-3 py-2"
                            style={{ background: '#ECFDF5', color: '#00A844', border: '1px solid #A7F3D0', fontSize: 13 }}
                            onClick={() => openInStudio(agent, 'profile')}
                          >
                            Configure Agent <i className="bi bi-arrow-right ms-1"></i>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        ) : (
          /* AGENT STUDIO WORKSPACE — SCREENSHOTS 2-5 LAYOUT (Pragati AI BLUE THEME) */
          <div>
            {/* Top Sticky Header Bar */}
            <div className="bg-white rounded-4 px-4 py-3 mb-3 d-flex flex-wrap justify-content-between align-items-center gap-3" style={{ border: '1px solid #E2E8F0' }}>
              <div className="d-flex align-items-center gap-3">
                <button
                  type="button"
                  className="btn btn-light border rounded-3 btn-sm px-2 py-1"
                  onClick={() => setStudioMode(false)}
                  title="Back"
                >
                  <i className="bi bi-arrow-left"></i>
                </button>
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center text-white flex-shrink-0"
                  style={{ width: 38, height: 38, background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))' }}
                >
                  <i className="bi bi-chat-left-text-fill"></i>
                </div>
                <div>
                  <div className="d-flex align-items-center gap-2">
                    <span className="fw-bold text-dark" style={{ fontSize: 15 }}>{selectedAgent?.name || 'Chat agent'}</span>
                    <i className="bi bi-pencil text-muted" style={{ fontSize: 12 }}></i>
                  </div>
                  <div className="text-success d-flex align-items-center gap-1" style={{ fontSize: 11.5 }}>
                    <i className="bi bi-cloud-check-fill"></i>
                    <span>{savingPrompt ? 'Saving...' : lastSavedText}</span>
                  </div>
                </div>
              </div>

              <div className="d-flex flex-wrap align-items-center gap-2">
                <span
                  className="badge rounded-pill px-3 py-2 d-inline-flex align-items-center gap-2"
                  style={{
                    background: selectedAgent?.status === 'published' ? '#ECFDF5' : '#ECFDF5',
                    color: selectedAgent?.status === 'published' ? '#059669' : '#00A844',
                    border: `1px solid ${selectedAgent?.status === 'published' ? '#A7F3D0' : '#A7F3D0'}`,
                    fontSize: 12
                  }}
                >
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: selectedAgent?.status === 'published' ? '#10B981' : '#00A844', display: 'inline-block' }}></span>
                  {selectedAgent?.status === 'published' ? 'AI on' : 'Draft'}
                </span>
                <button
                  type="button"
                  className="btn btn-white bg-white border rounded-3 btn-sm px-3 fw-semibold"
                  style={{ color: '#00A844', borderColor: '#A7F3D0' }}
                  onClick={() => setShowTestChatModal(true)}
                >
                  <i className="bi bi-chat-dots me-1"></i> Test Chat
                </button>
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm rounded-3 px-3 fw-semibold"
                  onClick={() => handleSavePrompt(false)}
                  disabled={savingPrompt}
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  className="btn border-0 btn-sm rounded-3 px-3 fw-semibold text-white"
                  style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))' }}
                  onClick={() => handleSavePrompt(true)}
                  disabled={savingPrompt}
                >
                  <i className="bi bi-check2-circle me-1"></i> Go Live
                </button>
              </div>
            </div>

            {/* Readiness Strip (READY TO GO LIVE) */}
            <div className="bg-white rounded-3 px-4 py-2 mb-4 d-flex flex-wrap align-items-center gap-4 small" style={{ border: '1px solid #E2E8F0' }}>
              <span className="fw-bold text-muted" style={{ fontSize: 11, letterSpacing: '0.04em' }}>READY TO GO LIVE</span>
              <span className={`d-inline-flex align-items-center gap-1 ${promptSpec.businessIdentity ? 'text-success fw-semibold' : 'text-muted'}`}>
                <i className={`bi ${promptSpec.businessIdentity ? 'bi-check-circle-fill' : 'bi-circle'}`}></i> Business profile
              </span>
              <span className={`d-inline-flex align-items-center gap-1 ${knowledgeSources.length > 0 ? 'text-success fw-semibold' : 'text-muted'}`}>
                <i className={`bi ${knowledgeSources.length > 0 ? 'bi-check-circle-fill' : 'bi-circle'}`}></i> Knowledge added
              </span>
              <span className={`d-inline-flex align-items-center gap-1 ${Object.values(enabledSkills).some(Boolean) ? 'text-success fw-semibold' : 'text-muted'}`}>
                <i className={`bi ${Object.values(enabledSkills).some(Boolean) ? 'bi-check-circle-fill' : 'bi-circle'}`}></i> Skills configured
              </span>
            </div>

            {/* Two-Column Body: Left Sticky Anchor Nav + Right Stacked Cards */}
            <div className="row g-4 align-items-start">
              {/* Left Sidebar: ON THIS PAGE */}
              <div className="col-lg-3" style={{ position: 'sticky', top: 20 }}>
                <div className="px-2 mb-2 fw-bold text-muted" style={{ fontSize: 11, letterSpacing: '0.05em' }}>
                  ON THIS PAGE
                </div>
                <div className="d-flex flex-column gap-1">
                  {[
                    { id: 'profile', label: 'Business Profile' },
                    { id: 'voice', label: 'Voice' },
                    { id: 'skills', label: 'Skills' },
                    { id: 'knowledge', label: 'Knowledge' },
                    { id: 'actions', label: 'Actions' },
                    { id: 'settings', label: 'Settings' }
                  ].map(nav => {
                    const isActive = activeStudioSection === nav.id;
                    return (
                      <button
                        key={nav.id}
                        type="button"
                        onClick={() => scrollToSection(nav.id)}
                        className="btn text-start rounded-3 px-3 py-2 fw-semibold"
                        style={{
                          fontSize: 13.5,
                          background: isActive ? '#FFFFFF' : 'transparent',
                          color: isActive ? '#00A844' : '#64748B',
                          border: isActive ? '1px solid #E2E8F0' : '1px solid transparent',
                          borderLeft: isActive ? '3px solid #00A844' : '3px solid transparent',
                          boxShadow: isActive ? '0 1px 4px rgba(15, 23, 42, 0.05)' : 'none'
                        }}
                      >
                        {nav.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right Stacked Section Cards */}
              <div className="col-lg-9 d-flex flex-column gap-4">
                {/* 1. BUSINESS PROFILE */}
                <div id="studio-sec-profile" className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0' }}>
                  <div className="d-flex align-items-center gap-3 mb-4">
                    <div className="rounded-3 d-flex align-items-center justify-content-center" style={{ width: 38, height: 38, background: '#ECFDF5', color: '#00A844' }}>
                      <i className="bi bi-shop fs-5"></i>
                    </div>
                    <div>
                      <h6 className="fw-bold mb-0" style={{ color: '#0F172A' }}>Business Profile</h6>
                      <div className="text-muted small">Who your agent represents — generated from your site, fully editable.</div>
                    </div>
                  </div>

                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">Website</label>
                    <div className="d-flex flex-wrap gap-2">
                      <div className="input-group flex-grow-1" style={{ maxWidth: 420 }}>
                        <span className="input-group-text bg-light text-muted"><i className="bi bi-globe"></i></span>
                        <input
                          type="url"
                          className="form-control"
                          placeholder="https://yourwebsite.com"
                          value={agentWebsite}
                          onChange={e => setAgentWebsite(e.target.value)}
                        />
                      </div>
                      <button
                        type="button"
                        className="btn bg-white rounded-3 px-3 fw-semibold"
                        style={{ color: '#00A844', border: '1px solid #A7F3D0', fontSize: 13 }}
                        onClick={() => {
                          if (!agentWebsite.trim()) {
                            setFeedback({ type: 'warning', text: 'Enter a website URL first to crawl & regenerate.' });
                            return;
                          }
                          setSourceType('url');
                          setSourceName(agentWebsite.replace(/^https?:\/\//i, '').split('/')[0]);
                          setSourceUri(agentWebsite.trim());
                          scrollToSection('knowledge');
                          setKnowledgeInputMode('crawl');
                        }}
                      >
                        <i className="bi bi-arrow-clockwise me-1"></i> Regenerate from site
                      </button>
                    </div>
                  </div>

                  <div className="row g-3 mb-3">
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold text-dark">Agent / business name</label>
                      <input
                        className="form-control"
                        placeholder="e.g. Maitri Shopping Assistant"
                        value={promptSpec.agentIdentity}
                        onChange={e => setPromptSpec({ ...promptSpec, agentIdentity: e.target.value })}
                      />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold text-dark">Greeting message</label>
                      <input
                        className="form-control"
                        placeholder="Hi! Welcome to our store. How can I help?"
                        value={greetingMsg}
                        onChange={e => setGreetingMsg(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">What the business does</label>
                    <textarea
                      className="form-control"
                      rows={3}
                      placeholder="Describe your products, services, and customers..."
                      value={promptSpec.businessIdentity}
                      onChange={e => setPromptSpec({ ...promptSpec, businessIdentity: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className="form-label small fw-semibold text-dark">Ground rules</label>
                    <textarea
                      className="form-control"
                      rows={2}
                      placeholder="Rules your agent must always follow — e.g. Never promise same-day delivery."
                      value={promptSpec.businessRules}
                      onChange={e => setPromptSpec({ ...promptSpec, businessRules: e.target.value })}
                    />
                  </div>
                </div>

                {/* 2. VOICE */}
                <div id="studio-sec-voice" className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0' }}>
                  <div className="d-flex align-items-center gap-3 mb-4">
                    <div className="rounded-3 d-flex align-items-center justify-content-center" style={{ width: 38, height: 38, background: '#ECFDF5', color: '#00A844' }}>
                      <i className="bi bi-soundwave fs-5"></i>
                    </div>
                    <div>
                      <h6 className="fw-bold mb-0" style={{ color: '#0F172A' }}>Voice</h6>
                      <div className="text-muted small">How your agent sounds.</div>
                    </div>
                  </div>

                  <div className="row g-2 mb-3">
                    {[
                      { key: 'friendly', icon: 'bi-emoji-smile', title: 'Friendly', desc: "Warm, upbeat, uses the customer's name." },
                      { key: 'professional', icon: 'bi-briefcase', title: 'Professional', desc: 'Polished and concise. Minimal slang.' },
                      { key: 'concise', icon: 'bi-lightning', title: 'Concise', desc: 'Short, to the point, action-first.' },
                      { key: 'playful', icon: 'bi-stars', title: 'Playful', desc: 'Light, a little cheeky, the odd emoji.' }
                    ].map(t => {
                      const active = promptSpec.tone?.toLowerCase() === t.key;
                      return (
                        <div key={t.key} className="col-md-3 col-sm-6">
                          <div
                            onClick={() => setPromptSpec({ ...promptSpec, tone: t.key })}
                            className="p-3 rounded-3 h-100 position-relative"
                            style={{
                              cursor: 'pointer',
                              background: active ? '#ECFDF5' : '#FFFFFF',
                              border: active ? '1.5px solid #00A844' : '1px solid #E2E8F0'
                            }}
                          >
                            <div className="d-flex justify-content-between align-items-center mb-2">
                              <i className={`bi ${t.icon}`} style={{ color: active ? '#00A844' : '#64748B' }}></i>
                              {active && <i className="bi bi-check-circle-fill" style={{ color: '#00A844', fontSize: 14 }}></i>}
                            </div>
                            <div className="fw-bold small text-dark">{t.title}</div>
                            <div className="text-muted" style={{ fontSize: 11.5 }}>{t.desc}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">Refine the voice (optional)</label>
                    <textarea
                      className="form-control"
                      rows={2}
                      placeholder="e.g. Always greet by first name, keep replies under two sentences, never use exclamation marks."
                      value={promptSpec.personality}
                      onChange={e => setPromptSpec({ ...promptSpec, personality: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className="form-label small fw-semibold text-dark">Response length</label>
                    <div className="row g-2">
                      {[
                        { key: 'short', title: 'Short', desc: 'A line or two.' },
                        { key: 'medium', title: 'Medium', desc: 'Balanced replies.' },
                        { key: 'long', title: 'Long', desc: 'Thorough when it helps.' }
                      ].map(len => {
                        const active = responseLength === len.key;
                        return (
                          <div key={len.key} className="col-md-4">
                            <div
                              onClick={() => setResponseLength(len.key)}
                              className="p-3 rounded-3 d-flex justify-content-between align-items-start"
                              style={{
                                cursor: 'pointer',
                                background: active ? '#ECFDF5' : '#FFFFFF',
                                border: active ? '1.5px solid #00A844' : '1px solid #E2E8F0'
                              }}
                            >
                              <div>
                                <div className="fw-bold small text-dark">{len.title}</div>
                                <div className="text-muted" style={{ fontSize: 11.5 }}>{len.desc}</div>
                              </div>
                              {active && <i className="bi bi-check-circle-fill" style={{ color: '#00A844', fontSize: 14 }}></i>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* 3. SKILLS */}
                <div id="studio-sec-skills" className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0' }}>
                  <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                    <div className="d-flex align-items-center gap-3">
                      <div className="rounded-3 d-flex align-items-center justify-content-center" style={{ width: 38, height: 38, background: '#ECFDF5', color: '#00A844' }}>
                        <i className="bi bi-lightning-charge-fill fs-5"></i>
                      </div>
                      <div>
                        <h6 className="fw-bold mb-0" style={{ color: '#0F172A' }}>Skills</h6>
                        <div className="text-muted small">What your agent can do. Toggle one on to edit it inline.</div>
                      </div>
                    </div>
                    <div className="d-flex align-items-center gap-2">
                      <span className="badge rounded-pill px-2 py-1" style={{ background: '#ECFDF5', color: '#00A844' }}>
                        {Object.values(enabledSkills).filter(Boolean).length} enabled
                      </span>
                    </div>
                  </div>

                  <div className="d-flex flex-column gap-2">
                    {[
                      {
                        key: 'faq_support',
                        title: 'FAQ / Support',
                        desc: "Answers general questions about the business — products, pricing, policies, hours and services from your knowledge."
                      },
                      {
                        key: 'human_handoff',
                        title: 'Human Handoff',
                        desc: 'Transfers conversation cleanly to a human agent when the customer explicitly asks or needs urgent support.'
                      },
                      {
                        key: 'lead_qualification',
                        title: 'Lead Qualification',
                        desc: 'Collects customer name, city and requirement and saves qualified leads directly to your CRM.'
                      },
                      {
                        key: 'callback_booking',
                        title: 'Callback Booking',
                        desc: 'Offers to schedule a callback request when the customer wants to speak with your team.'
                      }
                    ].map(sk => {
                      const on = Boolean(enabledSkills[sk.key]);
                      return (
                        <div
                          key={sk.key}
                          className="p-3 rounded-3 d-flex align-items-start justify-content-between gap-3"
                          style={{ border: '1px solid #E2E8F0', background: on ? '#FAFCFF' : '#FFFFFF' }}
                        >
                          <div className="d-flex gap-3 align-items-start">
                            <div className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0" style={{ width: 34, height: 34, background: '#ECFDF5', color: '#00A844' }}>
                              <i className="bi bi-lightning-fill"></i>
                            </div>
                            <div>
                              <div className="fw-bold small text-dark">{sk.title}</div>
                              <div className="text-muted" style={{ fontSize: 12.5 }}>{sk.desc}</div>
                            </div>
                          </div>
                          <div className="form-check form-switch m-0">
                            <input
                              className="form-check-input"
                              type="checkbox"
                              style={{ cursor: 'pointer', width: 38, height: 20 }}
                              checked={on}
                              onChange={e => setEnabledSkills({ ...enabledSkills, [sk.key]: e.target.checked })}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 4. KNOWLEDGE */}
                <div id="studio-sec-knowledge" className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0' }}>
                  <div className="d-flex align-items-center gap-3 mb-3">
                    <div className="rounded-3 d-flex align-items-center justify-content-center" style={{ width: 38, height: 38, background: '#ECFDF5', color: '#00A844' }}>
                      <i className="bi bi-book-half fs-5"></i>
                    </div>
                    <div>
                      <h6 className="fw-bold mb-0" style={{ color: '#0F172A' }}>Knowledge</h6>
                      <div className="text-muted small">The shared corpus your agent answers from.</div>
                    </div>
                  </div>

                  {/* 3 Action Buttons: Crawl a page | Upload files | Paste text */}
                  <div className="row g-2 mb-2">
                    <div className="col-md-4">
                      <button
                        type="button"
                        className="btn w-100 rounded-3 py-2 fw-semibold"
                        style={{
                          fontSize: 13,
                          background: knowledgeInputMode === 'crawl' ? '#ECFDF5' : '#FFFFFF',
                          color: '#00A844',
                          border: '1px solid #A7F3D0'
                        }}
                        onClick={() => {
                          setSourceType('url');
                          setKnowledgeInputMode(knowledgeInputMode === 'crawl' ? '' : 'crawl');
                        }}
                      >
                        <i className="bi bi-globe me-2"></i> Crawl a page
                      </button>
                    </div>
                    <div className="col-md-4">
                      <label
                        className="btn w-100 rounded-3 py-2 fw-semibold mb-0"
                        style={{ fontSize: 13, background: '#FFFFFF', color: '#00A844', border: '1px solid #A7F3D0', cursor: 'pointer' }}
                      >
                        <i className="bi bi-file-earmark-arrow-up me-2"></i> Upload files
                        <input
                          type="file"
                          accept=".txt,.md,.csv,.json,.pdf"
                          hidden
                          onChange={e => handleUploadKnowledgeFile(e.target.files?.[0])}
                        />
                      </label>
                    </div>
                    <div className="col-md-4">
                      <button
                        type="button"
                        className="btn w-100 rounded-3 py-2 fw-semibold"
                        style={{
                          fontSize: 13,
                          background: knowledgeInputMode === 'paste' ? '#ECFDF5' : '#FFFFFF',
                          color: '#00A844',
                          border: '1px solid #A7F3D0'
                        }}
                        onClick={() => {
                          setSourceType('text');
                          setKnowledgeInputMode(knowledgeInputMode === 'paste' ? '' : 'paste');
                        }}
                      >
                        <i className="bi bi-clipboard me-2"></i> Paste text
                      </button>
                    </div>
                  </div>
                  <div className="text-muted mb-3" style={{ fontSize: 11.5 }}>
                    Files: PDF, MD, TXT, CSV, JSON • up to 50 MB each
                  </div>

                  {/* Inline Crawl / Paste Form */}
                  {knowledgeInputMode && (
                    <form onSubmit={handleIngestKnowledge} className="p-3 rounded-3 mb-3" style={{ background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                      <div className="row g-2">
                        <div className="col-md-5">
                          <input
                            className="form-control form-control-sm"
                            placeholder="Source Title (e.g. Pricing FAQ)"
                            value={sourceName}
                            onChange={e => setSourceName(e.target.value)}
                            required
                          />
                        </div>
                        {knowledgeInputMode === 'crawl' && (
                          <div className="col-md-7">
                            <input
                              type="url"
                              className="form-control form-control-sm"
                              placeholder="https://yourwebsite.com/pricing"
                              value={sourceUri}
                              onChange={e => setSourceUri(e.target.value)}
                              required
                            />
                          </div>
                        )}
                        {knowledgeInputMode === 'paste' && (
                          <div className="col-12">
                            <textarea
                              className="form-control form-control-sm"
                              rows={3}
                              placeholder="Paste your FAQs, product details, or policies..."
                              value={sourceContent}
                              onChange={e => setSourceContent(e.target.value)}
                              required
                            />
                          </div>
                        )}
                        <div className="col-12 d-flex justify-content-end gap-2">
                          <button type="button" className="btn btn-sm btn-light" onClick={() => setKnowledgeInputMode('')}>Cancel</button>
                          <button type="submit" className="btn btn-sm text-white fw-semibold" style={{ background: '#00A844' }}>
                            Add Knowledge
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

                  {/* Knowledge Sources List */}
                  {knowledgeSources.length === 0 ? (
                    <div className="text-center py-3 text-muted small border rounded-3" style={{ borderStyle: 'dashed' }}>
                      No knowledge sources added yet. Crawl your website or paste text above.
                    </div>
                  ) : (
                    <div className="d-flex flex-column gap-2">
                      {knowledgeSources.map(src => (
                        <div key={src.id} className="p-3 rounded-3 d-flex justify-content-between align-items-center" style={{ border: '1px solid #E2E8F0' }}>
                          <div className="d-flex align-items-center gap-3 min-w-0">
                            <div className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0" style={{ width: 34, height: 34, background: '#ECFDF5', color: '#00A844' }}>
                              <i className={`bi ${src.source_type === 'url' ? 'bi-globe' : src.source_type === 'file' ? 'bi-file-earmark-text' : 'bi-card-text'}`}></i>
                            </div>
                            <div className="min-w-0">
                              <div className="fw-bold small text-dark text-truncate">{src.source_name || src.source_uri}</div>
                              <div className="text-muted" style={{ fontSize: 11.5 }}>
                                {src.source_type === 'url' ? '1 website' : src.source_type} • {src.chunk_count || 1} chunks
                              </div>
                            </div>
                          </div>
                          <div className="d-flex align-items-center gap-2">
                            <span className="badge rounded-pill px-2 py-1" style={{ background: '#ECFDF5', color: '#059669', fontSize: 11 }}>
                              Ready
                            </span>
                            <button
                              type="button"
                              className="btn btn-sm btn-light border rounded-2"
                              onClick={() => handleDeleteKnowledge(src.id)}
                              title="Remove"
                            >
                              <i className="bi bi-trash text-danger"></i>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 5. ACTIONS */}
                <div id="studio-sec-actions" className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0' }}>
                  <div className="d-flex align-items-center gap-3 mb-3">
                    <div className="rounded-3 d-flex align-items-center justify-content-center" style={{ width: 38, height: 38, background: '#ECFDF5', color: '#00A844' }}>
                      <i className="bi bi-puzzle-fill fs-5"></i>
                    </div>
                    <div>
                      <h6 className="fw-bold mb-0" style={{ color: '#0F172A' }}>Actions</h6>
                      <div className="text-muted small">Tools and custom API calls the agent can use.</div>
                    </div>
                  </div>

                  <div className="text-uppercase fw-bold text-muted mb-2" style={{ fontSize: 11 }}>SYSTEM &amp; CRM ACTIONS</div>
                  <div className="d-flex flex-wrap gap-2 mb-3">
                    {tools.map(t => (
                      <span
                        key={t.name}
                        className="badge rounded-3 px-3 py-2 fw-semibold"
                        style={{ background: '#F8FAFC', color: '#0F172A', border: '1px solid #E2E8F0', fontSize: 12 }}
                      >
                        <i className="bi bi-plug text-success me-1"></i>
                        {t.name}
                      </span>
                    ))}
                  </div>
                </div>

                {/* 6. SETTINGS */}
                <div id="studio-sec-settings" className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0' }}>
                  <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                    <div className="d-flex align-items-center gap-3">
                      <div className="rounded-3 d-flex align-items-center justify-content-center" style={{ width: 38, height: 38, background: '#ECFDF5', color: '#00A844' }}>
                        <i className="bi bi-gear-fill fs-5"></i>
                      </div>
                      <div>
                        <h6 className="fw-bold mb-0" style={{ color: '#0F172A' }}>Settings</h6>
                        <div className="text-muted small">Language, safety checks &amp; prompt version history.</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm rounded-3 px-3 fw-semibold"
                      style={{ background: '#ECFDF5', color: '#00A844', border: '1px solid #A7F3D0' }}
                      onClick={handleRunEval}
                    >
                      <i className="bi bi-shield-check me-1"></i> Run Security Check
                    </button>
                  </div>

                  <div className="row g-3 mb-3">
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold text-dark">Language Policy</label>
                      <input
                        className="form-control"
                        value={promptSpec.language}
                        onChange={e => setPromptSpec({ ...promptSpec, language: e.target.value })}
                      />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold text-dark">Fallback Behavior</label>
                      <input
                        className="form-control"
                        value={promptSpec.fallbackBehavior}
                        onChange={e => setPromptSpec({ ...promptSpec, fallbackBehavior: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Website Chatbot Embed Code */}
                  <div className="p-3 rounded-3 mb-3" style={{ background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                    <div className="d-flex justify-content-between align-items-center mb-2">
                      <div>
                        <div className="fw-bold small text-dark">Website AI Chatbot Embed Code</div>
                        <div className="text-muted" style={{ fontSize: 11.5 }}>
                          Paste this 1-line script before <code>&lt;/body&gt;</code> on any website (make sure agent status is <strong>AI on / Go Live</strong>).
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-primary rounded-3 px-3 fw-semibold"
                        onClick={() => {
                          const apiOrigin = (import.meta.env.VITE_API_URL || window.location.origin).replace(/\/api\/?$/, '').replace(/\/+$/, '');
                          const code = `<script src="${apiOrigin}/api/agents/widget/${selectedAgent?.slug || selectedAgent?.id}/embed.js" async></script>`;
                          navigator.clipboard?.writeText(code);
                          setFeedback({ type: 'success', text: 'Website Embed Code copied to clipboard!' });
                        }}
                      >
                        <i className="bi bi-clipboard me-1"></i> Copy Code
                      </button>
                    </div>
                    <pre className="bg-white border rounded-3 p-2 mb-0 small text-dark" style={{ overflowX: 'auto', fontSize: 12 }}>
{`<script src="${(import.meta.env.VITE_API_URL || window.location.origin).replace(/\/api\/?$/, '').replace(/\/+$/, '')}/api/agents/widget/${selectedAgent?.slug || selectedAgent?.id}/embed.js" async></script>`}
                    </pre>
                  </div>

                  {evaluations.length > 0 && (
                    <div className="mt-2">
                      <div className="small fw-bold text-muted mb-2">Latest Security Check</div>
                      {evaluations.slice(0, 2).map(ev => (
                        <div key={ev.id} className="border rounded-3 p-2 mb-2 d-flex justify-content-between align-items-center small">
                          <span>{ev.passed_cases} / {ev.total_cases} security checks passed</span>
                          <span className={`badge rounded-pill ${ev.publish_blocked ? 'bg-danger' : 'bg-success'}`}>
                            {ev.publish_blocked ? 'Blocked' : 'Verified'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* TEST CHAT MODAL */}
      {showTestChatModal && (
        <div className="modal d-block" style={{ background: 'rgba(15, 23, 42, 0.55)', overflowY: 'auto' }}>
          <div className="modal-dialog modal-dialog-centered modal-lg">
            <div className="modal-content border-0 shadow-lg rounded-4 overflow-hidden">
              <div
                className="modal-header text-white border-0 px-4 py-3"
                style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))' }}
              >
                <div className="d-flex align-items-center gap-2">
                  <i className="bi bi-chat-dots-fill"></i>
                  <h6 className="modal-title fw-bold mb-0">{selectedAgent?.name} — Test Chat</h6>
                </div>
                <button type="button" className="btn-close btn-close-white" onClick={() => setShowTestChatModal(false)}></button>
              </div>
              <div className="p-4" style={{ background: '#F8FAFC', minHeight: 320, maxHeight: 420, overflowY: 'auto' }}>
                {chatMessages.length === 0 ? (
                  <div className="text-center text-muted py-5 small">
                    Send a message below to test your agent's replies, knowledge, and skills.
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
                        style={{ maxWidth: '78%', background: m.role === 'user' ? '#00A844' : undefined }}
                      >
                        <div style={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>{m.role === 'user' ? m.text : m.reply}</div>
                        {m.role === 'assistant' && m.sources?.length > 0 && (
                          <div className="mt-2 pt-1 border-top small text-success">
                            <i className="bi bi-check2-circle me-1"></i>{m.sources.length} knowledge source(s) used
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
                  placeholder="Type a customer message to test..."
                  value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  disabled={sending}
                />
                <button
                  className="btn text-white rounded-pill px-4 fw-semibold border-0"
                  style={{ background: '#00A844' }}
                  type="submit"
                  disabled={sending}
                >
                  {sending ? 'Sending...' : 'Send'}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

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
                    style={{ width: 28, height: 28, background: 'var(--brand-primary, #00A844)' }}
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
                        background: 'var(--brand-tint, #ECFDF5)',
                        color: 'var(--brand-primary, #00A844)',
                        border: '1px solid #A7F3D0'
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
                          background: isListening ? '#FEE2E2' : 'var(--brand-tint, #ECFDF5)',
                          color: isListening ? '#DC2626' : 'var(--brand-primary, #00A844)',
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
                    style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))', border: 'none' }}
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
                <button className="btn text-white rounded-pill px-4" style={{ background: 'var(--brand-primary, #00A844)' }} onClick={() => setShowGuideModal('')}>Got it</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
