import React, { useState, useEffect } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';

const STATUS_OPTIONS = ['New Lead', 'Callback Requested', 'Contacted', 'Qualified', 'Converted', 'Lost'];
const SOURCE_OPTIONS = ['Manual', 'WhatsApp', 'AI Agent', 'Automation', 'Campaign', 'Website'];

export default function LeadManager() {
  const navigate = useNavigate();
  const { onToggleSidebar } = useOutletContext() || {};

  const [leads, setLeads] = useState([]);
  const [stats, setStats] = useState({ total: 0, newAndCallback: 0, qualifiedAndConverted: 0, assigned: 0 });
  const [filterOptions, setFilterOptions] = useState({ campaigns: [], states: [], districts: [], agents: [] });
  const [leadConfig, setLeadConfig] = useState({ statuses: [], sources: [] });
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Filters
  const [filters, setFilters] = useState({
    search: '',
    status: 'all',
    source: 'all',
    campaign: 'all',
    assignedTo: 'all',
    state: 'all',
    district: 'all',
    dateFrom: '',
    dateTo: ''
  });

  // Add Lead Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    status: 'New Lead',
    source: 'Manual',
    campaign_name: '',
    assigned_to: '',
    state: '',
    district: '',
    company: '',
    dl_number: '',
    gst_number: '',
    notes: ''
  });

  useEffect(() => {
    api.get('/leads/config').then(res => {
      if (res.data?.data) setLeadConfig(res.data.data);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    loadLeads();
  }, [filters]);

  async function loadLeads() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => {
        if (v && v !== 'all') params.set(k, v);
      });
      const res = await api.get(`/leads?${params.toString()}`);
      const d = res.data?.data || {};
      setLeads(d.leads || []);
      setStats(d.stats || { total: 0, newAndCallback: 0, qualifiedAndConverted: 0, assigned: 0 });
      setFilterOptions(d.filterOptions || { campaigns: [], states: [], districts: [], agents: [] });
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to load leads.' });
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateLead(e) {
    e.preventDefault();
    if (!form.phone.trim()) return;
    setCreating(true);
    try {
      await api.post('/leads', form);
      setShowAddModal(false);
      setForm({
        name: '',
        phone: '',
        email: '',
        status: 'New Lead',
        source: 'Manual',
        campaign_name: '',
        assigned_to: '',
        state: '',
        district: '',
        company: '',
        dl_number: '',
        gst_number: '',
        notes: ''
      });
      setFeedback({ type: 'success', text: 'Lead added successfully!' });
      loadLeads();
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.error?.message || err.response?.data?.message || 'Failed to add lead.' });
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(id, name) {
    if (!window.confirm(`Delete lead "${name || 'Unnamed'}"?`)) return;
    try {
      await api.delete(`/leads/${id}`);
      setFeedback({ type: 'success', text: 'Lead deleted.' });
      loadLeads();
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to delete lead.' });
    }
  }

  const statusOptions = leadConfig.statuses?.length > 0 ? leadConfig.statuses.map(s => s.name) : STATUS_OPTIONS;
  const sourceOptions = leadConfig.sources?.length > 0 ? leadConfig.sources.map(s => s.name) : SOURCE_OPTIONS;

  const statusBadgeStyle = (st) => {
    const cfg = leadConfig.statuses?.find(s => s.name === st);
    if (cfg?.color) return { background: cfg.color, color: '#FFFFFF' };
    if (st === 'New Lead') return { background: '#2563EB', color: '#FFFFFF' };
    if (st === 'Callback Requested') return { background: '#F97316', color: '#FFFFFF' };
    if (st === 'Qualified' || st === 'Converted') return { background: '#10B981', color: '#FFFFFF' };
    if (st === 'Lost' || st === 'Not Interested') return { background: '#EF4444', color: '#FFFFFF' };
    return { background: '#0066FF', color: '#FFFFFF' };
  };

  const hasActiveFilters = Object.entries(filters).some(([k, v]) => (k === 'search' ? Boolean(v) : v && v !== 'all'));

  const resetFilters = () => setFilters({
    search: '',
    status: 'all',
    source: 'all',
    campaign: 'all',
    assignedTo: 'all',
    state: 'all',
    district: 'all',
    dateFrom: '',
    dateTo: ''
  });

  const formatCreated = (dt) => {
    if (!dt) return '—';
    const d = new Date(dt);
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  };

  return (
    <div style={{ background: '#F8FAFC', minHeight: '100vh' }}>
      <AiwavoHeader
        title="Lead Manager"
        subtitle="Track, qualify, assign, and follow up on WhatsApp, AI Agent, and Campaign leads"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="p-4" style={{ maxWidth: 1440, margin: '0 auto' }}>
        {/* Clean Page Header */}
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
          <div className="d-flex align-items-center gap-3">
            <div
              className="d-flex align-items-center justify-content-center rounded-4 text-white flex-shrink-0"
              style={{
                width: 46,
                height: 46,
                background: 'var(--brand-gradient, linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%))',
                boxShadow: '0 6px 16px rgba(0, 102, 255, 0.22)'
              }}
            >
              <i className="bi bi-person-lines-fill fs-5"></i>
            </div>
            <div>
              <h4 className="fw-bold mb-0" style={{ color: '#0F172A', letterSpacing: '-0.02em' }}>Lead Manager</h4>
              <p className="text-muted small mb-0">Track, qualify, assign, and follow up on WhatsApp &amp; AI leads.</p>
            </div>
          </div>

          <div className="d-flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-white bg-white border rounded-3 px-3 py-2 fw-semibold d-inline-flex align-items-center gap-2 shadow-sm"
              style={{ fontSize: 13.5, color: '#0066FF', borderColor: '#BFDBFE' }}
              onClick={() => navigate('/leads/settings')}
            >
              <i className="bi bi-sliders"></i>
              <span>Lead Settings</span>
            </button>
            <button
              type="button"
              className="btn border-0 rounded-3 px-3 py-2 fw-semibold text-white d-inline-flex align-items-center gap-2"
              style={{
                fontSize: 13.5,
                background: 'var(--brand-gradient, linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%))',
                boxShadow: '0 4px 12px rgba(0, 102, 255, 0.25)'
              }}
              onClick={() => setShowAddModal(true)}
            >
              <i className="bi bi-plus-lg"></i>
              <span>Add Lead</span>
            </button>
          </div>
        </div>

        {feedback.text && (
          <div className={`alert alert-${feedback.type || 'info'} alert-dismissible fade show rounded-3 mb-3`} role="alert">
            {feedback.text}
            <button type="button" className="btn-close" onClick={() => setFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        {/* 4 KPI STAT CARDS (MAITRI AI THEME) */}
        <div className="row g-3 mb-4">
          {[
            { label: 'Total Leads', value: stats.total, icon: 'bi-people-fill', bg: '#EFF6FF', color: '#0066FF' },
            { label: 'New & Callback', value: stats.newAndCallback, icon: 'bi-telephone-inbound-fill', bg: '#ECFEFF', color: '#0284C7' },
            { label: 'Qualified & Converted', value: stats.qualifiedAndConverted, icon: 'bi-check-circle-fill', bg: '#ECFDF5', color: '#059669' },
            { label: 'Assigned Leads', value: stats.assigned, icon: 'bi-person-check-fill', bg: '#F0F9FF', color: '#0048E8' }
          ].map((k, idx) => (
            <div key={idx} className="col-sm-6 col-xl-3">
              <div
                className="bg-white rounded-4 p-3 d-flex align-items-center gap-3 h-100"
                style={{ border: '1px solid #E2E8F0', boxShadow: '0 1px 4px rgba(15, 23, 42, 0.04)' }}
              >
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
                  style={{ width: 46, height: 46, background: k.bg, color: k.color }}
                >
                  <i className={`bi ${k.icon} fs-5`}></i>
                </div>
                <div>
                  <div className="text-muted small fw-medium">{k.label}</div>
                  <div className="fs-4 fw-bold text-dark lh-sm">{k.value}</div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* ALL LEADS TABLE CARD */}
        <div
          className="bg-white rounded-4 overflow-hidden"
          style={{ border: '1px solid #E2E8F0', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)' }}
        >
          {/* Top Bar */}
          <div className="p-4 pb-3 d-flex flex-wrap justify-content-between align-items-center gap-3">
            <h5 className="fw-bold mb-0" style={{ color: '#0F172A' }}>
              All Leads ({leads.length})
            </h5>
            <div className="d-flex flex-wrap align-items-center gap-2">
              <div className="input-group input-group-sm" style={{ width: 250 }}>
                <span className="input-group-text bg-white border-end-0 text-muted rounded-start-3">
                  <i className="bi bi-search"></i>
                </span>
                <input
                  type="text"
                  className="form-control border-start-0 rounded-end-3"
                  placeholder="Search name, phone, email..."
                  value={filters.search}
                  onChange={e => setFilters({ ...filters, search: e.target.value })}
                />
              </div>
              <button
                type="button"
                className="btn border-0 rounded-3 px-3 py-2 fw-semibold text-white d-inline-flex align-items-center gap-1"
                style={{
                  fontSize: 13.5,
                  background: 'var(--brand-gradient, linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%))',
                  boxShadow: '0 4px 12px rgba(0, 102, 255, 0.25)'
                }}
                onClick={() => setShowAddModal(true)}
              >
                <i className="bi bi-plus-lg"></i>
                <span>Add Lead</span>
              </button>
            </div>
          </div>

          {/* Single-Row Scrollable Filter Bar (matches Screenshot 1) */}
          <div className="px-4 pb-3 d-flex align-items-center gap-2" style={{ overflowX: 'auto' }}>
            <select
              className="form-select form-select-sm flex-shrink-0"
              style={{ width: 140 }}
              value={filters.status}
              onChange={e => setFilters({ ...filters, status: e.target.value })}
            >
              <option value="all">All statuses</option>
              {statusOptions.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <select
              className="form-select form-select-sm flex-shrink-0"
              style={{ width: 135 }}
              value={filters.source}
              onChange={e => setFilters({ ...filters, source: e.target.value })}
            >
              <option value="all">All sources</option>
              {sourceOptions.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <select
              className="form-select form-select-sm flex-shrink-0"
              style={{ width: 145 }}
              value={filters.campaign}
              onChange={e => setFilters({ ...filters, campaign: e.target.value })}
            >
              <option value="all">All campaigns</option>
              {filterOptions.campaigns.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <select
              className="form-select form-select-sm flex-shrink-0"
              style={{ width: 140 }}
              value={filters.assignedTo}
              onChange={e => setFilters({ ...filters, assignedTo: e.target.value })}
            >
              <option value="all">All agents</option>
              <option value="unassigned">Unassigned</option>
              {filterOptions.agents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <select
              className="form-select form-select-sm flex-shrink-0"
              style={{ width: 130 }}
              value={filters.state}
              onChange={e => setFilters({ ...filters, state: e.target.value })}
            >
              <option value="all">All states</option>
              {filterOptions.states.map(st => <option key={st} value={st}>{st}</option>)}
            </select>
            <select
              className="form-select form-select-sm flex-shrink-0"
              style={{ width: 135 }}
              value={filters.district}
              onChange={e => setFilters({ ...filters, district: e.target.value })}
            >
              <option value="all">All districts</option>
              {filterOptions.districts.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
            <input
              type="date"
              className="form-control form-control-sm flex-shrink-0"
              style={{ width: 142 }}
              value={filters.dateFrom}
              onChange={e => setFilters({ ...filters, dateFrom: e.target.value })}
              title="From date"
            />
            <input
              type="date"
              className="form-control form-control-sm flex-shrink-0"
              style={{ width: 142 }}
              value={filters.dateTo}
              onChange={e => setFilters({ ...filters, dateTo: e.target.value })}
              title="To date"
            />
            {hasActiveFilters && (
              <button
                type="button"
                className="btn btn-sm btn-light border flex-shrink-0 text-muted"
                onClick={resetFilters}
                title="Clear filters"
              >
                <i className="bi bi-x-lg me-1"></i>Clear
              </button>
            )}
          </div>

          {/* Table */}
          {loading ? (
            <div className="text-center py-5 text-muted">
              <div className="spinner-border spinner-border-sm text-primary me-2" role="status"></div>
              Loading leads...
            </div>
          ) : leads.length === 0 ? (
            <div className="text-center py-5 px-3 text-muted">
              <i className="bi bi-person-lines-fill fs-1 d-block mb-2 text-primary opacity-50"></i>
              <p className="mb-3">No leads found.</p>
              <button
                type="button"
                className="btn btn-sm border-0 rounded-3 px-4 py-2 text-white fw-semibold"
                style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%))' }}
                onClick={() => setShowAddModal(true)}
              >
                + Add Lead
              </button>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0 text-nowrap">
                <thead style={{ background: '#F8FAFC' }}>
                  <tr style={{ fontSize: 11.5, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    <th className="ps-4 py-3 fw-semibold">Name</th>
                    <th className="py-3 fw-semibold">Phone</th>
                    <th className="py-3 fw-semibold">Status</th>
                    <th className="py-3 fw-semibold">Source</th>
                    <th className="py-3 fw-semibold">Campaign</th>
                    <th className="py-3 fw-semibold">Assigned To</th>
                    <th className="py-3 fw-semibold">Location</th>
                    <th className="py-3 fw-semibold">Created</th>
                    <th className="pe-4 py-3 fw-semibold text-end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {leads.map(lead => {
                    const cleanPhone = String(lead.phone || '').replace(/[^\d]/g, '');
                    const loc = [lead.district, lead.state].filter(Boolean).join(', ') || '—';
                    return (
                      <tr key={lead.id} style={{ borderColor: '#F1F5F9' }}>
                        <td className="ps-4 py-3">
                          <span
                            className="fw-bold"
                            style={{ color: '#0066FF', cursor: 'pointer', fontSize: 14 }}
                            onClick={() => navigate(`/leads/${lead.id}`)}
                          >
                            {lead.name || 'Unnamed'}
                          </span>
                        </td>
                        <td className="py-3 text-dark small fw-medium">{lead.phone}</td>
                        <td className="py-3">
                          <span
                            className="badge rounded-pill px-2 py-1 fw-semibold"
                            style={{ ...statusBadgeStyle(lead.status), fontSize: 11.5 }}
                          >
                            {lead.status}
                          </span>
                        </td>
                        <td className="py-3 small text-dark">{lead.source || '—'}</td>
                        <td className="py-3 small text-muted">{lead.campaign_name || '—'}</td>
                        <td className="py-3 small text-muted">{lead.assigned_to_name || 'Unassigned'}</td>
                        <td className="py-3 small text-muted">{loc}</td>
                        <td className="py-3 small text-muted text-nowrap">{formatCreated(lead.created_at)}</td>
                        <td className="pe-4 py-3 text-end">
                          <div className="d-inline-flex align-items-center gap-2">
                            <a
                              href={`https://wa.me/${cleanPhone}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-success"
                              title="Open WhatsApp Chat"
                            >
                              <i className="bi bi-whatsapp"></i>
                            </a>
                            <button
                              type="button"
                              className="btn btn-link p-0 text-primary"
                              title="View Lead Details"
                              onClick={() => navigate(`/leads/${lead.id}`)}
                            >
                              <i className="bi bi-eye"></i>
                            </button>
                            <button
                              type="button"
                              className="btn btn-link p-0 text-danger"
                              title="Delete Lead"
                              onClick={() => handleDelete(lead.id, lead.name)}
                            >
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
          )}
        </div>
      </div>

      {/* ADD LEAD MODAL */}
      {showAddModal && (
        <div className="modal d-block" style={{ background: 'rgba(15, 23, 42, 0.55)', overflowY: 'auto' }}>
          <div className="modal-dialog modal-lg modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4">
              <div className="modal-header border-bottom px-4 py-3">
                <h5 className="modal-title fw-bold">Add New Lead</h5>
                <button type="button" className="btn-close" onClick={() => setShowAddModal(false)}></button>
              </div>
              <form onSubmit={handleCreateLead}>
                <div className="modal-body p-4">
                  <div className="row g-3">
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">Lead Name</label>
                      <input className="form-control" placeholder="e.g. Rahul Sharma" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">Phone *</label>
                      <input className="form-control" placeholder="+919876543210" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} required />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">Email</label>
                      <input className="form-control" type="email" placeholder="name@company.com" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
                    </div>
                    <div className="col-md-3">
                      <label className="form-label small fw-semibold">Status</label>
                      <select className="form-select" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>
                        {statusOptions.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                    <div className="col-md-3">
                      <label className="form-label small fw-semibold">Source</label>
                      <select className="form-select" value={form.source} onChange={e => setForm({ ...form, source: e.target.value })}>
                        {sourceOptions.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">Assigned To</label>
                      <select className="form-select" value={form.assigned_to} onChange={e => setForm({ ...form, assigned_to: e.target.value })}>
                        <option value="">Unassigned</option>
                        {filterOptions.agents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                      </select>
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">Campaign</label>
                      <input className="form-control" placeholder="e.g. Festive Promo" value={form.campaign_name} onChange={e => setForm({ ...form, campaign_name: e.target.value })} />
                    </div>
                    <div className="col-md-4">
                      <label className="form-label small fw-semibold">State</label>
                      <input className="form-control" placeholder="e.g. Maharashtra" value={form.state} onChange={e => setForm({ ...form, state: e.target.value })} />
                    </div>
                    <div className="col-md-4">
                      <label className="form-label small fw-semibold">District</label>
                      <input className="form-control" placeholder="e.g. Pune" value={form.district} onChange={e => setForm({ ...form, district: e.target.value })} />
                    </div>
                    <div className="col-md-4">
                      <label className="form-label small fw-semibold">Company</label>
                      <input className="form-control" placeholder="Company name" value={form.company} onChange={e => setForm({ ...form, company: e.target.value })} />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">DL Number</label>
                      <input className="form-control" value={form.dl_number} onChange={e => setForm({ ...form, dl_number: e.target.value })} />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">GST Number</label>
                      <input className="form-control" value={form.gst_number} onChange={e => setForm({ ...form, gst_number: e.target.value })} />
                    </div>
                    <div className="col-12">
                      <label className="form-label small fw-semibold">Initial Notes</label>
                      <textarea className="form-control" rows={2} placeholder="Requirement or notes..." value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} />
                    </div>
                  </div>
                </div>
                <div className="modal-footer border-top px-4 py-3">
                  <button type="button" className="btn btn-light rounded-3 px-3" onClick={() => setShowAddModal(false)}>Cancel</button>
                  <button
                    type="submit"
                    className="btn border-0 rounded-3 px-4 fw-semibold text-white"
                    style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%))' }}
                    disabled={creating}
                  >
                    {creating ? 'Adding...' : 'Add Lead'}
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
