import React, { useState, useRef, useEffect } from 'react';

/**
 * AiSensy-Style Branching Visual Flow Canvas (Pragati AI Brand Polish)
 * Renders crisp multi-branch flows with orthogonal connectors, rich node cards,
 * inline quick-variable chips, and interactive WhatsApp preview.
 */
export default function AutomationVisualCanvas({
  triggers = { keywords: [], campaignButtons: [] },
  steps = [],
  selectedStepIdx = 0,
  onSelectStep,
  onAddStep,
  onMoveStep,
  onDeleteStep,
  onUpdateStep,
  onUpdateStepAt,
  onCreateLinkedStep,
  serverMedia = [],
  uploadingMedia = false,
  onUploadMedia
}) {
  const [zoom, setZoom] = useState(90);
  const [showInspector, setShowInspector] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const pinchRef = useRef({ active: false, startDist: 0, startZoom: 90 });
  const currentStep = steps[selectedStepIdx] || steps[0];

  useEffect(() => {
    const onFsChange = () => {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      setIsFullscreen(Boolean(fsEl));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  const toggleFullscreen = async () => {
    try {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (!fsEl && containerRef.current) {
        if (containerRef.current.requestFullscreen) {
          await containerRef.current.requestFullscreen();
        } else if (containerRef.current.webkitRequestFullscreen) {
          containerRef.current.webkitRequestFullscreen();
        } else {
          setIsFullscreen(true);
        }
      } else if (fsEl) {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
          document.webkitExitFullscreen();
        }
      } else {
        setIsFullscreen(false);
      }
    } catch {
      setIsFullscreen(v => !v);
    }
  };

  // Trackpad two-finger pinch-to-zoom (fires wheel with ctrlKey=true)
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const handleWheel = (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 5 : -5;
        setZoom(z => Math.min(150, Math.max(50, z + delta)));
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  // Touchscreen two-finger pinch-to-zoom
  const getTouchDistance = (touches) => {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  const handleTouchStart = (e) => {
    if (e.touches.length === 2) {
      pinchRef.current = {
        active: true,
        startDist: getTouchDistance(e.touches),
        startZoom: zoom
      };
    }
  };

  const handleTouchMove = (e) => {
    if (e.touches.length === 2 && pinchRef.current.active && pinchRef.current.startDist > 0) {
      e.preventDefault();
      const dist = getTouchDistance(e.touches);
      const scale = dist / pinchRef.current.startDist;
      const nextZoom = Math.round(pinchRef.current.startZoom * scale);
      setZoom(Math.min(150, Math.max(50, nextZoom)));
    }
  };

  const handleTouchEnd = () => {
    pinchRef.current.active = false;
  };

  const getStepIdxById = (stepId) => steps.findIndex(s => s.id === stepId);

  const typeMeta = (type) => {
    if (type === 'interactive_buttons') return { bg: '#DCFCE7', color: '#15803D', accent: '#16A34A', icon: 'bi-ui-radios', label: 'Buttons' };
    if (type === 'product_library') return { bg: '#EFF6FF', color: '#0066FF', accent: '#0066FF', icon: 'bi-bag-check', label: 'Products' };
    if (type === 'question') return { bg: '#FEF3C7', color: '#B45309', accent: '#F59E0B', icon: 'bi-patch-question', label: 'Question' };
    if (type === 'list') return { bg: '#E0F2FE', color: '#0284C7', accent: '#0284C7', icon: 'bi-list-ul', label: 'List' };
    return { bg: '#F1F5F9', color: '#334155', accent: '#64748B', icon: 'bi-chat-text', label: type || 'Text' };
  };

  const renderTerminalCard = (action) => {
    const map = {
      request_callback: { icon: 'bi-telephone-inbound-fill', bg: '#FFFBEB', border: '#F59E0B', color: '#B45309', title: 'Request Callback', sub: 'Creates Callback Lead' },
      handoff: { icon: 'bi-person-raised-hand', bg: '#EFF6FF', border: '#0066FF', color: '#0048E8', title: 'Human Handover', sub: 'Transfers chat to Team' },
      create_lead: { icon: 'bi-person-check-fill', bg: '#F0FDF4', border: '#22C55E', color: '#15803D', title: 'Create Lead', sub: 'Saves qualified lead' },
      end: { icon: 'bi-stop-circle-fill', bg: '#F8FAFC', border: '#CBD5E1', color: '#475569', title: 'End Conversation', sub: 'Flow completes' }
    };
    const cfg = map[action] || map.end;
    return (
      <div
        className="rounded-4 p-2 px-3 shadow-sm text-center"
        style={{ background: cfg.bg, border: `1.5px solid ${cfg.border}`, minWidth: 185 }}
      >
        <div className="fw-bold small" style={{ color: cfg.color }}>
          <i className={`bi ${cfg.icon} me-1`}></i>{cfg.title}
        </div>
        <div style={{ fontSize: 11, color: '#64748B' }}>{cfg.sub}</div>
      </div>
    );
  };

  const renderedInTree = new Set();

  const renderStepNode = (stepIdx, visited = new Set()) => {
    if (stepIdx < 0 || stepIdx >= steps.length) return null;
    const step = steps[stepIdx];
    if (!step || visited.has(step.id)) return null;

    const nextVisited = new Set(visited);
    nextVisited.add(step.id);
    renderedInTree.add(step.id);

    const isSelected = stepIdx === selectedStepIdx;
    const meta = typeMeta(step.type);
    const buttons = Array.isArray(step.buttons) ? step.buttons : [];

    let linearNextIdx = -1;
    if (buttons.length === 0) {
      if (step.nextAction === 'next_step' && stepIdx + 1 < steps.length) {
        linearNextIdx = stepIdx + 1;
      } else if (step.nextAction === 'go_to_step' && step.nextStepId) {
        linearNextIdx = getStepIdxById(step.nextStepId);
      }
    }

    return (
      <div key={step.id} className="d-flex flex-column align-items-center">
        {/* Step Node Card */}
        <div
          onClick={() => onSelectStep(stepIdx)}
          className="bg-white rounded-4 p-3 text-start transition-all"
          style={{
            width: 285,
            cursor: 'pointer',
            border: isSelected ? '2px solid var(--brand-primary, #0066FF)' : '1px solid #E2E8F0',
            borderTop: `4px solid ${meta.accent}`,
            boxShadow: isSelected
              ? '0 0 0 4px rgba(0, 102, 255, 0.14), 0 12px 24px -6px rgba(15, 23, 42, 0.12)'
              : '0 4px 12px -2px rgba(15, 23, 42, 0.06)'
          }}
        >
          <div className="d-flex justify-content-between align-items-center mb-2 gap-1">
            <div className="d-flex align-items-center gap-1 flex-grow-1 min-w-0">
              <span
                className="badge rounded-pill text-white flex-shrink-0"
                style={{ fontSize: 10, background: isSelected ? 'var(--brand-primary, #0066FF)' : '#0F172A' }}
              >
                #{stepIdx + 1}
              </span>
              {isSelected && onUpdateStepAt ? (
                <input
                  type="text"
                  className="form-control form-control-sm fw-bold py-0 px-1"
                  style={{ fontSize: 12 }}
                  maxLength={60}
                  value={step.name || ''}
                  onClick={e => e.stopPropagation()}
                  onChange={e => onUpdateStepAt(stepIdx, { name: e.target.value })}
                />
              ) : (
                <span className="fw-bold small text-dark text-truncate" style={{ maxWidth: 140 }}>
                  {step.name || `Step ${stepIdx + 1}`}
                </span>
              )}
            </div>
            <span className="badge rounded-pill flex-shrink-0" style={{ background: meta.bg, color: meta.color, fontSize: 10 }}>
              <i className={`bi ${meta.icon} me-1`}></i>{meta.label}
            </span>
          </div>

          {isSelected && onUpdateStepAt ? (
            <textarea
              className="form-control form-control-sm mb-2"
              rows={3}
              maxLength={4096}
              style={{ fontSize: 12, background: '#F8FAFC' }}
              value={step.message || ''}
              onClick={e => e.stopPropagation()}
              onChange={e => onUpdateStepAt(stepIdx, { message: e.target.value })}
              placeholder="Type WhatsApp message..."
            />
          ) : (
            <div
              className="p-2 rounded-3 mb-2 small text-dark"
              style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', whiteSpace: 'pre-wrap', fontSize: 12, lineHeight: 1.4 }}
            >
              {(step.message || 'Empty message...').slice(0, 105)}
              {(step.message || '').length > 105 ? '...' : ''}
            </div>
          )}

          {/* Inline Button & Button Title CRUD directly on Canvas Node */}
          {(buttons.length > 0 || (isSelected && onUpdateStepAt)) && (
            <div className="d-flex flex-column gap-1 mb-2" onClick={e => e.stopPropagation()}>
              {buttons.map((b, bIdx) => (
                <div
                  key={b.id}
                  className="d-flex align-items-center gap-1 px-2 py-1 rounded-2"
                  style={{ background: '#EFF6FF', border: '1px solid #BFDBFE' }}
                >
                  <i className="bi bi-reply-fill text-primary" style={{ fontSize: 11 }}></i>
                  {onUpdateStepAt ? (
                    <input
                      type="text"
                      className="form-control form-control-sm border-0 bg-transparent p-0 fw-semibold text-primary"
                      style={{ fontSize: 11.5, boxShadow: 'none' }}
                      maxLength={20}
                      value={b.title || ''}
                      placeholder="Button title"
                      onChange={e => {
                        const next = [...buttons];
                        next[bIdx] = { ...next[bIdx], title: e.target.value };
                        onUpdateStepAt(stepIdx, { buttons: next });
                      }}
                    />
                  ) : (
                    <span className="fw-semibold text-primary flex-grow-1" style={{ fontSize: 11 }}>{b.title || 'Button'}</span>
                  )}
                  {onCreateLinkedStep && b.nextAction !== 'go_to_step' && (
                    <button
                      type="button"
                      className="btn btn-xs btn-link text-primary p-0 text-decoration-none fw-semibold"
                      style={{ fontSize: 10.5 }}
                      title="Create branch message for this button"
                      onClick={() => onCreateLinkedStep(stepIdx, bIdx, b.title)}
                    >
                      +Msg
                    </button>
                  )}
                  {onUpdateStepAt && (
                    <button
                      type="button"
                      className="btn btn-xs btn-link text-danger p-0 text-decoration-none fw-bold"
                      style={{ fontSize: 12, lineHeight: 1 }}
                      title="Remove button"
                      onClick={() => onUpdateStepAt(stepIdx, { buttons: buttons.filter((_, i) => i !== bIdx) })}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}

              {onUpdateStepAt && buttons.length < 3 && (
                <button
                  type="button"
                  className="btn btn-xs btn-outline-primary py-0 px-2 rounded-2 align-self-start"
                  style={{ fontSize: 11 }}
                  onClick={() => {
                    onSelectStep(stepIdx);
                    onUpdateStepAt(stepIdx, {
                      type: ['interactive_buttons', 'product_library'].includes(step.type) ? step.type : 'interactive_buttons',
                      buttons: [
                        ...buttons,
                        { id: `btn_${Date.now().toString(36)}`, title: `Option ${buttons.length + 1}`, nextAction: 'end', nextStepId: null }
                      ]
                    });
                  }}
                >
                  + Add Button
                </button>
              )}
            </div>
          )}

          <div className="d-flex justify-content-between align-items-center pt-2 border-top">
            <span className="text-muted" style={{ fontSize: 10.5 }}>
              {buttons.length > 0 ? `${buttons.length} Branch(es)` : `Next: ${step.nextAction || 'end'}`}
            </span>
            <div className="d-flex gap-1">
              <button type="button" className="btn btn-xs btn-light border py-0 px-1" title="Move up" onClick={(e) => { e.stopPropagation(); onMoveStep(stepIdx, -1); }}>↑</button>
              <button type="button" className="btn btn-xs btn-light border py-0 px-1" title="Move down" onClick={(e) => { e.stopPropagation(); onMoveStep(stepIdx, 1); }}>↓</button>
              {steps.length > 1 && (
                <button type="button" className="btn btn-xs btn-outline-danger py-0 px-1" title="Delete" onClick={(e) => { e.stopPropagation(); onDeleteStep(stepIdx); }}>
                  <i className="bi bi-trash"></i>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* BRANCHING FOR INTERACTIVE BUTTONS */}
        {buttons.length > 0 && (
          <div className="d-flex flex-column align-items-center">
            <div style={{ width: 2, height: 18, background: '#16A34A' }}></div>
            <div className="d-flex justify-content-center align-items-start gap-4">
              {buttons.map((b, bIdx) => {
                let targetIdx = -1;
                if (b.nextAction === 'go_to_step' && b.nextStepId) {
                  targetIdx = getStepIdxById(b.nextStepId);
                } else if (b.nextAction === 'next_step' && stepIdx + 1 < steps.length) {
                  targetIdx = stepIdx + 1;
                }

                const isFirst = bIdx === 0;
                const isLast = bIdx === buttons.length - 1;
                const showBranchBar = buttons.length > 1;

                return (
                  <div key={b.id} className="d-flex flex-column align-items-center position-relative">
                    {/* Crisp Orthogonal Top Connector Bar */}
                    {showBranchBar && (
                      <div className="w-100 d-flex" style={{ height: 2 }}>
                        <div style={{ flex: 1, background: isFirst ? 'transparent' : '#CBD5E1' }}></div>
                        <div style={{ flex: 1, background: isLast ? 'transparent' : '#CBD5E1' }}></div>
                      </div>
                    )}
                    <div style={{ width: 2, height: 14, background: '#CBD5E1' }}></div>
                    <span
                      className="badge rounded-pill bg-white shadow-sm px-2 py-1 mb-1"
                      style={{ color: '#0066FF', border: '1.5px solid #93C5FD', fontSize: 11 }}
                    >
                      <i className="bi bi-reply-fill me-1"></i>{b.title || 'Button'}
                    </span>
                    <i className="bi bi-caret-down-fill text-secondary mb-1" style={{ fontSize: 11 }}></i>
                    {targetIdx >= 0
                      ? renderStepNode(targetIdx, nextVisited)
                      : renderTerminalCard(b.nextAction)}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* LINEAR NEXT STEP */}
        {buttons.length === 0 && linearNextIdx >= 0 && (
          <>
            <div className="d-flex flex-column align-items-center my-1">
              <div style={{ width: 2, height: 18, background: '#94A3B8' }}></div>
              <i className="bi bi-caret-down-fill text-secondary" style={{ marginTop: -6, fontSize: 11 }}></i>
            </div>
            {renderStepNode(linearNextIdx, nextVisited)}
          </>
        )}

        {buttons.length === 0 && linearNextIdx < 0 && step.nextAction && step.nextAction !== 'next_step' && (
          <>
            <div className="d-flex flex-column align-items-center my-1">
              <div style={{ width: 2, height: 14, background: '#CBD5E1' }}></div>
            </div>
            {renderTerminalCard(step.nextAction)}
          </>
        )}
      </div>
    );
  };

  const unlinkedSteps = steps
    .map((s, idx) => ({ s, idx }))
    .filter(({ s }) => !renderedInTree.has(s.id));

  return (
    <div
      ref={containerRef}
      className="row g-3"
      style={
        isFullscreen
          ? {
              background: '#f1f5f9',
              padding: '16px',
              margin: 0,
              overflowY: 'auto',
              width: '100vw',
              height: '100vh'
            }
          : undefined
      }
    >
      {/* LEFT / CENTER: Branching Visual Canvas */}
      <div className={showInspector && currentStep ? 'col-lg-8' : 'col-12'}>
        <div
          className="card border shadow-sm rounded-4 overflow-hidden position-relative"
          style={{
            minHeight: isFullscreen ? 'calc(100vh - 34px)' : 620,
            backgroundColor: '#F8FAFC',
            backgroundImage: 'radial-gradient(#CBD5E1 1.25px, transparent 1.25px)',
            backgroundSize: '20px 20px'
          }}
        >
          {/* Canvas Toolbar */}
          <div className="d-flex justify-content-between align-items-center px-3 py-2 bg-white border-bottom">
            <div className="d-flex align-items-center gap-2">
              <span
                className="badge rounded-pill px-2 py-1 fw-semibold"
                style={{ background: 'var(--brand-tint, #EFF6FF)', color: 'var(--brand-primary, #0066FF)' }}
              >
                <i className="bi bi-diagram-3 me-1"></i>Visual Flow Canvas
              </span>
              <span className="text-muted small">{steps.length} Node(s)</span>
            </div>
            <div className="d-flex align-items-center gap-2">
              <div className="btn-group btn-group-sm">
                <button type="button" className="btn btn-light border" onClick={() => setZoom(z => Math.max(50, z - 10))}>-</button>
                <span className="btn btn-light border disabled" style={{ fontSize: 12 }}>{zoom}%</span>
                <button type="button" className="btn btn-light border" onClick={() => setZoom(z => Math.min(150, z + 10))}>+</button>
              </div>
              <button
                type="button"
                className="btn text-white btn-sm rounded-3 fw-semibold shadow-sm"
                style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%))', border: 'none' }}
                onClick={onAddStep}
              >
                <i className="bi bi-plus-lg me-1"></i> Add Message Node
              </button>
              <button
                type="button"
                className="btn btn-sm btn-light border rounded-3 fw-semibold"
                onClick={toggleFullscreen}
                title={isFullscreen ? 'Exit Full Screen (Esc)' : 'Open Browser Full Screen'}
              >
                <i className={`bi ${isFullscreen ? 'bi-fullscreen-exit' : 'bi-arrows-fullscreen'} me-1`}></i>
                {isFullscreen ? 'Exit' : 'Full Screen'}
              </button>
            </div>
          </div>

          {/* Floating Sidebar-Style Chevron Toggle (visible on Canvas edge when Inspector is collapsed) */}
          {!showInspector && currentStep && (
            <button
              type="button"
              onClick={() => setShowInspector(true)}
              aria-label="Expand Node Inspector"
              title="Expand Node Inspector"
              className="btn bg-white border shadow-sm rounded-circle d-flex align-items-center justify-content-center"
              style={{
                position: 'absolute',
                right: 12,
                top: 58,
                width: 30,
                height: 30,
                zIndex: 25,
                color: '#475569'
              }}
            >
              <i className="bi bi-chevron-left"></i>
            </button>
          )}

          {/* Scrollable & Pinch-Zoomable Tree */}
          <div
            ref={canvasRef}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            className="p-4 overflow-auto"
            style={{ maxHeight: isFullscreen ? 'calc(100vh - 105px)' : 590, touchAction: 'pan-x pan-y' }}
          >
            <div
              className="d-inline-flex flex-column align-items-center min-w-100"
              style={{
                transform: `scale(${zoom / 100})`,
                transformOrigin: 'top center'
              }}
            >
              {/* START TRIGGER NODE */}
              <div
                className="bg-white rounded-4 shadow-sm p-3 text-start"
                style={{
                  width: 310,
                  border: '1px solid #BFDBFE',
                  borderLeft: '4px solid var(--brand-primary, #0066FF)'
                }}
              >
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <span className="badge text-white rounded-pill" style={{ fontSize: 10, background: 'var(--brand-primary, #0066FF)' }}>
                    <i className="bi bi-lightning-charge-fill me-1"></i>FLOW START
                  </span>
                  <span className="text-muted" style={{ fontSize: 11 }}>Trigger</span>
                </div>
                <div className="fw-bold small text-dark mb-1">Incoming WhatsApp Trigger</div>
                <div className="d-flex flex-wrap gap-1">
                  {(triggers.keywords || []).map(kw => (
                    <span key={kw} className="badge bg-light text-dark border" style={{ fontSize: 11 }}>{kw}</span>
                  ))}
                  {(triggers.campaignButtons || []).map((b, i) => (
                    <span key={i} className="badge bg-primary-subtle text-primary" style={{ fontSize: 11 }}>Btn: {b.title}</span>
                  ))}
                </div>
              </div>

              <div className="d-flex flex-column align-items-center my-1">
                <div style={{ width: 2, height: 18, background: 'var(--brand-primary, #0066FF)' }}></div>
                <i className="bi bi-caret-down-fill" style={{ marginTop: -6, fontSize: 12, color: 'var(--brand-primary, #0066FF)' }}></i>
              </div>

              {steps.length > 0 && renderStepNode(0)}
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT: Node Inspector + Live WhatsApp Preview */}
      {showInspector && currentStep && (
        <div className="col-lg-4">
          <div className="card border-0 shadow-sm rounded-4 p-3 h-100">
            <div className="d-flex justify-content-between align-items-center mb-3 pb-2 border-bottom">
              <div className="d-flex align-items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowInspector(false)}
                  aria-label="Collapse Node Inspector"
                  title="Collapse Node Inspector"
                  className="btn bg-white border shadow-xs rounded-circle d-flex align-items-center justify-content-center"
                  style={{ width: 28, height: 28, color: '#475569', flexShrink: 0 }}
                >
                  <i className="bi bi-chevron-right" style={{ fontSize: 13 }}></i>
                </button>
                <h6 className="fw-bold mb-0">
                  <i className="bi bi-sliders me-2" style={{ color: 'var(--brand-primary, #0066FF)' }}></i>
                  Node Inspector (#{selectedStepIdx + 1})
                </h6>
              </div>
              <span className="badge bg-light text-dark border">{currentStep.type}</span>
            </div>

            <div className="mb-2">
              <label className="form-label small fw-semibold mb-1">Step Name</label>
              <input
                className="form-control form-control-sm"
                maxLength={60}
                value={currentStep.name}
                onChange={e => onUpdateStep({ name: e.target.value })}
              />
            </div>

            <div className="mb-2">
              <label className="form-label small fw-semibold mb-1">Message Type</label>
              <select
                className="form-select form-select-sm"
                value={currentStep.type}
                onChange={e => onUpdateStep({ type: e.target.value })}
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
              <div className="mb-2 p-2 rounded-3 bg-light border">
                <label className="form-label small fw-semibold mb-1">
                  Upload {currentStep.type.charAt(0).toUpperCase() + currentStep.type.slice(1)} (Server)
                </label>
                <input
                  type="file"
                  className="form-control form-control-sm mb-1"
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
                    if (f && onUploadMedia) onUploadMedia(f, selectedStepIdx);
                    e.target.value = '';
                  }}
                />
                {uploadingMedia && <div className="small text-primary mb-1">Uploading to server...</div>}
                {serverMedia.length > 0 && (
                  <select
                    className="form-select form-select-sm mb-1"
                    value={currentStep.mediaUrl || ''}
                    onChange={e => onUpdateStep({ mediaUrl: e.target.value })}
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
                  onChange={e => onUpdateStep({ mediaUrl: e.target.value })}
                />
              </div>
            )}

            <div className="mb-2">
              <div className="d-flex justify-content-between align-items-center mb-1">
                <label className="form-label small fw-semibold mb-0">Message Content</label>
                <div className="d-flex gap-1">
                  {['{{name}}', '{{city}}'].map(v => (
                    <button
                      key={v}
                      type="button"
                      className="btn btn-xs btn-light border py-0 px-1"
                      style={{ fontSize: 10.5 }}
                      onClick={() => onUpdateStep({ message: `${currentStep.message || ''} ${v}`.trim() })}
                    >
                      +{v}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                className="form-control form-control-sm"
                rows={4}
                maxLength={4096}
                value={currentStep.message}
                onChange={e => onUpdateStep({ message: e.target.value })}
              />
            </div>

            {['interactive_buttons', 'product_library'].includes(currentStep.type) && (
              <div className="mb-2">
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <label className="form-label small fw-semibold mb-0">Button Branches (max 3)</label>
                  {(currentStep.buttons || []).length < 3 && (
                    <button
                      type="button"
                      className="btn btn-xs btn-outline-primary py-0 px-2"
                      onClick={() => onUpdateStep({
                        buttons: [...(currentStep.buttons || []), { id: `btn_${Date.now().toString(36)}`, title: 'Option', nextAction: 'end', nextStepId: null }]
                      })}
                    >
                      + Button
                    </button>
                  )}
                </div>
                {(currentStep.buttons || []).map((b, bIdx) => (
                  <div key={b.id} className="border rounded-3 p-2 mb-2 bg-light">
                    <div className="d-flex gap-1 mb-1">
                      <input
                        className="form-control form-control-sm"
                        maxLength={20}
                        placeholder="Button title"
                        value={b.title}
                        onChange={e => {
                          const next = [...currentStep.buttons];
                          next[bIdx] = { ...next[bIdx], title: e.target.value };
                          onUpdateStep({ buttons: next });
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-danger"
                        onClick={() => onUpdateStep({ buttons: currentStep.buttons.filter((_, i) => i !== bIdx) })}
                      >
                        ×
                      </button>
                    </div>
                    <select
                      className="form-select form-select-sm mb-1"
                      value={b.nextAction}
                      onChange={e => {
                        const next = [...currentStep.buttons];
                        next[bIdx] = { ...next[bIdx], nextAction: e.target.value };
                        onUpdateStep({ buttons: next });
                      }}
                    >
                      <option value="go_to_step">Go to Specific Message</option>
                      <option value="next_step">Go to Next Step</option>
                      <option value="request_callback">Request Callback</option>
                      <option value="create_lead">Create Lead</option>
                      <option value="handoff">Transfer to Human</option>
                      <option value="end">End Conversation</option>
                    </select>
                    {b.nextAction === 'go_to_step' && (
                      <div className="d-flex gap-1">
                        <select
                          className="form-select form-select-sm"
                          value={b.nextStepId || ''}
                          onChange={e => {
                            const next = [...currentStep.buttons];
                            next[bIdx] = { ...next[bIdx], nextStepId: e.target.value };
                            onUpdateStep({ buttons: next });
                          }}
                        >
                          <option value="">-- Select Target Message --</option>
                          {steps.map((st, sIdx) => (
                            <option key={st.id} value={st.id}>#{sIdx + 1} {st.name}</option>
                          ))}
                        </select>
                        {onCreateLinkedStep && (
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-primary text-nowrap"
                            title="Create a new separate message for this button"
                            onClick={() => onCreateLinkedStep(selectedStepIdx, bIdx, b.title)}
                          >
                            + New
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="mt-2 pt-2 border-top">
              <div className="small fw-semibold text-muted mb-1">WhatsApp Preview</div>
              <div className="p-2 rounded-3" style={{ background: '#EFEAE2' }}>
                <div className="bg-white rounded-3 p-2 small shadow-sm" style={{ whiteSpace: 'pre-wrap' }}>
                  {currentStep.type === 'image' && currentStep.mediaUrl && (
                    <img src={currentStep.mediaUrl} alt="Preview" className="img-fluid rounded-2 mb-2" style={{ maxHeight: 140, width: '100%', objectFit: 'cover' }} />
                  )}
                  {currentStep.type === 'video' && currentStep.mediaUrl && (
                    <video src={currentStep.mediaUrl} controls className="w-100 rounded-2 mb-2" style={{ maxHeight: 140 }} />
                  )}
                  {currentStep.type === 'document' && currentStep.mediaUrl && (
                    <div className="p-2 rounded-2 bg-light border mb-2 small text-truncate">
                      <i className="bi bi-file-earmark-pdf text-danger me-1"></i>{currentStep.mediaUrl}
                    </div>
                  )}
                  {(currentStep.message || '').replace(/\{\{name\}\}/g, 'Rahul').replace(/\{\{city\}\}/g, 'Pune')}
                  {(currentStep.buttons || []).length > 0 && (
                    <div className="mt-2 pt-2 border-top d-flex flex-column gap-1">
                      {currentStep.buttons.map(b => (
                        <div key={b.id} className="text-center text-primary fw-semibold py-1 border rounded-2 bg-light" style={{ fontSize: 11.5 }}>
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
  );
}
