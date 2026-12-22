import React, { useState, useEffect } from 'react';
import { useOutletContext, Link } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';

export default function AutoReplies() {
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [planFeatures, setPlanFeatures] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [formData, setFormData] = useState({
    keyword: '',
    match_type: 'contains',
    reply_text: '',
    is_active: true
  });

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [rulesRes, featRes] = await Promise.all([
        api.get('/auto-replies').catch(() => ({ data: { success: false, data: [] } })),
        api.get('/billing/features').catch(() => ({ data: { success: false } }))
      ]);

      if (rulesRes.data?.success) {
        setRules(rulesRes.data.data || []);
      }
      if (featRes.data?.success) {
        setPlanFeatures(featRes.data.data);
      }
    } catch (err) {
      console.error('Failed to load auto-replies:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenCreate = () => {
    setEditingRule(null);
    setFormData({
      keyword: '',
      match_type: 'contains',
      reply_text: '',
      is_active: true
    });
    setShowModal(true);
  };

  const handleOpenEdit = (rule) => {
    setEditingRule(rule);
    setFormData({
      keyword: rule.keyword || '',
      match_type: rule.match_type || 'contains',
      reply_text: rule.reply_text || '',
      is_active: Boolean(rule.is_active)
    });
    setShowModal(true);
  };

  const handleToggle = async (rule) => {
    try {
      const newStatus = !rule.is_active;
      const res = await api.patch(`/auto-replies/${rule.id}/toggle`, { isActive: newStatus });
      if (res.data?.success) {
        setRules(rules.map(r => (r.id === rule.id ? { ...r, is_active: newStatus } : r)));
      }
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to update rule status' });
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this auto-reply rule?')) return;
    try {
      const res = await api.delete(`/auto-replies/${id}`);
      if (res.data?.success) {
        setRules(rules.filter(r => r.id !== id));
        setFeedback({ type: 'success', text: 'Auto-reply rule deleted successfully' });
      }
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to delete rule' });
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!formData.keyword.trim() || !formData.reply_text.trim()) {
      setFeedback({ type: 'danger', text: 'Keyword and reply message are required.' });
      return;
    }

    setSaving(true);
    setFeedback({ type: '', text: '' });
    try {
      if (editingRule) {
        const res = await api.put(`/auto-replies/${editingRule.id}`, formData);
        if (res.data?.success) {
          setFeedback({ type: 'success', text: 'Rule updated successfully!' });
          setShowModal(false);
          fetchData();
        }
      } else {
        const res = await api.post('/auto-replies', formData);
        if (res.data?.success) {
          setFeedback({ type: 'success', text: 'New auto-reply rule created!' });
          setShowModal(false);
          fetchData();
        }
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.error?.message || 'Failed to save auto-reply rule'
      });
    } finally {
      setSaving(false);
    }
  };

  const isLocked = planFeatures?.features && !planFeatures.features.keyword_auto_replies;
  const maxRules = planFeatures?.features?.max_auto_reply_rules || 0;
  const isAtLimit = !isLocked && maxRules > 0 && rules.length >= maxRules;

  const activeCount = rules.filter(r => Boolean(r.is_active)).length;
  const pausedCount = rules.length - activeCount;
  const totalTriggers = rules.reduce((sum, r) => sum + Number(r.trigger_count || 0), 0);

  const filteredRules = rules.filter(r => {
    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'active' && Boolean(r.is_active)) ||
      (statusFilter === 'paused' && !r.is_active);
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (r.keyword || '').toLowerCase().includes(q) ||
      (r.reply_text || '').toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  return (
    <div style={{ background: '#F8FAFC', minHeight: '100vh' }}>
      <AiwavoHeader
        title="Auto-Replies & Bot"
        subtitle="Set up automatic instant WhatsApp responses for frequently asked keywords (Pricing, Offers, Support)"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="p-4" style={{ maxWidth: 1400, margin: '0 auto' }}>
        {/* Page Header & Actions Bar */}
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
          <div className="d-flex align-items-center gap-3">
            <div
              className="d-flex align-items-center justify-content-center rounded-4 text-white flex-shrink-0"
              style={{
                width: 48,
                height: 48,
                background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))',
                boxShadow: '0 6px 18px rgba(0, 168, 68, 0.24)'
              }}
            >
              <i className="bi bi-robot fs-4"></i>
            </div>
            <div>
              <h4 className="fw-bold mb-0" style={{ color: '#0F172A', letterSpacing: '-0.02em' }}>
                Keyword Auto-Replies &amp; Bot
              </h4>
              <p className="text-muted small mb-0">
                Instant WhatsApp bot replies when customers send matching keywords like PRICE, OFFER, or MENU.
              </p>
            </div>
          </div>

          <div className="d-flex flex-wrap gap-2 align-items-center">
            {!isLocked ? (
              <button
                onClick={handleOpenCreate}
                disabled={isAtLimit}
                className="btn border-0 rounded-3 px-3 py-2 fw-semibold text-white d-flex align-items-center gap-2"
                style={{
                  fontSize: 13.5,
                  background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))',
                  boxShadow: '0 4px 14px rgba(0, 168, 68, 0.28)'
                }}
              >
                <i className="bi bi-plus-lg"></i>
                <span>Create Auto-Reply Rule</span>
              </button>
            ) : (
              <Link to="/billing" className="btn btn-warning text-dark px-4 py-2 rounded-3 fw-semibold shadow-sm">
                <i className="bi bi-lock-fill me-1"></i> Upgrade to Create Rule
              </Link>
            )}
          </div>
        </div>

        {feedback.text && (
          <div className={`alert alert-${feedback.type || 'info'} border-0 shadow-sm rounded-3 d-flex justify-content-between align-items-center mb-4`}>
            <span>{feedback.text}</span>
            <button type="button" className="btn-close btn-sm" onClick={() => setFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        {/* Feature Lock Notice */}
        {isLocked && (
          <div className="alert alert-warning border-warning-subtle shadow-sm d-flex align-items-center justify-content-between flex-wrap gap-3 mb-4 rounded-4 p-3">
            <div className="d-flex align-items-center gap-3">
              <div className="bg-warning-subtle text-warning p-2 rounded-circle fs-4 d-flex align-items-center justify-content-center" style={{ width: 44, height: 44 }}>
                <i className="bi bi-lock-fill"></i>
              </div>
              <div>
                <h6 className="fw-bold mb-1 text-dark">Keyword Auto-Replies Locked</h6>
                <p className="mb-0 text-secondary small">
                  Your current &quot;{planFeatures?.planName || 'Free Trial'}&quot; plan does not include automated bot replies. Upgrade to unlock 24/7 keyword responses.
                </p>
              </div>
            </div>
            <Link to="/billing" className="btn btn-warning text-dark fw-semibold px-4 py-2 rounded-pill shadow-sm">
              <i className="bi bi-arrow-up-circle-fill me-1"></i> Upgrade to Unlock
            </Link>
          </div>
        )}

        {/* KPI Stat Cards */}
        <div className="row g-3 mb-4">
          {[
            {
              label: 'Total Rules',
              value: rules.length,
              sub: `${activeCount} active • ${pausedCount} paused`,
              icon: 'bi-robot',
              iconBg: '#ECFDF5',
              iconColor: '#00A844'
            },
            {
              label: 'Active Bot Rules',
              value: activeCount,
              sub: 'Replying automatically 24/7',
              icon: 'bi-check-circle-fill',
              iconBg: '#F0FDF4',
              iconColor: '#16A34A'
            },
            {
              label: 'Total Triggered',
              value: totalTriggers.toLocaleString('en-IN'),
              sub: 'Automated replies sent',
              icon: 'bi-lightning-charge-fill',
              iconBg: '#FEF3C7',
              iconColor: '#D97706'
            },
            {
              label: 'Plan Rule Quota',
              value: isLocked ? 'Locked' : (maxRules > 100 ? 'Unlimited' : `${rules.length} / ${maxRules}`),
              sub: planFeatures?.planName || 'Current Plan',
              icon: 'bi-shield-check',
              iconBg: '#EFF6FF',
              iconColor: '#2563EB'
            }
          ].map((stat, idx) => (
            <div key={idx} className="col-sm-6 col-xl-3">
              <div
                className="bg-white rounded-4 p-3 h-100 d-flex align-items-center gap-3"
                style={{ border: '1px solid #E2E8F0', boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)' }}
              >
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
                  style={{ width: 46, height: 46, background: stat.iconBg, color: stat.iconColor }}
                >
                  <i className={`bi ${stat.icon} fs-5`}></i>
                </div>
                <div className="min-w-0">
                  <div className="text-muted fw-medium" style={{ fontSize: 12 }}>{stat.label}</div>
                  <div className="fw-bold fs-4 lh-sm my-1" style={{ color: '#0F172A' }}>{stat.value}</div>
                  <div className="text-muted text-truncate" style={{ fontSize: 11.5 }}>{stat.sub}</div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Filter & Search Bar + Rules Grid */}
        <div
          className="bg-white rounded-4 overflow-hidden"
          style={{ border: '1px solid #E2E8F0', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)' }}
        >
          <div className="p-3 px-4 border-bottom d-flex flex-wrap justify-content-between align-items-center gap-3" style={{ borderColor: '#E2E8F0' }}>
            <div className="d-flex flex-wrap align-items-center gap-2">
              {[
                { key: 'all', label: `All (${rules.length})` },
                { key: 'active', label: `Active (${activeCount})` },
                { key: 'paused', label: `Paused (${pausedCount})` }
              ].map(tab => {
                const active = statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setStatusFilter(tab.key)}
                    className="btn btn-sm rounded-pill px-3 fw-semibold"
                    style={{
                      fontSize: 12.5,
                      background: active ? '#ECFDF5' : 'transparent',
                      color: active ? '#00A844' : '#64748B',
                      border: active ? '1px solid #A7F3D0' : '1px solid transparent'
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="input-group input-group-sm" style={{ maxWidth: 290 }}>
              <span className="input-group-text bg-light border-end-0 text-muted rounded-start-3">
                <i className="bi bi-search"></i>
              </span>
              <input
                type="text"
                className="form-control bg-light border-start-0 rounded-end-3"
                placeholder="Search keyword or reply..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="p-4">
            {loading ? (
              <div className="text-center py-5 text-muted">
                <div className="spinner-border spinner-border-sm text-success me-2" role="status"></div>
                Loading auto-reply rules...
              </div>
            ) : filteredRules.length === 0 ? (
              <div className="text-center py-5 px-3">
                <div
                  className="mx-auto mb-3 rounded-4 d-flex align-items-center justify-content-center"
                  style={{ width: 64, height: 64, background: '#ECFDF5', color: '#00A844' }}
                >
                  <i className="bi bi-robot fs-2"></i>
                </div>
                <h6 className="fw-bold text-dark mb-1">
                  {search || statusFilter !== 'all' ? 'No matching auto-reply rules found' : 'No Keyword Auto-Replies Configured'}
                </h6>
                <p className="text-muted small mx-auto mb-3" style={{ maxWidth: 480 }}>
                  {search || statusFilter !== 'all'
                    ? 'Try clearing your search or switching the status filter.'
                    : 'Create rules to automatically reply when customers type words like "OFFER", "PRICE", or "CATALOG" on WhatsApp.'}
                </p>
                {!isLocked && !search && statusFilter === 'all' && (
                  <button
                    onClick={handleOpenCreate}
                    className="btn btn-sm border-0 rounded-3 px-4 py-2 text-white fw-semibold"
                    style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))' }}
                  >
                    <i className="bi bi-plus-lg me-1"></i> Create First Rule
                  </button>
                )}
              </div>
            ) : (
              <div className="row g-3">
                {filteredRules.map((rule) => (
                  <div key={rule.id} className="col-12 col-md-6 col-xl-4">
                    <div
                      className="card h-100 rounded-4 p-3 transition-all"
                      style={{
                        border: rule.is_active ? '1px solid #A7F3D0' : '1px solid #E2E8F0',
                        background: rule.is_active ? '#FFFFFF' : '#F8FAFC',
                        boxShadow: '0 1px 4px rgba(15, 23, 42, 0.04)'
                      }}
                    >
                      <div className="d-flex align-items-center justify-content-between mb-2">
                        <div className="d-flex align-items-center gap-2 flex-wrap">
                          <span
                            className="badge text-white px-3 py-2 rounded-pill fw-bold"
                            style={{ background: rule.is_active ? '#00A844' : '#64748B', fontSize: 12.5 }}
                          >
                            {rule.keyword}
                          </span>
                          <span className="badge bg-light text-secondary border small">
                            {rule.match_type === 'exact' ? 'Exact Match' : rule.match_type === 'starts_with' ? 'Starts With' : 'Contains'}
                          </span>
                        </div>

                        <div className="form-check form-switch m-0">
                          <input
                            className="form-check-input"
                            type="checkbox"
                            role="switch"
                            checked={Boolean(rule.is_active)}
                            onChange={() => handleToggle(rule)}
                            title={rule.is_active ? 'Active' : 'Disabled'}
                          />
                        </div>
                      </div>

                      <div
                        className="p-3 rounded-3 my-2 border flex-grow-1 small text-dark"
                        style={{
                          minHeight: 84,
                          whiteSpace: 'pre-wrap',
                          background: '#F8FAFC',
                          borderColor: '#E2E8F0'
                        }}
                      >
                        {rule.reply_text}
                      </div>

                      <div className="d-flex align-items-center justify-content-between pt-2 border-top mt-2">
                        <span className="text-muted small">
                          <i className="bi bi-lightning-charge-fill text-warning me-1"></i>
                          Triggered: <strong>{rule.trigger_count || 0} times</strong>
                        </span>

                        <div className="d-flex align-items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(rule)}
                            className="btn btn-sm btn-light border rounded-2 px-2"
                            title="Edit Rule"
                          >
                            <i className="bi bi-pencil text-success me-1"></i>
                            <span className="small">Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(rule.id)}
                            className="btn btn-sm btn-light border rounded-2"
                            title="Delete Rule"
                          >
                            <i className="bi bi-trash text-danger"></i>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Create / Edit Rule Modal */}
      {showModal && (
        <div className="modal show d-block" tabIndex="-1" style={{ backgroundColor: 'rgba(15, 23, 42, 0.55)' }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 rounded-4 shadow-lg">
              <div className="modal-header border-bottom px-4 py-3">
                <h5 className="modal-title fw-bold text-dark">
                  {editingRule ? 'Edit Auto-Reply Rule' : 'New Keyword Auto-Reply Rule'}
                </h5>
                <button type="button" className="btn-close" onClick={() => setShowModal(false)}></button>
              </div>
              <form onSubmit={handleSave}>
                <div className="modal-body p-4">
                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">
                      Trigger Keyword <span className="text-danger">*</span>
                    </label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. OFFER, PRICE, MENU, SUPPORT"
                      value={formData.keyword}
                      onChange={(e) => setFormData({ ...formData, keyword: e.target.value })}
                      required
                    />
                    <div className="form-text small">Case-insensitive. Matching works regardless of capital letters.</div>
                  </div>

                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">Match Condition</label>
                    <select
                      className="form-select"
                      value={formData.match_type}
                      onChange={(e) => setFormData({ ...formData, match_type: e.target.value })}
                    >
                      <option value="contains">Message Contains Keyword (Recommended)</option>
                      <option value="exact">Exact Message Match</option>
                      <option value="starts_with">Message Starts With Keyword</option>
                    </select>
                  </div>

                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">
                      Automated Response Text <span className="text-danger">*</span>
                    </label>
                    <textarea
                      rows={4}
                      className="form-control"
                      placeholder="Type the message that will be automatically sent to the customer..."
                      value={formData.reply_text}
                      onChange={(e) => setFormData({ ...formData, reply_text: e.target.value })}
                      required
                    ></textarea>
                    <div className="form-text small">Emojis and links (https://...) are supported.</div>
                  </div>

                  <div className="form-check form-switch">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      id="ruleActiveSwitch"
                      checked={formData.is_active}
                      onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                    />
                    <label className="form-check-label small fw-semibold" htmlFor="ruleActiveSwitch">
                      Rule Active &amp; Ready to Trigger
                    </label>
                  </div>
                </div>

                <div className="modal-footer border-top bg-light rounded-bottom-4 px-4 py-3">
                  <button type="button" className="btn btn-light rounded-3 px-3" onClick={() => setShowModal(false)}>
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="btn border-0 rounded-3 px-4 fw-semibold text-white"
                    style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))' }}
                  >
                    {saving ? 'Saving...' : (editingRule ? 'Update Rule' : 'Save Rule')}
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
