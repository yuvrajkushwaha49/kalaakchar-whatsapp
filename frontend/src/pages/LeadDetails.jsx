import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';

const STATUS_OPTIONS = ['New Lead', 'Callback Requested', 'Contacted', 'Qualified', 'Converted', 'Lost'];

export default function LeadDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { onToggleSidebar } = useOutletContext() || {};

  const [lead, setLead] = useState(null);
  const [activities, setActivities] = useState([]);
  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Modals
  const [showFollowupModal, setShowFollowupModal] = useState(false);
  const [followupForm, setFollowupForm] = useState({ title: '', description: '', next_followup_at: '' });
  const [savingFollowup, setSavingFollowup] = useState(false);

  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    loadLead();
    loadAgents();
  }, [id]);

  async function loadLead() {
    setLoading(true);
    try {
      const res = await api.get(`/leads/${id}`);
      const d = res.data?.data;
      setLead(d?.lead || null);
      setActivities(d?.activities || []);
      if (d?.lead) setEditForm(d.lead);
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to load lead details.' });
    } finally {
      setLoading(false);
    }
  }

  async function loadAgents() {
    try {
      const res = await api.get('/users');
      setAgents(res.data?.data || []);
    } catch {
      setAgents([]);
    }
  }

  async function handleQuickUpdate(patch) {
    try {
      const res = await api.put(`/leads/${id}`, patch);
      const d = res.data?.data;
      setLead(d?.lead || null);
      setActivities(d?.activities || []);
      setFeedback({ type: 'success', text: 'Lead updated.' });
    } catch {
      setFeedback({ type: 'danger', text: 'Update failed.' });
    }
  }

  async function handleSaveEdit(e) {
    e.preventDefault();
    setSavingEdit(true);
    try {
      const res = await api.put(`/leads/${id}`, editForm);
      const d = res.data?.data;
      setLead(d?.lead || null);
      setActivities(d?.activities || []);
      setShowEditModal(false);
      setFeedback({ type: 'success', text: 'Lead info updated!' });
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to update lead.' });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleAddFollowup(e) {
    e.preventDefault();
    if (!followupForm.title.trim()) return;
    setSavingFollowup(true);
    try {
      const res = await api.post(`/leads/${id}/followups`, followupForm);
      const d = res.data?.data;
      setLead(d?.lead || null);
      setActivities(d?.activities || []);
      setFollowupForm({ title: '', description: '', next_followup_at: '' });
      setShowFollowupModal(false);
      setFeedback({ type: 'success', text: 'Follow-up added to Journey!' });
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to add follow-up.' });
    } finally {
      setSavingFollowup(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm(`Delete lead "${lead?.name || 'Unnamed'}"?`)) return;
    try {
      await api.delete(`/leads/${id}`);
      navigate('/leads');
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to delete lead.' });
    }
  }

  const formatDt = (dt) => {
    if (!dt) return '—';
    return new Date(dt).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  };

  const cleanPhone = String(lead?.phone || '').replace(/[^\d]/g, '');

  return (
    <div style={{ background: '#F8FAFC', minHeight: '100vh' }}>
      <AiwavoHeader
        title={lead?.name || 'Lead Details'}
        subtitle="View lead profile, status, owner assignment, and activity journey"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="p-4" style={{ maxWidth: 1400, margin: '0 auto' }}>
        {/* Top Bar (Screenshot 2) */}
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
          <div className="d-flex align-items-center gap-2">
            <button
              type="button"
              className="btn btn-light border rounded-3 btn-sm px-2 py-1"
              onClick={() => navigate('/leads')}
              title="Back to Lead Manager"
            >
              <i className="bi bi-arrow-left"></i>
            </button>
            <h5 className="fw-bold mb-0" style={{ color: '#0F172A' }}>
              {loading ? 'Loading...' : lead?.name || 'Lead Details'}
            </h5>
            {lead?.status && (
              <span
                className="badge rounded-pill px-3 py-1 fw-semibold"
                style={{ background: '#2563EB', color: '#FFFFFF', fontSize: 11.5 }}
              >
                {lead.status}
              </span>
            )}
          </div>

          {lead && (
            <div className="d-flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-sm bg-white rounded-3 px-3 py-2 fw-semibold"
                style={{ color: '#0066FF', border: '1px solid #BFDBFE' }}
                onClick={() => setShowFollowupModal(true)}
              >
                <i className="bi bi-plus-lg me-1"></i> Add Follow-up
              </button>
              <button
                type="button"
                className="btn btn-sm bg-white rounded-3 px-3 py-2 fw-semibold"
                style={{ color: '#0066FF', border: '1px solid #BFDBFE' }}
                onClick={() => setShowEditModal(true)}
              >
                <i className="bi bi-pencil me-1"></i> Edit
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline-danger rounded-3 px-3 py-2 fw-semibold"
                onClick={handleDelete}
              >
                <i className="bi bi-trash me-1"></i> Delete
              </button>
            </div>
          )}
        </div>

        {feedback.text && (
          <div className={`alert alert-${feedback.type || 'info'} alert-dismissible fade show rounded-3 mb-3`} role="alert">
            {feedback.text}
            <button type="button" className="btn-close" onClick={() => setFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        {loading ? (
          <div className="bg-white rounded-4 p-5 text-center text-muted" style={{ border: '1px solid #E2E8F0' }}>
            Loading lead details...
          </div>
        ) : !lead ? (
          <div className="bg-white rounded-4 p-5 text-center" style={{ border: '1px solid #E2E8F0' }}>
            <h6>Lead not found</h6>
            <button className="btn btn-primary btn-sm mt-2" onClick={() => navigate('/leads')}>Back to Lead Manager</button>
          </div>
        ) : (
          <div className="row g-4 align-items-start">
            {/* LEFT COLUMN: Lead Info + Status & Owner */}
            <div className="col-lg-5 d-flex flex-column gap-4">
              {/* Lead Info Card */}
              <div className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0', boxShadow: '0 1px 4px rgba(15, 23, 42, 0.04)' }}>
                <h6 className="fw-bold mb-3" style={{ color: '#0F172A' }}>Lead Info</h6>
                <div className="row g-3 small">
                  <div className="col-6">
                    <div className="text-muted">Phone</div>
                    <div className="fw-semibold text-dark">{lead.phone || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">Email</div>
                    <div className="fw-semibold text-dark text-truncate">{lead.email || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">State</div>
                    <div className="fw-semibold text-dark">{lead.state || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">District</div>
                    <div className="fw-semibold text-dark">{lead.district || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">Company</div>
                    <div className="fw-semibold text-dark">{lead.company || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">DL Number</div>
                    <div className="fw-semibold text-dark">{lead.dl_number || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">GST Number</div>
                    <div className="fw-semibold text-dark">{lead.gst_number || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">Source</div>
                    <div className="fw-semibold text-dark">{lead.source || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">Campaigns</div>
                    <div className="fw-semibold text-dark">{lead.campaign_name || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">Added by</div>
                    <div className="fw-semibold text-dark">{lead.created_by_name || 'System'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">Created</div>
                    <div className="fw-semibold text-dark">{formatDt(lead.created_at)}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">Next follow-up</div>
                    <div className="fw-semibold text-dark">{lead.next_followup_at ? formatDt(lead.next_followup_at) : '—'}</div>
                  </div>
                </div>

                <div className="d-flex flex-wrap gap-4 mt-4 pt-3 border-top small fw-semibold">
                  <a
                    href={`https://wa.me/${cleanPhone}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-decoration-none d-inline-flex align-items-center gap-1"
                    style={{ color: '#059669' }}
                  >
                    <i className="bi bi-whatsapp"></i> Open WhatsApp chat
                  </a>
                  <button
                    type="button"
                    className="btn btn-link p-0 text-decoration-none fw-semibold small d-inline-flex align-items-center gap-1"
                    style={{ color: '#0066FF' }}
                    onClick={() => navigate('/inbox')}
                  >
                    <i className="bi bi-chat-dots"></i> Open Inbox Chat
                  </button>
                </div>
              </div>

              {/* Status & Owner Card */}
              <div className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0', boxShadow: '0 1px 4px rgba(15, 23, 42, 0.04)' }}>
                <h6 className="fw-bold mb-3" style={{ color: '#0F172A' }}>Status &amp; Owner</h6>
                <div className="mb-3">
                  <label className="form-label small text-muted mb-1">Status</label>
                  <select
                    className="form-select"
                    value={lead.status}
                    onChange={e => handleQuickUpdate({ status: e.target.value })}
                  >
                    {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="form-label small text-muted mb-1">Assigned To</label>
                  <select
                    className="form-select"
                    value={lead.assigned_to || ''}
                    onChange={e => handleQuickUpdate({ assigned_to: e.target.value ? Number(e.target.value) : null })}
                  >
                    <option value="">Unassigned</option>
                    {agents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Journey Timeline */}
            <div className="col-lg-7">
              <div className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0', boxShadow: '0 1px 4px rgba(15, 23, 42, 0.04)' }}>
                <h6 className="fw-bold mb-4" style={{ color: '#0F172A' }}>Journey</h6>
                {activities.length === 0 ? (
                  <p className="text-muted small mb-0">No activity recorded yet.</p>
                ) : (
                  <div className="d-flex flex-column gap-4">
                    {activities.map(act => (
                      <div key={act.id} className="d-flex align-items-start gap-3">
                        <div
                          className="rounded-circle d-flex align-items-center justify-content-center text-white flex-shrink-0"
                          style={{
                            width: 30,
                            height: 30,
                            background: act.activity_type === 'followup'
                              ? '#0284C7'
                              : 'var(--brand-gradient, linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%))'
                          }}
                        >
                          <i className={`bi ${act.activity_type === 'followup' ? 'bi-calendar-check' : 'bi-plus-lg'}`} style={{ fontSize: 13 }}></i>
                        </div>
                        <div>
                          <div className="fw-bold small text-dark">{act.title}</div>
                          <div className="text-muted" style={{ fontSize: 12 }}>
                            {act.created_by_name || 'System'} · {formatDt(act.created_at)}
                          </div>
                          {act.description && (
                            <div className="text-secondary small mt-1">{act.description}</div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ADD FOLLOW-UP MODAL */}
      {showFollowupModal && (
        <div className="modal d-block" style={{ background: 'rgba(15, 23, 42, 0.55)' }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4">
              <div className="modal-header border-bottom px-4 py-3">
                <h5 className="modal-title fw-bold">Add Follow-up</h5>
                <button type="button" className="btn-close" onClick={() => setShowFollowupModal(false)}></button>
              </div>
              <form onSubmit={handleAddFollowup}>
                <div className="modal-body p-4">
                  <div className="mb-3">
                    <label className="form-label small fw-semibold">Follow-up Title *</label>
                    <input
                      className="form-control"
                      placeholder="e.g. Called customer for demo"
                      value={followupForm.title}
                      onChange={e => setFollowupForm({ ...followupForm, title: e.target.value })}
                      required
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label small fw-semibold">Notes</label>
                    <textarea
                      className="form-control"
                      rows={3}
                      placeholder="Conversation summary..."
                      value={followupForm.description}
                      onChange={e => setFollowupForm({ ...followupForm, description: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="form-label small fw-semibold">Next Follow-up Date (Optional)</label>
                    <input
                      type="datetime-local"
                      className="form-control"
                      value={followupForm.next_followup_at}
                      onChange={e => setFollowupForm({ ...followupForm, next_followup_at: e.target.value })}
                    />
                  </div>
                </div>
                <div className="modal-footer border-top px-4 py-3">
                  <button type="button" className="btn btn-light rounded-3" onClick={() => setShowFollowupModal(false)}>Cancel</button>
                  <button
                    type="submit"
                    className="btn border-0 rounded-3 px-4 text-white fw-semibold"
                    style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%))' }}
                    disabled={savingFollowup}
                  >
                    {savingFollowup ? 'Saving...' : 'Save Follow-up'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* EDIT LEAD MODAL */}
      {showEditModal && (
        <div className="modal d-block" style={{ background: 'rgba(15, 23, 42, 0.55)', overflowY: 'auto' }}>
          <div className="modal-dialog modal-lg modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4">
              <div className="modal-header border-bottom px-4 py-3">
                <h5 className="modal-title fw-bold">Edit Lead</h5>
                <button type="button" className="btn-close" onClick={() => setShowEditModal(false)}></button>
              </div>
              <form onSubmit={handleSaveEdit}>
                <div className="modal-body p-4">
                  <div className="row g-3">
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">Name</label>
                      <input className="form-control" value={editForm.name || ''} onChange={e => setEditForm({ ...editForm, name: e.target.value })} />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">Phone *</label>
                      <input className="form-control" value={editForm.phone || ''} onChange={e => setEditForm({ ...editForm, phone: e.target.value })} required />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">Email</label>
                      <input className="form-control" value={editForm.email || ''} onChange={e => setEditForm({ ...editForm, email: e.target.value })} />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">Company</label>
                      <input className="form-control" value={editForm.company || ''} onChange={e => setEditForm({ ...editForm, company: e.target.value })} />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">State</label>
                      <input className="form-control" value={editForm.state || ''} onChange={e => setEditForm({ ...editForm, state: e.target.value })} />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">District</label>
                      <input className="form-control" value={editForm.district || ''} onChange={e => setEditForm({ ...editForm, district: e.target.value })} />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">DL Number</label>
                      <input className="form-control" value={editForm.dl_number || ''} onChange={e => setEditForm({ ...editForm, dl_number: e.target.value })} />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">GST Number</label>
                      <input className="form-control" value={editForm.gst_number || ''} onChange={e => setEditForm({ ...editForm, gst_number: e.target.value })} />
                    </div>
                  </div>
                </div>
                <div className="modal-footer border-top px-4 py-3">
                  <button type="button" className="btn btn-light rounded-3" onClick={() => setShowEditModal(false)}>Cancel</button>
                  <button
                    type="submit"
                    className="btn border-0 rounded-3 px-4 text-white fw-semibold"
                    style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%))' }}
                    disabled={savingEdit}
                  >
                    {savingEdit ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
