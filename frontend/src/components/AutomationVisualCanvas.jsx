import React, { useState } from 'react';

/**
 * AiSensy-Style Visual Flow Canvas for WhatsApp Automation Steps
 * Shares the exact same steps & triggers state with Classic Editor.
 */
export default function AutomationVisualCanvas({
  triggers = { keywords: [], campaignButtons: [] },
  steps = [],
  selectedStepIdx = 0,
  onSelectStep,
  onAddStep,
  onMoveStep,
  onDeleteStep,
  onUpdateStep
}) {
  const [zoom, setZoom] = useState(100);
  const currentStep = steps[selectedStepIdx] || steps[0];

  const getStepTitleById = (stepId) => {
    const found = steps.find(s => s.id === stepId);
    return found ? found.name : stepId;
  };

  const formatActionLabel = (action, nextStepId, idx) => {
    if (action === 'next_step') return steps[idx + 1] ? `→ ${steps[idx + 1].name}` : '→ End';
    if (action === 'go_to_step') return nextStepId ? `→ ${getStepTitleById(nextStepId)}` : '→ Select step';
    if (action === 'request_callback') return '📞 Request Callback';
    if (action === 'create_lead') return '👤 Create Lead';
    if (action === 'handoff') return '🙋 Human Handover';
    return '⏹ End Flow';
  };

  const typeBadgeColor = (type) => {
    if (type === 'interactive_buttons') return { bg: '#DCFCE7', color: '#15803D', label: 'Buttons' };
    if (type === 'product_library') return { bg: '#EFF6FF', color: '#0066FF', label: 'Product Library' };
    if (type === 'question') return { bg: '#FEF3C7', color: '#B45309', label: 'Question' };
    if (type === 'list') return { bg: '#E0F2FE', color: '#0284C7', label: 'List' };
    return { bg: '#F1F5F9', color: '#475569', label: type || 'Text' };
  };

  return (
    <div className="row g-3">
      {/* LEFT / CENTER: Dotted Visual Flow Canvas */}
      <div className="col-lg-8">
        <div
          className="card border shadow-sm rounded-4 overflow-hidden position-relative"
          style={{
            minHeight: 560,
            backgroundColor: '#f8fafc',
            backgroundImage: 'radial-gradient(#cbd5e1 1.2px, transparent 1.2px)',
            backgroundSize: '20px 20px'
          }}
        >
          {/* Floating Canvas Toolbar */}
          <div className="d-flex justify-content-between align-items-center px-3 py-2 bg-white border-bottom">
            <div className="d-flex align-items-center gap-2">
              <span className="badge bg-success-subtle text-success rounded-pill px-2 py-1">
                <i className="bi bi-diagram-3 me-1"></i>AiSensy Visual Flow
              </span>
              <span className="text-muted small">{steps.length} Node(s)</span>
            </div>
            <div className="d-flex align-items-center gap-2">
              <div className="btn-group btn-group-sm">
                <button type="button" className="btn btn-light border" onClick={() => setZoom(z => Math.max(75, z - 10))}>-</button>
                <span className="btn btn-light border disabled" style={{ fontSize: 12 }}>{zoom}%</span>
                <button type="button" className="btn btn-light border" onClick={() => setZoom(z => Math.min(115, z + 10))}>+</button>
              </div>
              <button type="button" className="btn btn-success btn-sm rounded-3 fw-semibold" onClick={onAddStep}>
                <i className="bi bi-plus-lg me-1"></i> Add Message Node
              </button>
            </div>
          </div>

          {/* Flow Nodes Tree */}
          <div
            className="p-4 d-flex flex-column align-items-center overflow-auto"
            style={{
              maxHeight: 540,
              transform: `scale(${zoom / 100})`,
              transformOrigin: 'top center'
            }}
          >
            {/* START TRIGGER NODE */}
            <div
              className="bg-white rounded-4 shadow-sm border p-3 text-start"
              style={{ width: 340, borderLeft: '4px solid #16a34a' }}
            >
              <div className="d-flex justify-content-between align-items-center mb-1">
                <span className="badge bg-success text-white rounded-pill" style={{ fontSize: 10 }}>
                  <i className="bi bi-lightning-charge-fill me-1"></i>FLOW START
                </span>
                <span className="text-muted" style={{ fontSize: 11 }}>Trigger</span>
              </div>
              <div className="fw-bold small text-dark mb-1">Incoming WhatsApp Trigger</div>
              <div className="d-flex flex-wrap gap-1">
                {(triggers.keywords || []).map(kw => (
                  <span key={kw} className="badge bg-light text-dark border" style={{ fontSize: 11 }}>
                    {kw}
                  </span>
                ))}
                {(triggers.campaignButtons || []).map((b, i) => (
                  <span key={i} className="badge bg-primary-subtle text-primary" style={{ fontSize: 11 }}>
                    Btn: {b.title}
                  </span>
                ))}
                {(triggers.keywords || []).length === 0 && (triggers.campaignButtons || []).length === 0 && (
                  <span className="text-muted" style={{ fontSize: 11 }}>No trigger configured yet</span>
                )}
              </div>
            </div>

            {/* Connector Line */}
            <div className="d-flex flex-column align-items-center my-1">
              <div style={{ width: 2, height: 18, background: '#16a34a' }}></div>
              <i className="bi bi-caret-down-fill text-success" style={{ marginTop: -6, fontSize: 12 }}></i>
            </div>

            {/* STEP NODES */}
            {steps.map((step, idx) => {
              const isSelected = idx === selectedStepIdx;
              const badge = typeBadgeColor(step.type);
              const buttons = Array.isArray(step.buttons) ? step.buttons : [];

              return (
                <React.Fragment key={step.id}>
                  <div
                    onClick={() => onSelectStep(idx)}
                    className={`bg-white rounded-4 shadow-sm p-3 text-start transition-all ${
                      isSelected ? 'border border-2 border-success' : 'border'
                    }`}
                    style={{ width: 380, cursor: 'pointer' }}
                  >
                    <div className="d-flex justify-content-between align-items-center mb-2">
                      <div className="d-flex align-items-center gap-2">
                        <span className="badge rounded-pill bg-dark text-white" style={{ fontSize: 10 }}>
                          #{idx + 1}
                        </span>
                        <span className="fw-bold small text-dark">{step.name || `Step ${idx + 1}`}</span>
                      </div>
                      <span
                        className="badge rounded-pill"
                        style={{ background: badge.bg, color: badge.color, fontSize: 10.5 }}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <div
                      className="p-2 rounded-3 mb-2 small text-dark"
                      style={{ background: '#f8fafc', border: '1px solid #e2e8f0', whiteSpace: 'pre-wrap' }}
                    >
                      {(step.message || 'Empty message...').slice(0, 140)}
                      {(step.message || '').length > 140 ? '...' : ''}
                    </div>

                    {/* Interactive Button Ports */}
                    {buttons.length > 0 && (
                      <div className="d-flex flex-column gap-1 mb-2">
                        {buttons.map(b => (
                          <div
                            key={b.id}
                            className="d-flex justify-content-between align-items-center px-2 py-1 rounded-2 border bg-white"
                            style={{ fontSize: 11.5 }}
                          >
                            <span className="fw-semibold text-primary">
                              <i className="bi bi-reply-fill me-1"></i>{b.title || 'Button'}
                            </span>
                            <span className="text-muted">
                              {formatActionLabel(b.nextAction, b.nextStepId, idx)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Node Footer */}
                    <div className="d-flex justify-content-between align-items-center pt-2 border-top">
                      <span className="text-muted" style={{ fontSize: 11 }}>
                        Default: <strong>{formatActionLabel(step.nextAction, step.nextStepId, idx)}</strong>
                      </span>
                      <div className="d-flex gap-1">
                        <button
                          type="button"
                          className="btn btn-xs btn-light border py-0 px-1"
                          onClick={(e) => { e.stopPropagation(); onMoveStep(idx, -1); }}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs btn-light border py-0 px-1"
                          onClick={(e) => { e.stopPropagation(); onMoveStep(idx, 1); }}
                        >
                          ↓
                        </button>
                        {steps.length > 1 && (
                          <button
                            type="button"
                            className="btn btn-xs btn-outline-danger py-0 px-1"
                            onClick={(e) => { e.stopPropagation(); onDeleteStep(idx); }}
                          >
                            <i className="bi bi-trash"></i>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Connector to next node */}
                  {idx < steps.length - 1 && (
                    <div className="d-flex flex-column align-items-center my-1">
                      <div style={{ width: 2, height: 20, background: '#94a3b8' }}></div>
                      <i className="bi bi-caret-down-fill text-secondary" style={{ marginTop: -6, fontSize: 12 }}></i>
                    </div>
                  )}
                </React.Fragment>
              );
            })}

            {/* Bottom Quick Add Node Button */}
            <button
              type="button"
              className="btn btn-outline-success btn-sm rounded-pill px-3 mt-3 bg-white shadow-sm"
              onClick={onAddStep}
            >
              <i className="bi bi-plus-circle me-1"></i> Add Next Step
            </button>
          </div>
        </div>
      </div>

      {/* RIGHT: Node Inspector + Live WhatsApp Preview */}
      <div className="col-lg-4">
        {currentStep && (
          <div className="card border-0 shadow-sm rounded-4 p-3 h-100">
            <div className="d-flex justify-content-between align-items-center mb-3 pb-2 border-bottom">
              <h6 className="fw-bold mb-0">
                <i className="bi bi-sliders me-2 text-success"></i>Node Inspector (#{selectedStepIdx + 1})
              </h6>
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

            <div className="mb-2">
              <label className="form-label small fw-semibold mb-1">Message Content</label>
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
                  <label className="form-label small fw-semibold mb-0">Buttons (max 3)</label>
                  {(currentStep.buttons || []).length < 3 && (
                    <button
                      type="button"
                      className="btn btn-xs btn-outline-success py-0 px-2"
                      onClick={() => onUpdateStep({
                        buttons: [...(currentStep.buttons || []), { id: `btn_${Date.now().toString(36)}`, title: 'Option', nextAction: 'end', nextStepId: null }]
                      })}
                    >
                      + Button
                    </button>
                  )}
                </div>
                {(currentStep.buttons || []).map((b, bIdx) => (
                  <div key={b.id} className="border rounded-2 p-2 mb-1 bg-light">
                    <div className="d-flex gap-1 mb-1">
                      <input
                        className="form-control form-control-sm"
                        maxLength={20}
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
                      className="form-select form-select-sm"
                      value={b.nextAction}
                      onChange={e => {
                        const next = [...currentStep.buttons];
                        next[bIdx] = { ...next[bIdx], nextAction: e.target.value };
                        onUpdateStep({ buttons: next });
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
                ))}
              </div>
            )}

            <div className="mt-2 pt-2 border-top">
              <div className="small fw-semibold text-muted mb-1">WhatsApp Preview</div>
              <div className="p-2 rounded-3" style={{ background: '#efeae2' }}>
                <div className="bg-white rounded-3 p-2 small shadow-sm" style={{ whiteSpace: 'pre-wrap' }}>
                  {(currentStep.message || '').replace(/\{\{name\}\}/g, 'Rahul').replace(/\{\{city\}\}/g, 'Pune')}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
