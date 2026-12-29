import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams, useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';
import AutomationVisualCanvas from '../components/AutomationVisualCanvas';

const RESERVED_KEYWORDS = ['STOP', 'UNSUBSCRIBE', 'STOPALL', 'CANCEL', 'OPTOUT', 'OPT OUT', 'END', 'QUIT'];

export default function AutomationBuilder() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const [automation, setAutomation] = useState(null);
  const [config, setConfig] = useState(null);
  const [activeTab, setActiveTab] = useState(searchParams.get('tab') || 'starts');
  const [editorMode, setEditorMode] = useState('visual'); // 'visual' | 'classic'
  const [selectedStepIdx, setSelectedStepIdx] = useState(0);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Triggers inputs
  const [kwInput, setKwInput] = useState('');
  const [kwChecking, setKwChecking] = useState(false);
  const [kwConflictAlert, setKwConflictAlert] = useState(null);
  const [btnTriggerInput, setBtnTriggerInput] = useState({ buttonId: '', title: '' });
  const [buttonSets, setButtonSets] = useState([]);
  const [selectedSetId, setSelectedSetId] = useState('');
  const [selectedSetBtnId, setSelectedSetBtnId] = useState('');

  // Validation, Results, Versions, Team
  const [validation, setValidation] = useState(null);
  const [results, setResults] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [convSearch, setConvSearch] = useState('');
  const [versions, setVersions] = useState([]);
  const [agents, setAgents] = useState([]);
  const [serverMedia, setServerMedia] = useState([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);

  useEffect(() => {
    loadAutomation();
  }, [id]);

  async function loadAutomation() {
    try {
      const [autoRes, usersRes, mediaRes, btnSetRes] = await Promise.all([
        api.get(`/automations/${id}`),
        api.get('/users').catch(() => ({ data: { data: [] } })),
        api.get('/automations/media').catch(() => ({ data: { data: [] } })),
        api.get('/interactive-buttons').catch(() => ({ data: { data: [] } }))
      ]);
      const item = autoRes.data?.data;
      setAutomation(item);
      setConfig(item.draft_config);
      setAgents(usersRes.data?.data || []);
      setServerMedia(mediaRes.data?.data || []);
      setButtonSets(btnSetRes.data?.data || []);
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.message || 'Failed to load automation' });
    }
  }

  async function handleUploadStepMedia(file, targetIdx = selectedStepIdx) {
    if (!file) return;
    setUploadingMedia(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.post('/automations/upload-media', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      const uploaded = res.data?.data;
      if (uploaded?.url) {
        updateStepAt(targetIdx, { mediaUrl: uploaded.url });
        setServerMedia(prev => [uploaded, ...prev]);
        setFeedback({ type: 'success', text: `Uploaded "${uploaded.originalName || uploaded.filename}" to server.` });
      }
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.message || 'Failed to upload media to server' });
    } finally {
      setUploadingMedia(false);
    }
  }

  async function saveDraft(showToast = true) {
    if (!config) return;
    setSaving(true);
    try {
      const res = await api.put(`/automations/${id}`, {
        name: automation.name,
        purpose: automation.purpose,
        draft_config: config
      });
      setAutomation(res.data?.data);
      if (showToast) setFeedback({ type: 'success', text: 'Draft saved.' });
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.message || 'Failed to save draft' });
    } finally {
      setSaving(false);
    }
  }

  async function runValidation() {
    try {
      const res = await api.post(`/automations/${id}/validate`, { draft_config: config });
      setValidation(res.data?.data);
    } catch {}
  }

  async function handlePublish() {
    await saveDraft(false);
    const valRes = await api.post(`/automations/${id}/validate`, { draft_config: config });
    const valData = valRes.data?.data;
    setValidation(valData);
    if (!valData?.valid) {
      setActiveTab('review');
      setFeedback({ type: 'danger', text: 'Fix blocking validation errors before publishing.' });
      return;
    }
    if (!window.confirm('Publish this automation version? New matching conversations will immediately use it.')) return;
    setPublishing(true);
    try {
      const res = await api.post(`/automations/${id}/publish`);
      setAutomation(res.data?.data?.automation);
      setFeedback({ type: 'success', text: `Published Version ${res.data?.data?.version?.version_number}!` });
      loadVersions();
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.message || 'Publish failed' });
    } finally {
      setPublishing(false);
    }
  }

  async function loadResults() {
    try {
      const [rRes, cRes] = await Promise.all([
        api.get(`/automations/${id}/results`),
        api.get(`/automations/${id}/conversations?search=${encodeURIComponent(convSearch)}`)
      ]);
      setResults(rRes.data?.data);
      setConversations(cRes.data?.data || []);
    } catch {}
  }

  async function loadVersions() {
    try {
      const res = await api.get(`/automations/${id}/versions`);
      setVersions(res.data?.data || []);
    } catch {}
  }

  // Keyword helpers
  async function addKeyword() {
    const rawParts = kwInput
      .split(',')
      .map(s => s.trim().toLowerCase())
      .filter(Boolean);
    const uniqueParts = [...new Set(rawParts)];
    if (uniqueParts.length === 0) return;

    const existing = config.triggers?.keywords || [];
    const reservedHits = [];
    const duplicateHits = [];
    const candidates = [];

    for (const kw of uniqueParts) {
      if (RESERVED_KEYWORDS.includes(kw.toUpperCase())) {
        reservedHits.push(kw.toUpperCase());
      } else if (existing.some(k => k.toLowerCase() === kw)) {
        duplicateHits.push(kw);
      } else {
        candidates.push(kw);
      }
    }

    const remainingSlots = Math.max(0, 10 - existing.length);
    if (candidates.length > 0 && remainingSlots === 0) {
      setFeedback({ type: 'warning', text: 'Maximum 10 keywords allowed per automation.' });
      return;
    }

    let overflowCount = 0;
    const toCheck = candidates.slice(0, remainingSlots);
    if (candidates.length > remainingSlots) {
      overflowCount = candidates.length - remainingSlots;
    }

    let available = [];
    let conflicts = [];

    if (toCheck.length > 0) {
      setKwChecking(true);
      try {
        const res = await api.post(`/automations/${id}/check-keywords`, { keywords: toCheck });
        conflicts = res.data?.data?.conflicts || [];
        available = res.data?.data?.available || [];
      } catch (err) {
        // If check fails unexpectedly, don't silently swallow
        setFeedback({ type: 'danger', text: err.response?.data?.message || 'Failed to check keyword availability.' });
        setKwChecking(false);
        return;
      } finally {
        setKwChecking(false);
      }
    }

    if (available.length > 0) {
      setConfig(prev => ({
        ...prev,
        triggers: {
          ...prev.triggers,
          keywords: [...(prev.triggers?.keywords || []), ...available]
        }
      }));
      setKwInput('');
    }

    // Build clear alerts for any skipped keywords
    const warnings = [];
    if (conflicts.length > 0) {
      const conflictText = conflicts
        .map(c => `"${c.keyword}" (already in "${c.automationName}" - ${c.status})`)
        .join(', ');
      warnings.push(`Already used in another automation: ${conflictText}.`);
    }
    if (reservedHits.length > 0) {
      warnings.push(`Reserved opt-out keyword(s) skipped: ${reservedHits.join(', ')}.`);
    }
    if (duplicateHits.length > 0) {
      warnings.push(`Already added here: ${duplicateHits.join(', ')}.`);
    }
    if (overflowCount > 0) {
      warnings.push(`${overflowCount} keyword(s) skipped due to max 10 limit.`);
    }

    if (warnings.length > 0) {
      const addedNote = available.length > 0 ? ` Remaining keyword(s) added: ${available.join(', ')}.` : '';
      const fullMsg = `${warnings.join(' ')}${addedNote}`;
      setKwConflictAlert({
        conflicts,
        message: fullMsg
      });
      setFeedback({ type: 'warning', text: fullMsg });
    } else if (available.length > 0) {
      setKwConflictAlert(null);
      setFeedback({ type: 'success', text: `Keyword(s) added: ${available.join(', ')}` });
    }
  }

  function removeKeyword(kw) {
    setConfig({
      ...config,
      triggers: {
        ...config.triggers,
        keywords: (config.triggers?.keywords || []).filter(k => k !== kw)
      }
    });
  }

  function addCampaignButtonTrigger() {
    if (!btnTriggerInput.title.trim()) return;
    const list = config.triggers?.campaignButtons || [];
    setConfig({
      ...config,
      triggers: {
        ...config.triggers,
        campaignButtons: [
          ...list,
          {
            buttonId: btnTriggerInput.buttonId.trim() || `btn_${Date.now().toString(36)}`,
            title: btnTriggerInput.title.trim()
          }
        ]
      }
    });
    setBtnTriggerInput({ buttonId: '', title: '' });
  }

  // Step helpers
  function addStep() {
    const steps = config.steps || [];
    const newStep = {
      id: `step_${Date.now().toString(36)}`,
      name: `Step ${steps.length + 1}`,
      type: 'text',
      message: 'Hi {{name}}, thanks for your reply!',
      nextAction: 'end',
      nextStepId: null,
      buttons: []
    };
    setConfig({ ...config, steps: [...steps, newStep] });
    setSelectedStepIdx(steps.length);
  }

  function moveStep(idx, dir) {
    const steps = [...(config.steps || [])];
    const target = idx + dir;
    if (target < 0 || target >= steps.length) return;
    [steps[idx], steps[target]] = [steps[target], steps[idx]];
    setConfig({ ...config, steps });
    setSelectedStepIdx(target);
  }

  function deleteStep(idx) {
    const steps = [...(config.steps || [])];
    if (steps.length <= 1) return;
    steps.splice(idx, 1);
    setConfig({ ...config, steps });
    setSelectedStepIdx(Math.max(0, idx - 1));
  }

  function updateStepAt(idx, patch) {
    const steps = [...(config.steps || [])];
    if (!steps[idx]) return;
    steps[idx] = { ...steps[idx], ...patch };
    setConfig({ ...config, steps });
  }

  function updateCurrentStep(patch) {
    updateStepAt(selectedStepIdx, patch);
  }

  function createLinkedStepForButton(parentIdx, btnIdx, btnTitle) {
    const steps = [...(config.steps || [])];
    const newId = `step_${Date.now().toString(36)}`;
    const newStep = {
      id: newId,
      name: `${btnTitle || 'Branch'} Reply`,
      type: 'text',
      message: `Thanks for choosing "${btnTitle || 'this option'}"! Here are the details...`,
      nextAction: 'end',
      nextStepId: null,
      buttons: []
    };
    const parent = { ...steps[parentIdx] };
    const btns = [...(parent.buttons || [])];
    btns[btnIdx] = { ...btns[btnIdx], nextAction: 'go_to_step', nextStepId: newId };
    parent.buttons = btns;
    steps[parentIdx] = parent;
    steps.push(newStep);
    setConfig({ ...config, steps });
    setSelectedStepIdx(steps.length - 1);
  }

  if (!automation || !config) {
    return <div className="p-5 text-center text-muted">Loading Automation Builder...</div>;
  }

  const steps = config.steps || [];
  const currentStep = steps[selectedStepIdx] || steps[0];
  const fallback = config.fallback || {};

  return (
    <div>
      <AiwavoHeader
        title={automation.name}
        subtitle={`Automation Builder • Status: ${automation.status.toUpperCase()}`}
        onToggleSidebar={onToggleSidebar}
      />

      <div className="p-4">
        {/* Builder Header & Actions Bar */}
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
          <div>
            <h4 className="fw-bold mb-1">{automation.name}</h4>
            <p className="text-muted small mb-0">
              Automation Builder • Status: <span className="fw-semibold text-uppercase">{automation.status}</span>
            </p>
          </div>
          <div className="d-flex gap-2">
            <button className="btn btn-light btn-sm border rounded-3 px-3" onClick={() => navigate('/automations')}>
              <i className="bi bi-arrow-left me-1"></i> Back
            </button>
            <button className="btn btn-outline-secondary btn-sm rounded-3 px-3 fw-semibold" onClick={() => saveDraft(true)} disabled={saving}>
              {saving ? 'Saving...' : 'Save Draft'}
            </button>
            <button className="btn btn-success btn-sm rounded-3 px-4 fw-semibold" onClick={handlePublish} disabled={publishing}>
              {publishing ? 'Publishing...' : 'Publish'}
            </button>
          </div>
        </div>
        {feedback.text && (
          <div className={`alert alert-${feedback.type || 'info'} border-0 shadow-sm rounded-3 d-flex justify-content-between align-items-center mb-3`}>
            <span>{feedback.text}</span>
            <button className="btn-close btn-sm" onClick={() => setFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        {/* 5 Navigation Tabs */}
        <ul className="nav nav-pills bg-white p-2 rounded-4 shadow-sm mb-4 gap-2">
          {[
            { id: 'starts', label: '1. How It Starts', icon: 'bi-lightning-charge' },
            { id: 'messages', label: '2. Messages', icon: 'bi-chat-left-text' },
            { id: 'fallback', label: '3. Fallback & Call Back', icon: 'bi-telephone-inbound' },
            { id: 'review', label: '4. Review & Publish', icon: 'bi-check2-circle' },
            { id: 'results', label: '5. Results', icon: 'bi-bar-chart-line' }
          ].map(tab => (
            <li key={tab.id} className="nav-item">
              <button
                className={`nav-link rounded-3 fw-semibold ${activeTab === tab.id ? 'bg-success text-white' : 'text-secondary'}`}
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id === 'review') {
                    runValidation();
                    loadVersions();
                  }
                  if (tab.id === 'results') loadResults();
                }}
              >
                <i className={`bi ${tab.icon} me-2`}></i>{tab.label}
              </button>
            </li>
          ))}
        </ul>

        {/* TAB 1: HOW IT STARTS */}
        {activeTab === 'starts' && (
          <div className="row g-4">
            <div className="col-lg-6">
              <div className="card border-0 shadow-sm rounded-4 p-4 h-100">
                <h6 className="fw-bold mb-1">A. Keyword Trigger</h6>
                <p className="text-muted small mb-3">Customers start this automation by sending up to 10 keywords (case-insensitive). STOP/unsubscribe are reserved.</p>
                <div className="input-group mb-3">
                  <input
                    className="form-control"
                    placeholder="Type keyword (e.g. menu, price, help) and press Enter"
                    value={kwInput}
                    disabled={kwChecking}
                    onChange={e => setKwInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addKeyword();
                      }
                    }}
                  />
                  <button className="btn btn-success" type="button" onClick={addKeyword} disabled={kwChecking}>
                    {kwChecking ? 'Checking...' : 'Add'}
                  </button>
                </div>
                {kwConflictAlert && (
                  <div className="alert alert-warning alert-dismissible fade show py-2 px-3 small mb-3" role="alert">
                    <i className="bi bi-exclamation-triangle-fill me-2"></i>
                    <span>{kwConflictAlert.message}</span>
                    <button
                      type="button"
                      className="btn-close btn-sm"
                      aria-label="Close"
                      onClick={() => setKwConflictAlert(null)}
                    ></button>
                  </div>
                )}
                <div className="d-flex flex-wrap gap-2">
                  {(config.triggers?.keywords || []).map(kw => (
                    <span key={kw} className="badge bg-success-subtle text-success border border-success-subtle rounded-pill px-3 py-2 d-flex align-items-center gap-2">
                      <span>{kw}</span>
                      <i className="bi bi-x-circle" style={{ cursor: 'pointer' }} onClick={() => removeKeyword(kw)}></i>
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="col-lg-6">
              <div className="card border-0 shadow-sm rounded-4 p-4 h-100">
                <h6 className="fw-bold mb-1">B. Interactive / Campaign Button Trigger</h6>
                <p className="text-muted small mb-3">Select a saved Interactive Button Set by <strong>Name *</strong> or enter a campaign button manually.</p>
                <div className="row g-2 mb-3 p-2 rounded-3 bg-light border">
                  <div className="col-md-5">
                    <select
                      className="form-select form-select-sm"
                      value={selectedSetId}
                      onChange={e => {
                        setSelectedSetId(e.target.value);
                        setSelectedSetBtnId('');
                      }}
                    >
                      <option value="">-- Select Button Set (Name *) --</option>
                      {buttonSets.map(set => (
                        <option key={set.id} value={set.id}>
                          {set.name} ({(set.buttons || []).length} buttons)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-md-5">
                    <select
                      className="form-select form-select-sm"
                      value={selectedSetBtnId}
                      onChange={e => setSelectedSetBtnId(e.target.value)}
                      disabled={!selectedSetId}
                    >
                      <option value="">{selectedSetId ? 'All buttons in this set' : 'Choose set first'}</option>
                      {(buttonSets.find(s => String(s.id) === String(selectedSetId))?.buttons || []).map(b => (
                        <option key={b.stable_button_id} value={b.stable_button_id}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-md-2">
                    <button
                      className="btn btn-success btn-sm w-100"
                      type="button"
                      disabled={!selectedSetId}
                      onClick={() => {
                        const set = buttonSets.find(s => String(s.id) === String(selectedSetId));
                        if (!set) return;
                        const toAdd = (set.buttons || []).filter(
                          b => !selectedSetBtnId || b.stable_button_id === selectedSetBtnId
                        );
                        const existing = config.triggers?.campaignButtons || [];
                        const existingIds = new Set(existing.map(x => x.buttonId));
                        const nextItems = toAdd
                          .filter(b => !existingIds.has(b.stable_button_id))
                          .map(b => ({
                            buttonSetId: Number(set.id),
                            buttonSetName: set.name,
                            buttonId: b.stable_button_id,
                            title: b.label
                          }));
                        if (nextItems.length > 0) {
                          setConfig({
                            ...config,
                            triggers: {
                              ...config.triggers,
                              campaignButtons: [...existing, ...nextItems]
                            }
                          });
                        }
                        setSelectedSetId('');
                        setSelectedSetBtnId('');
                      }}
                    >
                      Add
                    </button>
                  </div>
                </div>
                <div className="row g-2 mb-3">
                  <div className="col-md-5">
                    <input
                      className="form-control form-control-sm"
                      placeholder="Button Title (e.g. Explore Plans)"
                      value={btnTriggerInput.title}
                      onChange={e => setBtnTriggerInput({ ...btnTriggerInput, title: e.target.value })}
                    />
                  </div>
                  <div className="col-md-5">
                    <input
                      className="form-control form-control-sm"
                      placeholder="Button ID (optional)"
                      value={btnTriggerInput.buttonId}
                      onChange={e => setBtnTriggerInput({ ...btnTriggerInput, buttonId: e.target.value })}
                    />
                  </div>
                  <div className="col-md-2">
                    <button className="btn btn-primary btn-sm w-100" type="button" onClick={addCampaignButtonTrigger}>Link</button>
                  </div>
                </div>
                {(config.triggers?.campaignButtons || []).map((b, i) => (
                  <div key={i} className="border rounded-3 p-2 mb-2 d-flex justify-content-between align-items-center small">
                    <div><strong>{b.title}</strong> <code className="ms-2">{b.buttonId}</code></div>
                    <button
                      className="btn btn-sm btn-outline-danger"
                      onClick={() => setConfig({
                        ...config,
                        triggers: { ...config.triggers, campaignButtons: config.triggers.campaignButtons.filter((_, idx) => idx !== i) }
                      })}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: MESSAGES BUILDER (VISUAL CANVAS & CLASSIC EDITOR) */}
        {activeTab === 'messages' && currentStep && (
          <div>
            {/* Editor Mode Switcher */}
            <div className="d-flex justify-content-between align-items-center mb-3">
              <div className="btn-group bg-white p-1 rounded-3 shadow-sm border">
                <button
                  type="button"
                  className={`btn btn-sm rounded-2 fw-semibold ${editorMode === 'visual' ? 'btn-success text-white' : 'btn-light text-secondary border-0'}`}
                  onClick={() => setEditorMode('visual')}
                >
                  <i className="bi bi-diagram-3 me-1"></i> Visual Canvas
                </button>
                <button
                  type="button"
                  className={`btn btn-sm rounded-2 fw-semibold ${editorMode === 'classic' ? 'btn-success text-white' : 'btn-light text-secondary border-0'}`}
                  onClick={() => setEditorMode('classic')}
                >
                  <i className="bi bi-layout-three-columns me-1"></i> Classic Editor
                </button>
              </div>
              <span className="text-muted small">
                Both modes stay in sync automatically
              </span>
            </div>

            {editorMode === 'visual' ? (
              <AutomationVisualCanvas
                triggers={config.triggers}
                steps={steps}
                selectedStepIdx={selectedStepIdx}
                onSelectStep={setSelectedStepIdx}
                onAddStep={addStep}
                onMoveStep={moveStep}
                onDeleteStep={deleteStep}
                onUpdateStep={updateCurrentStep}
                onUpdateStepAt={updateStepAt}
                onCreateLinkedStep={createLinkedStepForButton}
                serverMedia={serverMedia}
                uploadingMedia={uploadingMedia}
                onUploadMedia={handleUploadStepMedia}
              />
            ) : (
              <div className="row g-3">
            {/* LEFT PANEL: Steps List */}
            <div className="col-lg-3">
              <div className="card border-0 shadow-sm rounded-4 p-3 h-100">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <h6 className="fw-bold mb-0">Steps ({steps.length})</h6>
                  <button className="btn btn-sm btn-success rounded-3" onClick={addStep}>
                    <i className="bi bi-plus-lg"></i> Add Step
                  </button>
                </div>
                <div className="d-flex flex-column gap-2">
                  {steps.map((s, idx) => (
                    <div
                      key={s.id}
                      onClick={() => setSelectedStepIdx(idx)}
                      className={`p-2 rounded-3 border ${idx === selectedStepIdx ? 'border-success bg-success-subtle bg-opacity-25' : 'bg-white'}`}
                      style={{ cursor: 'pointer' }}
                    >
                      <div className="d-flex justify-content-between align-items-start">
                        <div className="fw-semibold small">{s.name || `Step ${idx + 1}`}</div>
                        {idx === 0 && <span className="badge bg-success" style={{ fontSize: 10 }}>First</span>}
                      </div>
                      <div className="text-muted" style={{ fontSize: 11 }}>{s.type}</div>
                      <div className="d-flex gap-1 mt-2">
                        <button className="btn btn-xs btn-light border py-0 px-1" onClick={(e) => { e.stopPropagation(); moveStep(idx, -1); }}>↑</button>
                        <button className="btn btn-xs btn-light border py-0 px-1" onClick={(e) => { e.stopPropagation(); moveStep(idx, 1); }}>↓</button>
                        {steps.length > 1 && (
                          <button className="btn btn-xs btn-outline-danger py-0 px-1 ms-auto" onClick={(e) => { e.stopPropagation(); deleteStep(idx); }}>
                            <i className="bi bi-trash"></i>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* CENTER PANEL: Step Editor */}
            <div className="col-lg-5">
              <div className="card border-0 shadow-sm rounded-4 p-4 h-100">
                <div className="row g-3">
                  <div className="col-md-6">
                    <label className="form-label small fw-semibold">Step Name (max 60)</label>
                    <input
                      className="form-control"
                      maxLength={60}
                      value={currentStep.name}
                      onChange={e => updateCurrentStep({ name: e.target.value })}
                    />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label small fw-semibold">Message Type</label>
                    <select
                      className="form-select"
                      value={currentStep.type}
                      onChange={e => updateCurrentStep({ type: e.target.value })}
                    >
                      <option value="text">Text Message</option>
                      <option value="interactive_buttons">Interactive Buttons</option>
                      <option value="list">List Message</option>
                      <option value="product_library">Product Library Message</option>
                      <option value="question">Question / Data Collection</option>
                      <option value="image">Image Message</option>
                      <option value="video">Video Message</option>
                      <option value="document">Document Message</option>
                    </select>
                  </div>

                  {['image', 'video', 'document'].includes(currentStep.type) && (
                    <div className="col-12">
                      <label className="form-label small fw-semibold">
                        Upload {currentStep.type.charAt(0).toUpperCase() + currentStep.type.slice(1)} to Server or Select Existing
                      </label>
                      <div className="d-flex flex-column gap-2 p-2 rounded-3 bg-light border">
                        <input
                          type="file"
                          className="form-control form-control-sm"
                          accept={
                            currentStep.type === 'image'
                              ? 'image/jpeg,image/png,image/webp'
                              : currentStep.type === 'video'
                                ? 'video/mp4,video/3gpp'
                                : '.pdf,.doc,.docx,.xls,.xlsx,.txt'
                          }
                          disabled={uploadingMedia}
                          onChange={e => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadStepMedia(f, selectedStepIdx);
                            e.target.value = '';
                          }}
                        />
                        {serverMedia.length > 0 && (
                          <select
                            className="form-select form-select-sm"
                            value={currentStep.mediaUrl || ''}
                            onChange={e => updateCurrentStep({ mediaUrl: e.target.value })}
                          >
                            <option value="">-- Select from Server Media ({serverMedia.length}) --</option>
                            {serverMedia.map(m => (
                              <option key={m.filename} value={m.url}>{m.filename}</option>
                            ))}
                          </select>
                        )}
                        <input
                          className="form-control form-control-sm"
                          placeholder="Server Media URL (https://...)"
                          value={currentStep.mediaUrl || ''}
                          onChange={e => updateCurrentStep({ mediaUrl: e.target.value })}
                        />
                      </div>
                    </div>
                  )}

                  {currentStep.type === 'question' && (
                    <div className="col-12">
                      <label className="form-label small fw-semibold">Save Answer Into Variable</label>
                      <input
                        className="form-control"
                        placeholder="e.g. name, city, requirement"
                        value={currentStep.variableName || ''}
                        onChange={e => updateCurrentStep({ variableName: e.target.value })}
                      />
                    </div>
                  )}

                  <div className="col-12">
                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <label className="form-label small fw-semibold mb-0">Message *</label>
                      <div className="d-flex gap-1">
                        {['{{name}}', '{{phone}}', '{{city}}'].map(v => (
                          <button
                            key={v}
                            type="button"
                            className="btn btn-xs btn-light border py-0 px-2"
                            style={{ fontSize: 11 }}
                            onClick={() => updateCurrentStep({ message: `${currentStep.message || ''} ${v}`.trim() })}
                          >
                            +{v}
                          </button>
                        ))}
                      </div>
                    </div>
                    <textarea
                      className="form-control"
                      rows={4}
                      maxLength={4096}
                      value={currentStep.message}
                      onChange={e => updateCurrentStep({ message: e.target.value })}
                    />
                  </div>

                  {['interactive_buttons', 'product_library'].includes(currentStep.type) && (
                    <div className="col-12">
                      <div className="d-flex justify-content-between align-items-center mb-2">
                        <label className="form-label small fw-semibold mb-0">Quick Reply Buttons (max 3)</label>
                        {(currentStep.buttons || []).length < 3 && (
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-success"
                            onClick={() => updateCurrentStep({
                              buttons: [...(currentStep.buttons || []), { id: `btn_${Date.now().toString(36)}`, title: 'Option', nextAction: 'end', nextStepId: null }]
                            })}
                          >
                            + Add Button
                          </button>
                        )}
                      </div>
                      {(currentStep.buttons || []).map((b, bIdx) => (
                        <div key={b.id} className="border rounded-3 p-2 mb-2 bg-light">
                          <div className="row g-2 align-items-center">
                            <div className="col-5">
                              <input
                                className="form-control form-control-sm"
                                maxLength={20}
                                placeholder="Button label"
                                value={b.title}
                                onChange={e => {
                                  const next = [...currentStep.buttons];
                                  next[bIdx] = { ...next[bIdx], title: e.target.value };
                                  updateCurrentStep({ buttons: next });
                                }}
                              />
                            </div>
                            <div className="col-5">
                              <select
                                className="form-select form-select-sm"
                                value={b.nextAction}
                                onChange={e => {
                                  const next = [...currentStep.buttons];
                                  next[bIdx] = { ...next[bIdx], nextAction: e.target.value };
                                  updateCurrentStep({ buttons: next });
                                }}
                              >
                                <option value="next_step">Go to Next Step</option>
                                <option value="go_to_step">Go to Specific Step</option>
                                <option value="end">End Conversation</option>
                                <option value="create_lead">Create Lead</option>
                                <option value="request_callback">Request Callback</option>
                                <option value="handoff">Transfer to Human</option>
                              </select>
                            </div>
                            <div className="col-2 text-end">
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-danger"
                                onClick={() => updateCurrentStep({ buttons: currentStep.buttons.filter((_, i) => i !== bIdx) })}
                              >
                                ×
                              </button>
                            </div>
                            {b.nextAction === 'go_to_step' && (
                              <div className="col-12">
                                <select
                                  className="form-select form-select-sm"
                                  value={b.nextStepId || ''}
                                  onChange={e => {
                                    const next = [...currentStep.buttons];
                                    next[bIdx] = { ...next[bIdx], nextStepId: e.target.value };
                                    updateCurrentStep({ buttons: next });
                                  }}
                                >
                                  <option value="">-- Select Target Step --</option>
                                  {steps.map(st => <option key={st.id} value={st.id}>{st.name}</option>)}
                                </select>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="col-12">
                    <label className="form-label small fw-semibold">Default Next Action</label>
                    <select
                      className="form-select"
                      value={currentStep.nextAction || 'end'}
                      onChange={e => updateCurrentStep({ nextAction: e.target.value })}
                    >
                      <option value="next_step">Go to Next Step</option>
                      <option value="go_to_step">Go to Specific Step</option>
                      <option value="end">End Conversation</option>
                      <option value="create_lead">Create Lead</option>
                      <option value="request_callback">Request Callback</option>
                      <option value="handoff">Transfer to Human Agent</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT PANEL: Live WhatsApp Preview */}
            <div className="col-lg-4">
              <div className="card border-0 shadow-sm rounded-4 overflow-hidden h-100">
                <div className="p-3 text-white d-flex align-items-center gap-2" style={{ background: '#075E54' }}>
                  <i className="bi bi-whatsapp fs-5"></i>
                  <div>
                    <div className="fw-bold small">Live WhatsApp Preview</div>
                    <div style={{ fontSize: 11, opacity: 0.8 }}>{currentStep.name}</div>
                  </div>
                </div>
                <div className="p-3" style={{ background: '#efeae2', minHeight: 360 }}>
                  <div className="bg-white rounded-3 p-3 shadow-sm" style={{ maxWidth: '88%' }}>
                    <div className="small" style={{ whiteSpace: 'pre-wrap' }}>
                      {(currentStep.message || '').replace(/\{\{name\}\}/g, 'Rahul').replace(/\{\{city\}\}/g, 'Pune')}
                    </div>
                    {(currentStep.buttons || []).length > 0 && (
                      <div className="mt-2 pt-2 border-top d-flex flex-column gap-1">
                        {currentStep.buttons.map(b => (
                          <div key={b.id} className="text-center text-primary fw-semibold small py-1 border rounded-2 bg-light">
                            {b.title || 'Button'}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
            )}
          </div>
        )}

        {/* TAB 3: FALLBACK & CALL BACK */}
        {activeTab === 'fallback' && (
          <div className="card border-0 shadow-sm rounded-4 p-4">
            <div className="row g-3">
              <div className="col-md-6">
                <div className="form-check form-switch mb-2">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    checked={Boolean(fallback.askCallbackOnUnexpected)}
                    onChange={e => setConfig({ ...config, fallback: { ...fallback, askCallbackOnUnexpected: e.target.checked } })}
                  />
                  <label className="form-check-label fw-semibold">Ask about a callback on unexpected replies</label>
                </div>
                <div className="form-check form-switch">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    checked={Boolean(fallback.askAfterLastMessage)}
                    onChange={e => setConfig({ ...config, fallback: { ...fallback, askAfterLastMessage: e.target.checked } })}
                  />
                  <label className="form-check-label fw-semibold">Also ask after the last message</label>
                </div>
              </div>
              <div className="col-md-6">
                <label className="form-label small fw-semibold">Unexpected Reply Limit (before Human Handover)</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  className="form-control"
                  value={fallback.unexpectedReplyLimit ?? 2}
                  onChange={e => setConfig({ ...config, fallback: { ...fallback, unexpectedReplyLimit: Number(e.target.value || 2) } })}
                />
              </div>
              <div className="col-md-6">
                <label className="form-label small fw-semibold">Line Before Question (Optional)</label>
                <input className="form-control" value={fallback.lineBeforeQuestion || ''} onChange={e => setConfig({ ...config, fallback: { ...fallback, lineBeforeQuestion: e.target.value } })} />
              </div>
              <div className="col-md-6">
                <label className="form-label small fw-semibold">Fallback Question</label>
                <input className="form-control" value={fallback.fallbackQuestion || ''} onChange={e => setConfig({ ...config, fallback: { ...fallback, fallbackQuestion: e.target.value } })} />
              </div>
              <div className="col-md-6">
                <label className="form-label small fw-semibold">Yes Button Text</label>
                <input className="form-control" maxLength={20} value={fallback.yesButtonText || ''} onChange={e => setConfig({ ...config, fallback: { ...fallback, yesButtonText: e.target.value } })} />
              </div>
              <div className="col-md-6">
                <label className="form-label small fw-semibold">No Button Text</label>
                <input className="form-control" maxLength={20} value={fallback.noButtonText || ''} onChange={e => setConfig({ ...config, fallback: { ...fallback, noButtonText: e.target.value } })} />
              </div>
              <div className="col-md-6">
                <label className="form-label small fw-semibold">Message After Yes</label>
                <input className="form-control" value={fallback.messageAfterYes || ''} onChange={e => setConfig({ ...config, fallback: { ...fallback, messageAfterYes: e.target.value } })} />
              </div>
              <div className="col-md-6">
                <label className="form-label small fw-semibold">Message After No</label>
                <input className="form-control" value={fallback.messageAfterNo || ''} onChange={e => setConfig({ ...config, fallback: { ...fallback, messageAfterNo: e.target.value } })} />
              </div>
              <div className="col-md-8">
                <label className="form-label small fw-semibold">Hand-over Message</label>
                <input className="form-control" value={fallback.handoverMessage || ''} onChange={e => setConfig({ ...config, fallback: { ...fallback, handoverMessage: e.target.value } })} />
              </div>
              <div className="col-md-4">
                <label className="form-label small fw-semibold">Assign Handed-over Chats To</label>
                <select
                  className="form-select"
                  value={fallback.assignToUserId || ''}
                  onChange={e => setConfig({
                    ...config,
                    fallback: {
                      ...fallback,
                      assignToType: e.target.value ? 'agent' : 'unassigned',
                      assignToUserId: e.target.value ? Number(e.target.value) : null
                    }
                  })}
                >
                  <option value="">Leave Unassigned</option>
                  {agents.map(u => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}
                </select>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: REVIEW & PUBLISH */}
        {activeTab === 'review' && (
          <div className="row g-4">
            <div className="col-lg-8">
              <div className="card border-0 shadow-sm rounded-4 p-4">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <h6 className="fw-bold mb-0">Pre-Publish Validation Checklist</h6>
                  <button className="btn btn-sm btn-outline-secondary" onClick={runValidation}>Re-check</button>
                </div>
                {(validation?.checks || []).map(chk => (
                  <div key={chk.key} className="border rounded-3 p-3 mb-2 d-flex align-items-start gap-3">
                    {chk.status === 'pass' && <i className="bi bi-check-circle-fill text-success fs-5"></i>}
                    {chk.status === 'warn' && <i className="bi bi-exclamation-triangle-fill text-warning fs-5"></i>}
                    {chk.status === 'error' && <i className="bi bi-x-circle-fill text-danger fs-5"></i>}
                    <div>
                      <div className="fw-semibold small">{chk.label}</div>
                      <div className="text-muted small">{chk.message}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="col-lg-4">
              <div className="card border-0 shadow-sm rounded-4 p-4">
                <h6 className="fw-bold mb-3">Published Versions</h6>
                {versions.length === 0 ? (
                  <p className="text-muted small">Not published yet.</p>
                ) : (
                  versions.map(v => (
                    <div key={v.id} className="border rounded-3 p-2 mb-2 d-flex justify-content-between align-items-center small">
                      <strong>Version {v.version_number}</strong>
                      <span className="text-muted">{new Date(v.published_at).toLocaleDateString('en-IN')}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: RESULTS */}
        {activeTab === 'results' && (
          <div>
            {results && (
              <div className="row g-3 mb-4">
                {[
                  { label: 'Total Conversations', val: results.totalConversations },
                  { label: 'Active', val: results.activeConversations },
                  { label: 'Completed', val: results.completedConversations },
                  { label: 'Callback Requests', val: results.callbackRequests },
                  { label: 'Handovers', val: results.humanHandoverCount },
                  { label: 'Completion Rate', val: `${results.completionRate}%` }
                ].map(m => (
                  <div key={m.label} className="col-md-2 col-sm-4">
                    <div className="card border-0 shadow-sm rounded-4 p-3 text-center">
                      <div className="text-muted small">{m.label}</div>
                      <div className="fs-4 fw-bold">{m.val}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="card border-0 shadow-sm rounded-4 p-4">
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h6 className="fw-bold mb-0">Conversation History</h6>
                <div className="d-flex gap-2">
                  <input
                    className="form-control form-control-sm"
                    placeholder="Search phone or contact..."
                    value={convSearch}
                    onChange={e => setConvSearch(e.target.value)}
                  />
                  <button className="btn btn-sm btn-outline-primary" onClick={loadResults}>Filter</button>
                </div>
              </div>
              <div className="table-responsive">
                <table className="table table-sm align-middle mb-0">
                  <thead className="table-light">
                    <tr>
                      <th>Contact</th>
                      <th>Phone</th>
                      <th>Started</th>
                      <th>Current Step</th>
                      <th>Status</th>
                      <th>Callback</th>
                      <th>Assigned Agent</th>
                    </tr>
                  </thead>
                  <tbody>
                    {conversations.length === 0 ? (
                      <tr><td colSpan={7} className="text-center text-muted py-4">No automation conversations recorded yet.</td></tr>
                    ) : (
                      conversations.map(c => (
                        <tr key={c.id}>
                          <td className="fw-semibold">{c.contact_name?.trim() || 'Customer'}</td>
                          <td>{c.customer_phone}</td>
                          <td className="small text-muted">{new Date(c.started_at).toLocaleString('en-IN')}</td>
                          <td><code>{c.current_step_id}</code></td>
                          <td><span className="badge bg-light text-dark border">{c.status}</span></td>
                          <td>{c.callback_requested ? <span className="badge bg-warning-subtle text-warning">Callback Requested</span> : '-'}</td>
                          <td>{c.assigned_agent_name || 'Unassigned'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
