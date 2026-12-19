import React, { useState, useEffect } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';

export default function Automations() {
  const navigate = useNavigate();
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const [automations, setAutomations] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [products, setProducts] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // New Automation Modal
  const [showNewModal, setShowNewModal] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState('blank');
  const [newName, setNewName] = useState('');
  const [newPurpose, setNewPurpose] = useState('');
  const [newAccountId, setNewAccountId] = useState('');
  const [creating, setCreating] = useState(false);

  // Product Library Modal
  const [showProductModal, setShowProductModal] = useState(false);
  const [prodForm, setProdForm] = useState({ name: '', sku: '', price: '', description: '', product_url: '' });

  useEffect(() => {
    loadAll();
  }, []);

  async function loadAll() {
    setLoading(true);
    try {
      const [autoRes, tplRes, prodRes, accRes] = await Promise.all([
        api.get('/automations'),
        api.get('/automations/meta/templates'),
        api.get('/automations/products'),
        api.get('/whatsapp/accounts').catch(() => ({ data: { data: [] } }))
      ]);
      setAutomations(autoRes.data?.data || []);
      setTemplates(tplRes.data?.data?.templates || []);
      setProducts(prodRes.data?.data || []);
      setAccounts(accRes.data?.data || []);
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.error?.message || 'Failed to load automations' });
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateAutomation(e) {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const res = await api.post('/automations', {
        name: newName.trim(),
        purpose: newPurpose.trim(),
        templateType: selectedTemplate,
        whatsappAccountId: newAccountId ? Number(newAccountId) : null
      });
      const created = res.data?.data;
      setShowNewModal(false);
      navigate(`/automations/${created.id}`);
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.message || 'Failed to create automation' });
    } finally {
      setCreating(false);
    }
  }

  async function handleDuplicate(id) {
    try {
      await api.post(`/automations/${id}/duplicate`);
      setFeedback({ type: 'success', text: 'Automation duplicated successfully.' });
      loadAll();
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to duplicate automation.' });
    }
  }

  async function handleDelete(id, name) {
    if (!window.confirm(`Delete automation "${name}"?`)) return;
    try {
      await api.delete(`/automations/${id}`);
      setFeedback({ type: 'success', text: 'Automation deleted.' });
      loadAll();
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to delete automation.' });
    }
  }

  async function handleTogglePublish(item) {
    try {
      if (item.status === 'published') {
        await api.post(`/automations/${item.id}/pause`);
        setFeedback({ type: 'info', text: `"${item.name}" paused.` });
      } else {
        await api.post(`/automations/${item.id}/publish`);
        setFeedback({ type: 'success', text: `"${item.name}" published and active!` });
      }
      loadAll();
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || 'Publish validation failed. Open Builder to review checks.'
      });
    }
  }

  async function handleAddProduct(e) {
    e.preventDefault();
    if (!prodForm.name.trim()) return;
    try {
      await api.post('/automations/products', {
        ...prodForm,
        price: Number(prodForm.price || 0)
      });
      setProdForm({ name: '', sku: '', price: '', description: '', product_url: '' });
      const res = await api.get('/automations/products');
      setProducts(res.data?.data || []);
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to add product' });
    }
  }

  async function handleDeleteProduct(pid) {
    try {
      await api.delete(`/automations/products/${pid}`);
      setProducts(prev => prev.filter(p => p.id !== pid));
    } catch {}
  }

  const filtered = automations.filter(a =>
    !search.trim() ||
    a.name?.toLowerCase().includes(search.toLowerCase()) ||
    (a.starts_with_summary || '').toLowerCase().includes(search.toLowerCase())
  );

  const statusBadge = (st) => {
    if (st === 'published') return 'bg-success-subtle text-success';
    if (st === 'paused') return 'bg-warning-subtle text-warning';
    if (st === 'archived') return 'bg-secondary-subtle text-secondary';
    return 'bg-light text-secondary border';
  };

  return (
    <div>
      <AiwavoHeader
        title="Automation messages"
        subtitle="Automatic WhatsApp conversations that explain products, answer common questions and collect call-back requests."
        onToggleSidebar={onToggleSidebar}
      />

      <div className="p-4">
        {/* Page Header & Actions Bar */}
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
          <div>
            <h4 className="fw-bold mb-1">Automation messages</h4>
            <p className="text-muted small mb-0">
              Automatic WhatsApp conversations that explain products, answer common questions and collect call-back requests.
            </p>
          </div>
          <div className="d-flex flex-wrap gap-2 align-items-center">
            <span className="badge bg-light text-dark border rounded-pill px-3 py-2">
              {automations.length} Automations
            </span>
            <button
              className="btn btn-outline-secondary btn-sm rounded-3 px-3 fw-semibold"
              onClick={() => setShowProductModal(true)}
            >
              <i className="bi bi-box-seam me-1"></i> Product Library ({products.length})
            </button>
            <button
              className="btn btn-success btn-sm rounded-3 px-3 fw-semibold"
              onClick={() => setShowNewModal(true)}
            >
              <i className="bi bi-plus-lg me-1"></i> New Automation
            </button>
          </div>
        </div>
        {feedback.text && (
          <div className={`alert alert-${feedback.type || 'info'} border-0 shadow-sm rounded-3 d-flex justify-content-between align-items-center mb-3`}>
            <span>{feedback.text}</span>
            <button className="btn-close btn-sm" onClick={() => setFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        {/* How This Works Expandable Panel */}
        <div className="card border-0 shadow-sm rounded-4 mb-4">
          <div
            className="p-3 d-flex justify-content-between align-items-center"
            style={{ cursor: 'pointer' }}
            onClick={() => setShowHowItWorks(!showHowItWorks)}
          >
            <div className="d-flex align-items-center gap-2 fw-semibold text-dark">
              <i className="bi bi-info-circle-fill text-primary"></i>
              <span>How This Works</span>
            </div>
            <i className={`bi ${showHowItWorks ? 'bi-chevron-up' : 'bi-chevron-down'} text-muted`}></i>
          </div>
          {showHowItWorks && (
            <div className="px-3 pb-3 pt-0 border-top small text-secondary">
              <div className="row g-3 mt-1">
                <div className="col-md-4">
                  <strong>1. Trigger on Keyword or Campaign Button:</strong> Customers message a keyword (e.g. <code>menu</code>, <code>price</code>) or tap an interactive campaign button.
                </div>
                <div className="col-md-4">
                  <strong>2. Automated Multi-Step Conversation:</strong> Sends interactive buttons, product details, or qualification questions inside the 24-hour service window.
                </div>
                <div className="col-md-4">
                  <strong>3. Callback Leads &amp; Human Handover:</strong> Collects callback requests directly as leads or hands over to a team agent in Inbox.
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Search & Automations Listing Table */}
        <div className="card border-0 shadow-sm rounded-4 p-4">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
            <h6 className="fw-bold mb-0">All Automations ({filtered.length})</h6>
            <div className="input-group input-group-sm" style={{ maxWidth: 280 }}>
              <span className="input-group-text bg-white border-end-0 text-muted">
                <i className="bi bi-search"></i>
              </span>
              <input
                type="text"
                className="form-control border-start-0"
                placeholder="Search Automations..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
          </div>

          {loading ? (
            <div className="text-center py-5 text-muted">Loading automations...</div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-5 text-muted">
              <i className="bi bi-diagram-3 fs-1 d-block mb-2 text-success opacity-50"></i>
              <p className="mb-3">No WhatsApp automations created yet.</p>
              <button className="btn btn-success btn-sm rounded-3 px-4" onClick={() => setShowNewModal(true)}>
                + New Automation
              </button>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table align-middle mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Automation Name</th>
                    <th>Status</th>
                    <th>Starts With</th>
                    <th>Conversations</th>
                    <th>Callbacks</th>
                    <th>Updated</th>
                    <th className="text-end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(item => (
                    <tr key={item.id}>
                      <td>
                        <div
                          className="fw-bold text-dark"
                          style={{ cursor: 'pointer' }}
                          onClick={() => navigate(`/automations/${item.id}`)}
                        >
                          {item.name}
                        </div>
                        {item.purpose && <div className="text-muted small text-truncate" style={{ maxWidth: 240 }}>{item.purpose}</div>}
                      </td>
                      <td>
                        <span className={`badge rounded-pill text-capitalize px-2 py-1 ${statusBadge(item.status)}`}>
                          {item.status}
                        </span>
                      </td>
                      <td className="small text-secondary">{item.starts_with_summary || 'Not configured'}</td>
                      <td className="fw-semibold">{item.total_conversations || 0}</td>
                      <td className="fw-semibold text-success">{item.total_callbacks || 0}</td>
                      <td className="small text-muted">
                        {item.updated_at ? new Date(item.updated_at).toLocaleDateString('en-IN') : '-'}
                      </td>
                      <td className="text-end">
                        <div className="btn-group btn-group-sm">
                          <button
                            className="btn btn-outline-primary"
                            title="Edit"
                            onClick={() => navigate(`/automations/${item.id}`)}
                          >
                            <i className="bi bi-pencil"></i>
                          </button>
                          <button
                            className="btn btn-outline-secondary"
                            title="View Results"
                            onClick={() => navigate(`/automations/${item.id}?tab=results`)}
                          >
                            <i className="bi bi-bar-chart"></i>
                          </button>
                          <button
                            className={`btn ${item.status === 'published' ? 'btn-outline-warning' : 'btn-outline-success'}`}
                            title={item.status === 'published' ? 'Pause' : 'Publish'}
                            onClick={() => handleTogglePublish(item)}
                          >
                            <i className={`bi ${item.status === 'published' ? 'bi-pause-fill' : 'bi-play-fill'}`}></i>
                          </button>
                          <button
                            className="btn btn-outline-secondary"
                            title="Duplicate"
                            onClick={() => handleDuplicate(item.id)}
                          >
                            <i className="bi bi-files"></i>
                          </button>
                          <button
                            className="btn btn-outline-danger"
                            title="Delete"
                            onClick={() => handleDelete(item.id, item.name)}
                          >
                            <i className="bi bi-trash"></i>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* NEW AUTOMATION MODAL */}
      {showNewModal && (
        <div className="modal d-block" style={{ background: 'rgba(15, 23, 42, 0.55)', overflowY: 'auto' }}>
          <div className="modal-dialog modal-lg modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4">
              <div className="modal-header border-bottom px-4 py-3">
                <h5 className="modal-title fw-bold">Create New Automation</h5>
                <button className="btn-close" onClick={() => setShowNewModal(false)}></button>
              </div>
              <form onSubmit={handleCreateAutomation}>
                <div className="modal-body p-4">
                  <div className="mb-3 fw-semibold small text-uppercase text-muted">Step 1: Choose Starting Template</div>
                  <div className="row g-2 mb-4">
                    {templates.map(tpl => (
                      <div key={tpl.key} className="col-md-4 col-sm-6">
                        <div
                          onClick={() => setSelectedTemplate(tpl.key)}
                          className={`p-3 rounded-3 border h-100 ${selectedTemplate === tpl.key ? 'border-success bg-success-subtle bg-opacity-25' : 'bg-white'}`}
                          style={{ cursor: 'pointer' }}
                        >
                          <div className="d-flex align-items-center gap-2 mb-1">
                            <i className={`bi ${tpl.icon} text-success`}></i>
                            <strong className="small">{tpl.name}</strong>
                          </div>
                          <div className="text-muted" style={{ fontSize: 11.5 }}>{tpl.description}</div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="row g-3">
                    <div className="col-md-7">
                      <label className="form-label small fw-semibold">Automation Name * (max 100)</label>
                      <input
                        className="form-control"
                        maxLength={100}
                        placeholder="e.g. Product Enquiry & Callback Flow"
                        value={newName}
                        onChange={e => setNewName(e.target.value)}
                        required
                      />
                    </div>
                    <div className="col-md-5">
                      <label className="form-label small fw-semibold">WhatsApp Number</label>
                      <select className="form-select" value={newAccountId} onChange={e => setNewAccountId(e.target.value)}>
                        <option value="">All Connected Numbers</option>
                        {accounts.map(acc => (
                          <option key={acc.id} value={acc.id}>
                            {acc.verified_name || acc.display_name || acc.phone_number} ({acc.phone_number})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-12">
                      <label className="form-label small fw-semibold">Purpose (Optional, max 500)</label>
                      <textarea
                        className="form-control"
                        rows={2}
                        maxLength={500}
                        placeholder="Describe what this automation handles..."
                        value={newPurpose}
                        onChange={e => setNewPurpose(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
                <div className="modal-footer border-top px-4 py-3">
                  <button type="button" className="btn btn-light rounded-3 px-3" onClick={() => setShowNewModal(false)}>Cancel</button>
                  <button type="submit" className="btn btn-success rounded-3 px-4 fw-semibold" disabled={creating}>
                    {creating ? 'Creating...' : 'Create and Continue'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* PRODUCT LIBRARY MODAL */}
      {showProductModal && (
        <div className="modal d-block" style={{ background: 'rgba(15, 23, 42, 0.55)', overflowY: 'auto' }}>
          <div className="modal-dialog modal-lg modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4">
              <div className="modal-header border-bottom px-4 py-3">
                <h5 className="modal-title fw-bold">Product Library</h5>
                <button className="btn-close" onClick={() => setShowProductModal(false)}></button>
              </div>
              <div className="modal-body p-4">
                <form onSubmit={handleAddProduct} className="row g-2 mb-4 pb-3 border-bottom">
                  <div className="col-md-4">
                    <input className="form-control form-control-sm" placeholder="Product Name *" value={prodForm.name} onChange={e => setProdForm({ ...prodForm, name: e.target.value })} required />
                  </div>
                  <div className="col-md-2">
                    <input className="form-control form-control-sm" type="number" placeholder="Price (₹)" value={prodForm.price} onChange={e => setProdForm({ ...prodForm, price: e.target.value })} />
                  </div>
                  <div className="col-md-4">
                    <input className="form-control form-control-sm" placeholder="Short Description" value={prodForm.description} onChange={e => setProdForm({ ...prodForm, description: e.target.value })} />
                  </div>
                  <div className="col-md-2">
                    <button type="submit" className="btn btn-success btn-sm w-100">Add</button>
                  </div>
                </form>

                {products.length === 0 ? (
                  <p className="text-muted small text-center mb-0">No products in library yet.</p>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-sm align-middle mb-0">
                      <thead>
                        <tr>
                          <th>Name</th>
                          <th>Price</th>
                          <th>Description</th>
                          <th className="text-end">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {products.map(p => (
                          <tr key={p.id}>
                            <td className="fw-semibold">{p.name}</td>
                            <td>₹{Number(p.price || 0).toLocaleString('en-IN')}</td>
                            <td className="small text-muted">{p.description}</td>
                            <td className="text-end">
                              <button className="btn btn-sm btn-outline-danger" onClick={() => handleDeleteProduct(p.id)}>
                                <i className="bi bi-trash"></i>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
