import React, { useState, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';

const EMPTY_BUTTON = () => ({
  label: '',
  url: '',
  action_type: 'none',
  automation_id: '',
  lead_status: '',
  tag_name: '',
  assign_user_id: ''
});

export default function InteractiveButtons() {
  const { onToggleSidebar } = useOutletContext() || {};

  const [sets, setSets] = useState([]);
  const [automations, setAutomations] = useState([]);
  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Pagination
  const [page, setPage] = useState(1);
  const pageSize = 8;

  // Create/Edit Modal
  const [showModal, setShowModal] = useState(false);
  const [editingSet, setEditingSet] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    set_type: 'Quick Reply',
    delivery_type: 'Buttons',
    header_text: '',
    body_text: '',
    footer_text: '',
    buttons: [EMPTY_BUTTON()]
  });

  // Analytics Modal
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [analytics, setAnalytics] = useState(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);

  useEffect(() => {
    loadAll();
  }, []);

  async function loadAll() {
    setLoading(true);
    try {
      const [setsRes, autoRes, usersRes] = await Promise.all([
        api.get('/interactive-buttons'),
        api.get('/automations').catch(() => ({ data: { data: [] } })),
        api.get('/users').catch(() => ({ data: { data: [] } }))
      ]);
      setSets(setsRes.data?.data || []);
      setAutomations(autoRes.data?.data || []);
      setAgents(usersRes.data?.data?.users || usersRes.data?.data || []);
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.message || 'Failed to load interactive buttons.' });
    } finally {
      setLoading(false);
    }
  }

  function openCreateModal() {
    setEditingSet(null);
    setForm({
      name: '',
      set_type: 'Quick Reply',
      delivery_type: 'Buttons',
      header_text: '',
      body_text: '',
      footer_text: '',
      buttons: [
        { ...EMPTY_BUTTON(), label: '👍 Interested' },
        { ...EMPTY_BUTTON(), label: '👎 Not Interested' }
      ]
    });
    setShowModal(true);
  }

  function openEditModal(item) {
    setEditingSet(item);
    setForm({
      name: item.name || '',
      set_type: item.set_type || 'Quick Reply',
      delivery_type: item.delivery_type || 'Buttons',
      header_text: item.header_text || '',
      body_text: item.body_text || '',
      footer_text: item.footer_text || '',
      buttons: (item.buttons || []).length > 0
        ? item.buttons.map((b) => ({
            id: b.id,
            stable_button_id: b.stable_button_id,
            label: b.label || '',
            url: b.url || '',
            action_type: b.action_type || 'none',
            automation_id: b.automation_id ? String(b.automation_id) : '',
            lead_status: b.lead_status || '',
            tag_name: b.tag_name || '',
            assign_user_id: b.assign_user_id ? String(b.assign_user_id) : ''
          }))
        : [EMPTY_BUTTON()]
    });
    setShowModal(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setFeedback({ type: '', text: '' });
    try {
      if (editingSet) {
        await api.put(`/interactive-buttons/${editingSet.id}`, form);
        setFeedback({ type: 'success', text: 'Interactive button set updated!' });
      } else {
        await api.post('/interactive-buttons', form);
        setFeedback({ type: 'success', text: 'Interactive button set created!' });
      }
      setShowModal(false);
      loadAll();
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.message || err.response?.data?.error?.message || 'Failed to save button set.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleDuplicate(id) {
    try {
      await api.post(`/interactive-buttons/${id}/duplicate`);
      setFeedback({ type: 'success', text: 'Button set duplicated.' });
      loadAll();
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to duplicate button set.' });
    }
  }

  async function handleDelete(item) {
    if (!window.confirm(`Delete button set "${item.name}"?`)) return;
    try {
      await api.delete(`/interactive-buttons/${item.id}`);
      setFeedback({ type: 'success', text: 'Button set deleted.' });
      loadAll();
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to delete button set.' });
    }
  }

  async function openAnalyticsModal() {
    setShowAnalytics(true);
    setLoadingAnalytics(true);
    try {
      const res = await api.get('/interactive-buttons/analytics');
      setAnalytics(res.data?.data || null);
    } catch {
      setAnalytics(null);
    } finally {
      setLoadingAnalytics(false);
    }
  }

  const maxBtns = form.set_type === 'CTA Link' ? 2 : 3;
  const maxLabelChars = form.set_type === 'CTA Link' ? 25 : 20;

  const totalPages = Math.max(1, Math.ceil(sets.length / pageSize));
  const pagedSets = sets.slice((page - 1) * pageSize, page * pageSize);

  const typeBadge = (t) => {
    if (t === 'Feedback') return { bg: '#16A34A', color: '#FFFFFF' };
    if (t === 'CTA Link') return { bg: '#7C3AED', color: '#FFFFFF' };
    return { bg: '#0EA5E9', color: '#FFFFFF' };
  };

  return (
    <div style={{ background: '#F8FAFC', minHeight: '100vh' }}>
      <AiwavoHeader
        title="Interactive Buttons"
        subtitle="Create reusable WhatsApp reply & CTA button sets, track taps, and trigger automations."
        onToggleSidebar={onToggleSidebar}
      />

      <div className="p-4" style={{ maxWidth: 1400, margin: '0 auto' }}>
        {feedback.text && (
          <div className={`alert alert-${feedback.type || 'info'} border-0 shadow-sm rounded-3 d-flex justify-content-between align-items-center mb-3`}>
            <span>{feedback.text}</span>
            <button type="button" className="btn-close btn-sm" onClick={() => setFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        <div className="row g-4 align-items-start">
          {/* LEFT: Interactive Buttons Table Card */}
          <div className="col-12 col-xl-8">
            <div className="bg-white rounded-4 overflow-hidden" style={{ border: '1px solid #E2E8F0', boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)' }}>
              <div className="px-4 py-3 border-bottom d-flex flex-wrap justify-content-between align-items-center gap-2">
                <h5 className="fw-bold mb-0 text-dark">Interactive Buttons</h5>
                <div className="d-flex align-items-center gap-2">
                  <button
                    type="button"
                    onClick={openAnalyticsModal}
                    className="btn btn-sm btn-outline-success rounded-3 px-3 py-2 fw-semibold d-flex align-items-center gap-2"
                  >
                    <i className="bi bi-bar-chart-line"></i>
                    <span>Analytics</span>
                  </button>
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="btn btn-sm border-0 rounded-3 px-3 py-2 fw-semibold text-white d-flex align-items-center gap-2"
                    style={{
                      background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))',
                      boxShadow: '0 4px 12px rgba(0, 168, 68, 0.25)'
                    }}
                  >
                    <i className="bi bi-plus-lg"></i>
                    <span>New button set</span>
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="text-center py-5 text-muted">
                  <div className="spinner-border spinner-border-sm text-success me-2"></div>
                  Loading interactive buttons...
                </div>
              ) : sets.length === 0 ? (
                <div className="text-center py-5 px-3">
                  <div className="mx-auto mb-3 rounded-4 d-flex align-items-center justify-content-center" style={{ width: 60, height: 60, background: '#ECFDF5', color: '#00A844' }}>
                    <i className="bi bi-ui-radios fs-2"></i>
                  </div>
                  <h6 className="fw-bold text-dark mb-1">No Interactive Button Sets Yet</h6>
                  <p className="text-muted small mb-3">Create a Quick Reply, Feedback, or CTA Link button set to send in Inbox or trigger Automations.</p>
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="btn btn-sm border-0 rounded-3 px-4 py-2 text-white fw-semibold"
                    style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))' }}
                  >
                    <i className="bi bi-plus-lg me-1"></i> New button set
                  </button>
                </div>
              ) : (
                <>
                  <div className="table-responsive">
                    <table className="table table-hover align-middle mb-0">
                      <thead style={{ background: '#F8FAFC' }}>
                        <tr style={{ fontSize: 12.5, color: '#334155' }}>
                          <th className="ps-4 py-3 fw-semibold">Name</th>
                          <th className="py-3 fw-semibold">Type</th>
                          <th className="py-3 fw-semibold">Delivery</th>
                          <th className="py-3 fw-semibold">Options</th>
                          <th className="py-3 fw-semibold">Taps</th>
                          <th className="pe-4 py-3 fw-semibold text-end">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pagedSets.map((item) => {
                          const tb = typeBadge(item.set_type);
                          const hasAutomation = (item.buttons || []).some((b) => b.action_type === 'start_automation' && b.automation_id);
                          return (
                            <tr key={item.id}>
                              <td className="ps-4 py-3">
                                <div className="fw-semibold text-dark">{item.name}</div>
                                {hasAutomation && (
                                  <span className="badge bg-success-subtle text-success border border-success-subtle mt-1" style={{ fontSize: 10.5 }}>
                                    <i className="bi bi-diagram-3 me-1"></i>Starts Automation
                                  </span>
                                )}
                              </td>
                              <td className="py-3">
                                <span className="badge rounded-2 px-2 py-1 fw-semibold" style={{ background: tb.bg, color: tb.color, fontSize: 11.5 }}>
                                  {item.set_type}
                                </span>
                              </td>
                              <td className="py-3">
                                <span className="badge rounded-2 px-2 py-1 fw-semibold" style={{ background: '#0EA5E9', color: '#FFFFFF', fontSize: 11.5 }}>
                                  {item.delivery_type}
                                </span>
                              </td>
                              <td className="py-3 fw-semibold text-dark">{item.options_count}</td>
                              <td className="py-3 fw-semibold text-dark">{item.total_taps}</td>
                              <td className="pe-4 py-3 text-end">
                                <div className="d-inline-flex gap-2">
                                  <button type="button" className="btn btn-sm btn-link p-1 text-success" title="Edit" onClick={() => openEditModal(item)}>
                                    <i className="bi bi-pencil"></i>
                                  </button>
                                  <button type="button" className="btn btn-sm btn-link p-1 text-success" title="Duplicate" onClick={() => handleDuplicate(item.id)}>
                                    <i className="bi bi-copy"></i>
                                  </button>
                                  <button type="button" className="btn btn-sm btn-link p-1 text-danger" title="Delete" onClick={() => handleDelete(item)}>
                                    <i className="bi bi-trash"></i>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination */}
                  <div className="py-3 border-top d-flex justify-content-center align-items-center gap-2">
                    <button type="button" className="btn btn-sm btn-light border-0 text-muted" disabled={page <= 1} onClick={() => setPage(1)}>&laquo;</button>
                    <button type="button" className="btn btn-sm btn-light border-0 text-muted" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>&lsaquo;</button>
                    <span className="badge rounded-circle d-inline-flex align-items-center justify-content-center fw-bold" style={{ width: 28, height: 28, background: '#ECFDF5', color: '#00A844' }}>
                      {page}
                    </span>
                    <button type="button" className="btn btn-sm btn-light border-0 text-muted" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>&rsaquo;</button>
                    <button type="button" className="btn btn-sm btn-light border-0 text-muted" disabled={page >= totalPages} onClick={() => setPage(totalPages)}>&raquo;</button>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* RIGHT: How interactive buttons work */}
          <div className="col-12 col-xl-4">
            <div className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0', boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)' }}>
              <h6 className="fw-bold text-dark d-flex align-items-center gap-2 mb-2">
                <i className="bi bi-info-circle text-success"></i>
                <span>How interactive buttons work</span>
              </h6>
              <p className="text-secondary small mb-3" style={{ lineHeight: 1.55 }}>
                Buttons let a customer answer with a tap instead of typing. Every tap is recorded against the contact and can update their lead status, tag them, assign the conversation, or <strong>start an Automation flow</strong>.
              </p>

              <div className="mb-3">
                <div className="fw-bold text-dark small mb-1">Where they can be used</div>
                <p className="text-secondary small mb-0" style={{ lineHeight: 1.55 }}>
                  Inside the 24-hour window you can send buttons straight from the inbox. To reach contacts outside that window the buttons must be attached to a template and approved by Meta first.
                </p>
              </div>

              <div className="mb-3">
                <div className="fw-bold text-dark small mb-1">Three buttons maximum</div>
                <p className="text-secondary small mb-0" style={{ lineHeight: 1.55 }}>
                  WhatsApp allows at most 3 reply buttons per message, and each label is capped at 20 characters. The form stops you before Meta would reject the send.
                </p>
              </div>

              <div className="mb-3">
                <div className="fw-bold text-dark small mb-1">CTA links are separate</div>
                <p className="text-secondary small mb-0" style={{ lineHeight: 1.55 }}>
                  A link button is a different kind of WhatsApp message and cannot sit alongside reply buttons. Create a separate set for it — clicks are counted through a tracking redirect.
                </p>
              </div>

              <div className="mb-3">
                <div className="fw-bold text-dark small mb-1">IDs, not labels</div>
                <p className="text-secondary small mb-0" style={{ lineHeight: 1.55 }}>
                  Each button keeps a stable ID so reporting survives a rename. Editing a set never rewrites the record of taps that already happened.
                </p>
              </div>

              <div className="p-3 rounded-3" style={{ background: '#F8FAFC', borderLeft: '3px solid #00A844' }}>
                <p className="text-secondary small mb-0" style={{ lineHeight: 1.5 }}>
                  Attaching a set to a template that Meta has already approved requires submitting a new template — approved templates cannot be edited.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* CREATE / EDIT BUTTON SET MODAL */}
      {showModal && (
        <div className="modal d-block" style={{ background: 'rgba(15, 23, 42, 0.55)', overflowY: 'auto' }}>
          <div className="modal-dialog modal-xl modal-dialog-centered" style={{ maxWidth: 960 }}>
            <div className="modal-content border-0 shadow-lg rounded-4 overflow-hidden">
              <div className="modal-header border-0 px-4 pt-4 pb-2">
                <h5 className="modal-title fw-bold text-dark">
                  {editingSet ? 'Edit button set' : 'New button set'}
                </h5>
                <button type="button" className="btn-close" onClick={() => setShowModal(false)}></button>
              </div>
              <form onSubmit={handleSave}>
                <div className="modal-body px-4 py-3" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
                  <div className="row g-4 align-items-start">
                    {/* LEFT COLUMN: Form Controls */}
                    <div className="col-12 col-lg-7">
                      <div className="mb-3">
                        <label className="form-label small fw-semibold text-dark mb-1">Name *</label>
                        <input
                          className="form-control rounded-3"
                          placeholder="Property interest"
                          value={form.name}
                          onChange={(e) => setForm({ ...form, name: e.target.value })}
                          required
                        />
                        <div className="form-text" style={{ fontSize: 11.5 }}>
                          Internal only — customers never see this.
                        </div>
                      </div>

                      <div className="mb-3">
                        <label className="form-label small fw-semibold text-dark mb-1">Component type</label>
                        <select
                          className="form-select rounded-3"
                          value={form.set_type}
                          onChange={(e) => {
                            const nextType = e.target.value;
                            const limit = nextType === 'CTA Link' ? 2 : 3;
                            setForm({
                              ...form,
                              set_type: nextType,
                              delivery_type: nextType === 'CTA Link' ? 'CTA' : form.delivery_type,
                              buttons: form.buttons.slice(0, limit)
                            });
                          }}
                        >
                          <option value="Quick Reply">Quick Reply</option>
                          <option value="Feedback">Feedback</option>
                          <option value="CTA Link">CTA Link</option>
                        </select>
                        <div className="form-text" style={{ fontSize: 11.5 }}>
                          {form.set_type === 'CTA Link'
                            ? 'Trackable link buttons (separate from reply buttons).'
                            : 'Options that capture intent and can update the contact.'}
                        </div>
                      </div>

                      {form.set_type !== 'CTA Link' && (
                        <div className="mb-3">
                          <label className="form-label small fw-semibold text-dark mb-1 d-block">Delivery</label>
                          <div className="btn-group mb-2" role="group">
                            {['Buttons', 'Keyword list'].map((mode) => {
                              const active = form.delivery_type === mode;
                              return (
                                <button
                                  key={mode}
                                  type="button"
                                  onClick={() => setForm({ ...form, delivery_type: mode })}
                                  className="btn btn-sm fw-semibold px-3 py-2"
                                  style={{
                                    background: active ? '#22C55E' : '#FFFFFF',
                                    color: active ? '#FFFFFF' : '#334155',
                                    border: active ? '1px solid #22C55E' : '1px solid #CBD5E1'
                                  }}
                                >
                                  {mode}
                                </button>
                              );
                            })}
                          </div>
                          <div className="text-muted" style={{ fontSize: 11.5, lineHeight: 1.45 }}>
                            Tappable buttons. WhatsApp allows 3 at most, and only inside the 24-hour window unless carried by an approved template.
                          </div>
                          <div className="text-muted mt-1" style={{ fontSize: 11.5, lineHeight: 1.45 }}>
                            <i className="bi bi-info-circle me-1"></i>
                            WhatsApp leaves buttons tappable even after they are used. Only a recipient&apos;s <strong>first answer per message</strong> counts — later taps still show in the inbox but change nothing.
                          </div>
                        </div>
                      )}

                      <div className="mb-3">
                        <label className="form-label small fw-semibold text-dark mb-1">Message text</label>
                        <textarea
                          className="form-control rounded-3"
                          rows={3}
                          placeholder="Are you interested in this property?"
                          value={form.body_text}
                          onChange={(e) => setForm({ ...form, body_text: e.target.value })}
                          required
                        />
                      </div>

                      <div className="d-flex justify-content-between align-items-center mb-2 mt-3">
                        <label className="form-label small fw-bold text-dark mb-0">Buttons</label>
                        {form.buttons.length < maxBtns && (
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-success rounded-3 px-3 fw-semibold"
                            onClick={() => setForm({ ...form, buttons: [...form.buttons, EMPTY_BUTTON()] })}
                          >
                            + Add button
                          </button>
                        )}
                      </div>

                      <div className="d-flex flex-column gap-2">
                        {form.buttons.map((btn, idx) => (
                          <div key={idx} className="p-3 rounded-3 border bg-white">
                            <div className="d-flex justify-content-between align-items-center mb-2">
                              <span className="small fw-semibold text-secondary">Button {idx + 1}</span>
                              <div className="d-flex align-items-center gap-2">
                                <button
                                  type="button"
                                  className="btn btn-sm btn-link p-0 text-success"
                                  disabled={idx === 0}
                                  title="Move Up"
                                  onClick={() => {
                                    const next = [...form.buttons];
                                    [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                    setForm({ ...form, buttons: next });
                                  }}
                                >
                                  <i className="bi bi-arrow-up"></i>
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-link p-0 text-success"
                                  disabled={idx === form.buttons.length - 1}
                                  title="Move Down"
                                  onClick={() => {
                                    const next = [...form.buttons];
                                    [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                                    setForm({ ...form, buttons: next });
                                  }}
                                >
                                  <i className="bi bi-arrow-down"></i>
                                </button>
                                {form.buttons.length > 1 && (
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-link p-0 text-danger"
                                    title="Remove"
                                    onClick={() => setForm({ ...form, buttons: form.buttons.filter((_, i) => i !== idx) })}
                                  >
                                    <i className="bi bi-trash"></i>
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="row g-2 mb-2">
                              <div className="col-md-6">
                                <label className="form-label mb-1 text-muted" style={{ fontSize: 11.5 }}>
                                  Label ({(btn.label || '').length}/{maxLabelChars})
                                </label>
                                <input
                                  className="form-control form-control-sm"
                                  maxLength={maxLabelChars}
                                  placeholder="e.g. 👍 Interested"
                                  value={btn.label}
                                  onChange={(e) => {
                                    const next = [...form.buttons];
                                    next[idx] = { ...next[idx], label: e.target.value };
                                    setForm({ ...form, buttons: next });
                                  }}
                                  required
                                />
                              </div>

                              {form.set_type === 'CTA Link' ? (
                                <div className="col-md-6">
                                  <label className="form-label mb-1 text-muted" style={{ fontSize: 11.5 }}>Target URL *</label>
                                  <input
                                    className="form-control form-control-sm"
                                    type="url"
                                    placeholder="https://example.com/offer"
                                    value={btn.url}
                                    onChange={(e) => {
                                      const next = [...form.buttons];
                                      next[idx] = { ...next[idx], url: e.target.value };
                                      setForm({ ...form, buttons: next });
                                    }}
                                    required
                                  />
                                </div>
                              ) : (
                                <div className="col-md-6">
                                  <label className="form-label mb-1 text-muted" style={{ fontSize: 11.5 }}>
                                    On Tap Action <span className="fw-normal">(Optional)</span>
                                  </label>
                                  <select
                                    className="form-select form-select-sm"
                                    value={btn.action_type}
                                    onChange={(e) => {
                                      const next = [...form.buttons];
                                      next[idx] = { ...next[idx], action_type: e.target.value };
                                      setForm({ ...form, buttons: next });
                                    }}
                                  >
                                    <option value="none">Set Later / Record Tap Only</option>
                                    <option value="start_automation">Start Automation Flow</option>
                                    <option value="update_lead_status">Update Lead Status</option>
                                    <option value="add_tag">Tag Contact</option>
                                    <option value="assign_agent">Assign Conversation to Agent</option>
                                  </select>
                                </div>
                              )}
                            </div>

                            {btn.stable_button_id && (
                              <div className="text-muted mb-1" style={{ fontSize: 11 }}>
                                Stable ID: <code>{btn.stable_button_id}</code>
                              </div>
                            )}

                            {btn.action_type === 'start_automation' && (
                              <select
                                className="form-select form-select-sm border-success mt-1"
                                value={btn.automation_id}
                                onChange={(e) => {
                                  const next = [...form.buttons];
                                  next[idx] = { ...next[idx], automation_id: e.target.value };
                                  setForm({ ...form, buttons: next });
                                }}
                                required
                              >
                                <option value="">-- Select Published Automation to Start --</option>
                                {automations.map((a) => (
                                  <option key={a.id} value={a.id}>
                                    {a.name} ({a.status})
                                  </option>
                                ))}
                              </select>
                            )}

                            {btn.action_type === 'update_lead_status' && (
                              <input
                                className="form-control form-control-sm mt-1"
                                placeholder="Lead Status (e.g. Qualified, Callback Requested)"
                                value={btn.lead_status}
                                onChange={(e) => {
                                  const next = [...form.buttons];
                                  next[idx] = { ...next[idx], lead_status: e.target.value };
                                  setForm({ ...form, buttons: next });
                                }}
                                required
                              />
                            )}

                            {btn.action_type === 'add_tag' && (
                              <input
                                className="form-control form-control-sm mt-1"
                                placeholder="Tag Name (e.g. hot_lead)"
                                value={btn.tag_name}
                                onChange={(e) => {
                                  const next = [...form.buttons];
                                  next[idx] = { ...next[idx], tag_name: e.target.value };
                                  setForm({ ...form, buttons: next });
                                }}
                                required
                              />
                            )}

                            {btn.action_type === 'assign_agent' && (
                              <select
                                className="form-select form-select-sm mt-1"
                                value={btn.assign_user_id}
                                onChange={(e) => {
                                  const next = [...form.buttons];
                                  next[idx] = { ...next[idx], assign_user_id: e.target.value };
                                  setForm({ ...form, buttons: next });
                                }}
                                required
                              >
                                <option value="">-- Select Agent / Team Member --</option>
                                {agents.map((ag) => (
                                  <option key={ag.id} value={ag.id}>
                                    {ag.name} ({ag.role})
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* RIGHT COLUMN: Live WhatsApp Preview */}
                    <div className="col-12 col-lg-5">
                      <div className="small fw-semibold text-secondary mb-2">Preview</div>
                      <div className="rounded-3 p-3" style={{ background: '#E7E1D8' }}>
                        <div className="bg-white rounded-3 p-3 shadow-sm mb-2" style={{ borderTopLeftRadius: 4 }}>
                          <div className="text-dark" style={{ fontSize: 13.5, whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>
                            {form.body_text.trim() || 'Your message text appears here.'}
                          </div>
                        </div>

                        <div className="bg-white rounded-3 shadow-sm overflow-hidden">
                          {form.buttons.map((b, idx) => (
                            <div
                              key={idx}
                              className={`text-center py-2 px-3 fw-semibold ${idx > 0 ? 'border-top' : ''}`}
                              style={{ color: '#008A5E', fontSize: 13.5 }}
                            >
                              {form.set_type === 'CTA Link' && <i className="bi bi-box-arrow-up-right me-1"></i>}
                              {b.label.trim() || `Button ${idx + 1}`}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="modal-footer border-0 px-4 py-3 d-flex justify-content-end gap-2">
                  <button
                    type="button"
                    className="btn btn-link text-success fw-semibold text-decoration-none px-3"
                    onClick={() => setShowModal(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="btn border-0 rounded-3 px-4 py-2 fw-semibold text-white d-inline-flex align-items-center gap-2"
                    style={{ background: '#22C55E', boxShadow: '0 4px 12px rgba(34, 197, 94, 0.28)' }}
                  >
                    <i className="bi bi-check-lg"></i>
                    <span>{saving ? 'Saving...' : 'Save'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ANALYTICS MODAL */}
      {showAnalytics && (
        <div className="modal d-block" style={{ background: 'rgba(15, 23, 42, 0.55)', overflowY: 'auto' }}>
          <div className="modal-dialog modal-lg modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4">
              <div className="modal-header border-bottom px-4 py-3">
                <h5 className="modal-title fw-bold">Interactive Buttons Analytics</h5>
                <button type="button" className="btn-close" onClick={() => setShowAnalytics(false)}></button>
              </div>
              <div className="modal-body p-4">
                {loadingAnalytics ? (
                  <div className="text-center py-4 text-muted">Loading analytics...</div>
                ) : (
                  <>
                    <div className="row g-3 mb-4">
                      <div className="col-6">
                        <div className="p-3 rounded-3 bg-light border">
                          <div className="text-muted small">Total Button Sets</div>
                          <div className="fw-bold fs-4 text-dark">{analytics?.totalSets || 0}</div>
                        </div>
                      </div>
                      <div className="col-6">
                        <div className="p-3 rounded-3 bg-light border">
                          <div className="text-muted small">Total Customer Taps</div>
                          <div className="fw-bold fs-4 text-success">{analytics?.totalTaps || 0}</div>
                        </div>
                      </div>
                    </div>

                    <h6 className="fw-bold mb-2">Top Tapped Buttons</h6>
                    {(analytics?.topButtons || []).length === 0 ? (
                      <div className="text-muted small mb-3">No button taps recorded yet.</div>
                    ) : (
                      <div className="table-responsive mb-4">
                        <table className="table table-sm align-middle mb-0">
                          <thead className="table-light">
                            <tr>
                              <th>Button Set</th>
                              <th>Label</th>
                              <th>Stable ID</th>
                              <th>Action</th>
                              <th className="text-end">Taps</th>
                            </tr>
                          </thead>
                          <tbody>
                            {analytics.topButtons.map((b) => (
                              <tr key={b.id}>
                                <td className="small fw-semibold">{b.set_name}</td>
                                <td className="small">{b.label}</td>
                                <td className="small"><code>{b.stable_button_id}</code></td>
                                <td className="small text-muted">{b.action_type}</td>
                                <td className="text-end fw-bold text-success">{b.tap_count}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
