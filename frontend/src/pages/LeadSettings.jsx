import React, { useState, useEffect } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';

const STATUS_COLOR_SWATCHES = ['#2563EB', '#94A3B8', '#F59E0B', '#10B981', '#EF4444', '#475569', '#F97316', '#0066FF', '#0284C7'];

export default function LeadSettings({ isSuperAdminDefault = false }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { onToggleSidebar } = useOutletContext() || {};
  const isSuperAdmin = user?.role === 'superadmin';

  const [activeTab, setActiveTab] = useState('statuses'); // 'statuses' | 'sources' | 'keywords'
  const [scope, setScope] = useState(isSuperAdminDefault && isSuperAdmin ? 'defaults' : 'company');
  const [selectedBizId, setSelectedBizId] = useState('');
  const [businesses, setBusinesses] = useState([]);

  const [configs, setConfigs] = useState({ statuses: [], sources: [], keywords: [] });
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Add / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [form, setForm] = useState({ name: '', color: '#0066FF', sort_order: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isSuperAdmin) {
      api.get('/admin/tenants?limit=100').then(res => {
        const list = res.data?.data?.tenants || res.data?.data || [];
        setBusinesses(Array.isArray(list) ? list : []);
      }).catch(() => {});
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    loadConfigs();
  }, [scope, selectedBizId]);

  function buildScopeQuery() {
    if (!isSuperAdmin) return '';
    if (scope === 'defaults') return 'scope=defaults';
    if (selectedBizId) return `businessId=${selectedBizId}`;
    return '';
  }

  async function loadConfigs() {
    setLoading(true);
    try {
      const qs = buildScopeQuery();
      const res = await api.get(`/leads/config${qs ? `?${qs}` : ''}`);
      setConfigs(res.data?.data || { statuses: [], sources: [], keywords: [] });
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to load lead management settings.' });
    } finally {
      setLoading(false);
    }
  }

  function currentType() {
    if (activeTab === 'statuses') return 'status';
    if (activeTab === 'sources') return 'source';
    return 'keyword';
  }

  function currentList() {
    if (activeTab === 'statuses') return configs.statuses || [];
    if (activeTab === 'sources') return configs.sources || [];
    return configs.keywords || [];
  }

  function openAddModal() {
    setEditingItem(null);
    setForm({
      name: '',
      color: '#0066FF',
      sort_order: String(currentList().length)
    });
    setModalOpen(true);
  }

  function openEditModal(item) {
    setEditingItem(item);
    setForm({
      name: item.name || '',
      color: item.color || '#0066FF',
      sort_order: String(item.sort_order ?? 0)
    });
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      const qs = buildScopeQuery();
      const suffix = qs ? `?${qs}` : '';
      if (editingItem) {
        await api.put(`/leads/config/${editingItem.id}${suffix}`, {
          name: form.name.trim(),
          color: form.color,
          sort_order: Number(form.sort_order || 0)
        });
        setFeedback({ type: 'success', text: `"${form.name.trim()}" updated.` });
      } else {
        await api.post(`/leads/config${suffix}`, {
          config_type: currentType(),
          name: form.name.trim(),
          color: form.color,
          sort_order: form.sort_order === '' ? undefined : Number(form.sort_order)
        });
        setFeedback({ type: 'success', text: `"${form.name.trim()}" added.` });
      }
      setModalOpen(false);
      loadConfigs();
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.message || 'Save failed.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(item) {
    if (item.is_locked) {
      setFeedback({ type: 'warning', text: 'System items can be renamed but not deleted.' });
      return;
    }
    if (!window.confirm(`Delete "${item.name}"?`)) return;
    try {
      const qs = buildScopeQuery();
      await api.delete(`/leads/config/${item.id}${qs ? `?${qs}` : ''}`);
      setFeedback({ type: 'success', text: `"${item.name}" deleted.` });
      loadConfigs();
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.message || 'Delete failed.' });
    }
  }

  const tabMeta = {
    statuses: {
      desc: 'The stages a lead moves through. New Lead and Grey Lead are used by the app itself, so they can be renamed but not deleted.',
      btnLabel: 'Add Status'
    },
    sources: {
      desc: 'Where a lead came from. WhatsApp is given to every lead captured from or converted in the inbox, so it can be renamed but not deleted.',
      btnLabel: 'Add Source'
    },
    keywords: {
      desc: 'A free-text WhatsApp reply containing one of these words or phrases (whole words, any case) captures the sender as a Grey Lead.',
      btnLabel: 'Add Keyword'
    }
  }[activeTab];

  return (
    <div style={{ background: '#F8FAFC', minHeight: '100vh' }}>
      <AiwavoHeader
        title="Lead Management"
        subtitle="Configure lead pipeline statuses, sources, and WhatsApp auto-capture keywords"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="p-4" style={{ maxWidth: 1200, margin: '0 auto' }}>
        <div className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)' }}>
          {/* Header Row */}
          <div className="d-flex flex-wrap justify-content-between align-items-start gap-3 mb-3">
            <div>
              <h5 className="fw-bold mb-1" style={{ color: '#0F172A' }}>Lead Management</h5>
              <p className="text-muted small mb-0">
                {scope === 'defaults'
                  ? 'Editing the platform defaults. A company starts from these the first time it uses leads; after that it keeps its own copy.'
                  : 'Customize lead statuses, sources, and auto-capture keywords for this workspace.'}
              </p>
            </div>

            <div className="d-flex align-items-center gap-2">
              {!isSuperAdminDefault && (
                <button
                  type="button"
                  className="btn btn-light border btn-sm rounded-3 px-3 fw-semibold"
                  onClick={() => navigate('/leads')}
                >
                  <i className="bi bi-arrow-left me-1"></i> Back to Lead Manager
                </button>
              )}
              {isSuperAdmin && (
                <select
                  className="form-select form-select-sm"
                  style={{ minWidth: 190 }}
                  value={scope === 'defaults' ? 'defaults' : (selectedBizId || 'company')}
                  onChange={e => {
                    const v = e.target.value;
                    if (v === 'defaults') {
                      setScope('defaults');
                      setSelectedBizId('');
                    } else if (v === 'company') {
                      setScope('company');
                      setSelectedBizId('');
                    } else {
                      setScope('company');
                      setSelectedBizId(v);
                    }
                  }}
                >
                  <option value="defaults">Defaults (Platform)</option>
                  <option value="company">Current Workspace</option>
                  {businesses.map(b => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {feedback.text && (
            <div className={`alert alert-${feedback.type || 'info'} alert-dismissible fade show rounded-3 py-2 px-3 small mb-3`} role="alert">
              {feedback.text}
              <button type="button" className="btn-close btn-sm" onClick={() => setFeedback({ type: '', text: '' })}></button>
            </div>
          )}

          {/* Underline Tabs (Statuses | Sources | Capture Keywords) */}
          <div className="d-flex gap-4 border-bottom mb-3" style={{ borderColor: '#E2E8F0' }}>
            {[
              { key: 'statuses', label: 'Statuses' },
              { key: 'sources', label: 'Sources' },
              { key: 'keywords', label: 'Capture Keywords' }
            ].map(tab => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className="btn btn-link text-decoration-none px-1 pb-2 fw-semibold rounded-0"
                  style={{
                    fontSize: 14,
                    color: active ? '#0066FF' : '#64748B',
                    borderBottom: active ? '2.5px solid #0066FF' : '2.5px solid transparent'
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Description + Add Button Row */}
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
            <p className="text-muted small mb-0" style={{ maxWidth: 680 }}>
              {tabMeta.desc}
            </p>
            <button
              type="button"
              className="btn border-0 rounded-3 px-3 py-2 fw-semibold text-white d-inline-flex align-items-center gap-1 flex-shrink-0"
              style={{
                fontSize: 13.5,
                background: 'var(--brand-gradient, linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%))',
                boxShadow: '0 4px 12px rgba(0, 102, 255, 0.25)'
              }}
              onClick={openAddModal}
            >
              <i className="bi bi-plus-lg"></i>
              <span>{tabMeta.btnLabel}</span>
            </button>
          </div>

          {/* Table */}
          {loading ? (
            <div className="text-center py-5 text-muted small">Loading settings...</div>
          ) : (
            <div className="table-responsive">
              <table className="table align-middle mb-0">
                <thead style={{ background: '#F8FAFC' }}>
                  <tr style={{ fontSize: 12.5, color: '#334155' }}>
                    <th className="py-3 ps-3 fw-semibold">Name</th>
                    <th className="py-3 fw-semibold text-end" style={{ width: 100 }}>Order</th>
                    <th className="py-3 pe-3 text-end" style={{ width: 110 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {currentList().map(item => (
                    <tr key={item.id} style={{ borderColor: '#F1F5F9' }}>
                      <td className="py-3 ps-3">
                        {activeTab === 'statuses' ? (
                          <span
                            className="badge rounded-3 px-3 py-2 fw-semibold text-white d-inline-flex align-items-center gap-1"
                            style={{ background: item.color || '#0066FF', fontSize: 12.5 }}
                          >
                            {item.name.toLowerCase().includes('converted') && <i className="bi bi-check-circle"></i>}
                            {item.name}
                          </span>
                        ) : (
                          <span className="fw-medium text-dark" style={{ fontSize: 14 }}>{item.name}</span>
                        )}
                      </td>
                      <td className="py-3 text-end text-muted small fw-semibold">{item.sort_order}</td>
                      <td className="py-3 pe-3 text-end">
                        <div className="d-inline-flex align-items-center gap-3">
                          {Boolean(item.is_locked) && (
                            <i className="bi bi-lock text-muted" title="System item: can be renamed, not deleted"></i>
                          )}
                          <button
                            type="button"
                            className="btn btn-link p-0"
                            style={{ color: '#0066FF' }}
                            title="Edit"
                            onClick={() => openEditModal(item)}
                          >
                            <i className="bi bi-pencil"></i>
                          </button>
                          {!item.is_locked && (
                            <button
                              type="button"
                              className="btn btn-link p-0 text-danger"
                              title="Delete"
                              onClick={() => handleDelete(item)}
                            >
                              <i className="bi bi-trash"></i>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {currentList().length === 0 && (
                    <tr>
                      <td colSpan={3} className="text-center py-4 text-muted small">
                        No items configured yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* ADD / EDIT MODAL */}
      {modalOpen && (
        <div className="modal d-block" style={{ background: 'rgba(15, 23, 42, 0.55)' }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4">
              <div className="modal-header border-bottom px-4 py-3">
                <h5 className="modal-title fw-bold">
                  {editingItem ? `Edit ${currentType()}` : tabMeta.btnLabel}
                </h5>
                <button type="button" className="btn-close" onClick={() => setModalOpen(false)}></button>
              </div>
              <form onSubmit={handleSave}>
                <div className="modal-body p-4">
                  <div className="mb-3">
                    <label className="form-label small fw-semibold">Name *</label>
                    <input
                      className="form-control"
                      placeholder={activeTab === 'keywords' ? 'e.g. price, quotation, demo' : 'Enter name'}
                      value={form.name}
                      onChange={e => setForm({ ...form, name: e.target.value })}
                      required
                    />
                  </div>
                  {activeTab === 'statuses' && (
                    <div className="mb-3">
                      <label className="form-label small fw-semibold">Badge Color</label>
                      <div className="d-flex flex-wrap gap-2">
                        {STATUS_COLOR_SWATCHES.map(c => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setForm({ ...form, color: c })}
                            className="rounded-circle border-0"
                            style={{
                              width: 28,
                              height: 28,
                              background: c,
                              outline: form.color === c ? '2px solid #0F172A' : 'none',
                              outlineOffset: 2
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                  <div>
                    <label className="form-label small fw-semibold">Order</label>
                    <input
                      type="number"
                      className="form-control"
                      value={form.sort_order}
                      onChange={e => setForm({ ...form, sort_order: e.target.value })}
                    />
                  </div>
                </div>
                <div className="modal-footer border-top px-4 py-3">
                  <button type="button" className="btn btn-light rounded-3" onClick={() => setModalOpen(false)}>Cancel</button>
                  <button
                    type="submit"
                    className="btn border-0 rounded-3 px-4 text-white fw-semibold"
                    style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%))' }}
                    disabled={saving}
                  >
                    {saving ? 'Saving...' : 'Save'}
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
