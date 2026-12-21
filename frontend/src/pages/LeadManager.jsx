import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';

const STATUS_OPTIONS = ['New Lead', 'Callback Requested', 'Contacted', 'Qualified', 'Converted', 'Lost'];
const SOURCE_OPTIONS = ['Manual', 'WhatsApp', 'AI Agent', 'Automation', 'Campaign', 'Website'];

function MultiSelectFilter({ label, options = [], selected = [], onChange, minWidth = 145 }) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 210 });
  const btnRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e) => {
      if (btnRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const toggleOpen = () => {
    if (!open && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      setCoords({
        top: rect.bottom + 6,
        left: Math.min(rect.left, window.innerWidth - 230),
        width: Math.max(rect.width, 210)
      });
    }
    setOpen(prev => !prev);
  };

  const normalized = options.map(opt => (typeof opt === 'object' ? opt : { value: String(opt), label: String(opt) }));

  const toggleValue = (val) => {
    if (selected.includes(val)) {
      onChange(selected.filter(x => x !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  const displayText =
    selected.length === 0
      ? label
      : selected.length === 1
        ? (normalized.find(o => o.value === selected[0])?.label || selected[0])
        : `${selected.length} selected`;

  return (
    <div className="flex-shrink-0" style={{ minWidth }}>
      <button
        ref={btnRef}
        type="button"
        onClick={toggleOpen}
        className="cnt-select d-flex align-items-center justify-content-between gap-2 w-100 text-start"
        style={{
          background: selected.length > 0 ? '#EFF6FF' : '#FFFFFF',
          borderColor: selected.length > 0 ? '#93C5FD' : undefined,
          color: selected.length > 0 ? '#0066FF' : '#334155',
          fontWeight: selected.length > 0 ? 600 : 500
        }}
      >
        <span className="text-truncate">{displayText}</span>
        <i className={`bi ${open ? 'bi-chevron-up' : 'bi-chevron-down'}`} style={{ fontSize: 11 }}></i>
      </button>

      {open && (
        <div
          ref={menuRef}
          className="bg-white rounded-3 shadow-lg border p-2"
          style={{
            position: 'fixed',
            top: coords.top,
            left: coords.left,
            width: coords.width,
            maxHeight: 260,
            overflowY: 'auto',
            zIndex: 9999,
            borderColor: '#E2E8F0'
          }}
        >
          <div className="d-flex justify-content-between align-items-center px-2 pb-1 mb-1 border-bottom">
            <span className="small fw-bold text-muted" style={{ fontSize: 11 }}>{label}</span>
            {selected.length > 0 && (
              <button
                type="button"
                className="btn btn-link p-0 small text-decoration-none"
                style={{ fontSize: 11.5, color: '#0066FF' }}
                onClick={() => onChange([])}
              >
                Clear
              </button>
            )}
          </div>
          {normalized.length === 0 ? (
            <div className="text-muted small px-2 py-2">No options</div>
          ) : (
            normalized.map(opt => {
              const checked = selected.includes(opt.value);
              return (
                <label
                  key={opt.value}
                  className="d-flex align-items-center gap-2 px-2 py-1 rounded-2 small mb-0"
                  style={{ cursor: 'pointer', background: checked ? '#EFF6FF' : 'transparent' }}
                >
                  <input
                    type="checkbox"
                    className="form-check-input m-0"
                    checked={checked}
                    onChange={() => toggleValue(opt.value)}
                  />
                  <span className="text-truncate text-dark">{opt.label}</span>
                </label>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export default function LeadManager() {
  const navigate = useNavigate();
  const { onToggleSidebar } = useOutletContext() || {};

  const [leads, setLeads] = useState([]);
  const [stats, setStats] = useState({ total: 0, newAndCallback: 0, qualifiedAndConverted: 0, assigned: 0 });
  const [filterOptions, setFilterOptions] = useState({ campaigns: [], states: [], districts: [], agents: [] });
  const [leadConfig, setLeadConfig] = useState({ statuses: [], sources: [] });
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Filters (multi-select arrays for dropdowns)
  const [filters, setFilters] = useState({
    search: '',
    status: [],
    source: [],
    campaign: [],
    assignedTo: [],
    state: [],
    district: [],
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
        if (Array.isArray(v)) {
          if (v.length > 0) params.set(k, v.join(','));
        } else if (v && v !== 'all') {
          params.set(k, v);
        }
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

  const hasActiveFilters = Object.entries(filters).some(([k, v]) =>
    Array.isArray(v) ? v.length > 0 : (k === 'search' ? Boolean(v) : v && v !== 'all')
  );

  const resetFilters = () => setFilters({
    search: '',
    status: [],
    source: [],
    campaign: [],
    assignedTo: [],
    state: [],
    district: [],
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

      <div className="cnt-page-container">
        {feedback.text && (
          <div className={`alert alert-${feedback.type || 'info'} alert-dismissible fade show mb-4 shadow-sm`} role="alert">
            <div className="d-flex align-items-center gap-2">
              <i className={`bi ${feedback.type === 'success' ? 'bi-check-circle-fill' : 'bi-exclamation-triangle-fill'} fs-5`}></i>
              <div>{feedback.text}</div>
            </div>
            <button type="button" className="btn-close" onClick={() => setFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        {/* 1. Hero Banner (matches Contacts & other pages) */}
        <div className="cnt-hero-banner">
          <div className="cnt-hero-left">
            <div className="cnt-hero-icon">
              <i className="bi bi-person-lines-fill"></i>
            </div>
            <div>
              <h1 className="cnt-hero-title">Lead Manager</h1>
              <p className="cnt-hero-subtitle">
                Track, qualify, assign, and follow up on WhatsApp, AI Agent, and Campaign leads.
              </p>
            </div>
          </div>

          <div className="cnt-hero-actions">
            <button
              type="button"
              className="cnt-hero-btn-outline"
              onClick={() => navigate('/leads/settings')}
              title="Configure Statuses, Sources & Capture Keywords"
            >
              <i className="bi bi-sliders"></i>
              <span>Lead Settings</span>
            </button>
            <button
              type="button"
              className="cnt-hero-btn-green-solid"
              onClick={() => setShowAddModal(true)}
              title="Add New Lead"
            >
              <i className="bi bi-person-plus-fill"></i>
              <span>Add Lead</span>
            </button>
          </div>
        </div>

        {/* 2. Four KPI Metric Cards */}
        <div className="cnt-kpi-grid">
          <div className="cnt-kpi-card">
            <div className="cnt-kpi-icon-circle" style={{ background: '#EFF6FF', color: '#0066FF' }}>
              <i className="bi bi-people-fill"></i>
            </div>
            <div className="cnt-kpi-info">
              <div className="cnt-kpi-val-row">
                <span className="cnt-kpi-value">{stats.total}</span>
                <span className="cnt-kpi-trend">Live</span>
              </div>
              <span className="cnt-kpi-label">Total Leads</span>
            </div>
          </div>

          <div className="cnt-kpi-card">
            <div className="cnt-kpi-icon-circle" style={{ background: '#ECFEFF', color: '#0284C7' }}>
              <i className="bi bi-telephone-inbound-fill"></i>
            </div>
            <div className="cnt-kpi-info">
              <div className="cnt-kpi-val-row">
                <span className="cnt-kpi-value">{stats.newAndCallback}</span>
              </div>
              <span className="cnt-kpi-label">New &amp; Callback</span>
            </div>
          </div>

          <div className="cnt-kpi-card">
            <div className="cnt-kpi-icon-circle" style={{ background: '#ECFDF5', color: '#059669' }}>
              <i className="bi bi-check-circle-fill"></i>
            </div>
            <div className="cnt-kpi-info">
              <div className="cnt-kpi-val-row">
                <span className="cnt-kpi-value">{stats.qualifiedAndConverted}</span>
              </div>
              <span className="cnt-kpi-label">Qualified &amp; Converted</span>
            </div>
          </div>

          <div className="cnt-kpi-card">
            <div className="cnt-kpi-icon-circle" style={{ background: '#F0F9FF', color: '#0048E8' }}>
              <i className="bi bi-person-check-fill"></i>
            </div>
            <div className="cnt-kpi-info">
              <div className="cnt-kpi-val-row">
                <span className="cnt-kpi-value">{stats.assigned}</span>
              </div>
              <span className="cnt-kpi-label">Assigned Leads</span>
            </div>
          </div>
        </div>

        {/* 3. Search & Filter Bar */}
        <div className="cnt-search-card">
          <div
            className="cnt-filter-form"
            style={{ display: 'flex', flexWrap: 'nowrap', overflowX: 'auto', gap: 10, paddingBottom: 6, alignItems: 'center' }}
          >
            <div className="cnt-search-input-wrap" style={{ minWidth: 230, flexShrink: 0 }}>
              <i className="bi bi-search text-muted"></i>
              <input
                type="text"
                placeholder="Search name, phone, email..."
                value={filters.search}
                onChange={e => setFilters({ ...filters, search: e.target.value })}
              />
            </div>

            <MultiSelectFilter
              label="All statuses"
              options={statusOptions}
              selected={filters.status}
              onChange={vals => setFilters({ ...filters, status: vals })}
              minWidth={140}
            />

            <MultiSelectFilter
              label="All sources"
              options={sourceOptions}
              selected={filters.source}
              onChange={vals => setFilters({ ...filters, source: vals })}
              minWidth={135}
            />

            <MultiSelectFilter
              label="All campaigns"
              options={filterOptions.campaigns}
              selected={filters.campaign}
              onChange={vals => setFilters({ ...filters, campaign: vals })}
              minWidth={145}
            />

            <MultiSelectFilter
              label="All agents"
              options={[
                { value: 'unassigned', label: 'Unassigned' },
                ...filterOptions.agents.map(a => ({ value: String(a.id), label: a.name }))
              ]}
              selected={filters.assignedTo}
              onChange={vals => setFilters({ ...filters, assignedTo: vals })}
              minWidth={140}
            />

            <MultiSelectFilter
              label="All states"
              options={filterOptions.states}
              selected={filters.state}
              onChange={vals => setFilters({ ...filters, state: vals })}
              minWidth={130}
            />

            <MultiSelectFilter
              label="All districts"
              options={filterOptions.districts}
              selected={filters.district}
              onChange={vals => setFilters({ ...filters, district: vals })}
              minWidth={135}
            />

            <input
              type="date"
              className="cnt-select flex-shrink-0"
              style={{ minWidth: 142 }}
              value={filters.dateFrom}
              onChange={e => setFilters({ ...filters, dateFrom: e.target.value })}
              title="From date"
            />

            <input
              type="date"
              className="cnt-select flex-shrink-0"
              style={{ minWidth: 142 }}
              value={filters.dateTo}
              onChange={e => setFilters({ ...filters, dateTo: e.target.value })}
              title="To date"
            />

            {hasActiveFilters && (
              <button
                type="button"
                className="cnt-hero-btn-outline flex-shrink-0"
                style={{ padding: '7px 14px', fontSize: 13 }}
                onClick={resetFilters}
              >
                <i className="bi bi-x-lg"></i>
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        {/* 4. Leads Directory Table Card */}
        <div className="cnt-table-card mb-4">
          <div className="cnt-table-header-row">
            <div>
              <h5 className="cnt-table-title">All Leads ({leads.length})</h5>
              <span className="cnt-table-subtext">Leads captured from WhatsApp, AI Agents, and Campaigns</span>
            </div>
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
