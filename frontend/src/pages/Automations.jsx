import React, { useState, useEffect } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';

export default function Automations({ isProductsPage = false }) {
  const navigate = useNavigate();
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const [automations, setAutomations] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [products, setProducts] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [buttonSets, setButtonSets] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // New Automation Modal
  const [showNewModal, setShowNewModal] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState('blank');
  const [newName, setNewName] = useState('');
  const [newPurpose, setNewPurpose] = useState('');
  const [newAccountId, setNewAccountId] = useState('');
  const [newButtonSetId, setNewButtonSetId] = useState('');
  const [newButtonId, setNewButtonId] = useState('');
  const [creating, setCreating] = useState(false);

  // Product Library Modal
  const [showProductModal, setShowProductModal] = useState(false);
  const [showAddProductModal, setShowAddProductModal] = useState(false);
  const [addingProduct, setAddingProduct] = useState(false);
  const [prodSearch, setProdSearch] = useState('');
  const [prodForm, setProdForm] = useState({ name: '', sku: '', price: '', description: '', product_url: '' });

  useEffect(() => {
    loadAll();
  }, []);

  async function loadAll() {
    setLoading(true);
    try {
      const [autoRes, tplRes, prodRes, accRes, btnRes] = await Promise.all([
        api.get('/automations'),
        api.get('/automations/meta/templates'),
        api.get('/automations/products'),
        api.get('/whatsapp/accounts').catch(() => ({ data: { data: [] } })),
        api.get('/interactive-buttons').catch(() => ({ data: { data: [] } }))
      ]);
      setAutomations(autoRes.data?.data || []);
      setTemplates(tplRes.data?.data?.templates || []);
      setProducts(prodRes.data?.data || []);
      setAccounts(accRes.data?.data || []);
      setButtonSets(btnRes.data?.data || []);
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
        whatsappAccountId: newAccountId ? Number(newAccountId) : null,
        buttonSetId: newButtonSetId ? Number(newButtonSetId) : null,
        buttonIds: newButtonId ? [newButtonId] : []
      });
      const created = res.data?.data;
      setShowNewModal(false);
      setNewButtonSetId('');
      setNewButtonId('');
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
    setAddingProduct(true);
    try {
      await api.post('/automations/products', {
        ...prodForm,
        price: Number(prodForm.price || 0)
      });
      setProdForm({ name: '', sku: '', price: '', description: '', product_url: '' });
      const res = await api.get('/automations/products');
      setProducts(res.data?.data || []);
      setShowAddProductModal(false);
      setFeedback({ type: 'success', text: 'Product added to library.' });
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to add product' });
    } finally {
      setAddingProduct(false);
    }
  }

  async function handleDeleteProduct(pid) {
    try {
      await api.delete(`/automations/products/${pid}`);
      setProducts(prev => prev.filter(p => p.id !== pid));
    } catch {}
  }

  const filtered = automations.filter(a => {
    const matchesStatus = statusFilter === 'all' || a.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      a.name?.toLowerCase().includes(q) ||
      (a.purpose || '').toLowerCase().includes(q) ||
      (a.starts_with_summary || '').toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const publishedCount = automations.filter(a => a.status === 'published').length;
  const draftCount = automations.filter(a => a.status === 'draft').length;
  const pausedCount = automations.filter(a => a.status === 'paused').length;
  const totalConversations = automations.reduce((sum, a) => sum + Number(a.total_conversations || 0), 0);
  const totalCallbacks = automations.reduce((sum, a) => sum + Number(a.total_callbacks || 0), 0);

  const statusMeta = (st) => {
    if (st === 'published') return { bg: '#ECFDF5', color: '#059669', border: '#A7F3D0', dot: '#10B981', label: 'Published' };
    if (st === 'paused') return { bg: '#FFFBEB', color: '#D97706', border: '#FDE68A', dot: '#F59E0B', label: 'Paused' };
    if (st === 'archived') return { bg: '#F1F5F9', color: '#64748B', border: '#CBD5E1', dot: '#94A3B8', label: 'Archived' };
    return { bg: '#F1F5F9', color: '#475569', border: '#E2E8F0', dot: '#64748B', label: 'Draft' };
  };

  const filteredProducts = products.filter(p => {
    const q = prodSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (p.name || '').toLowerCase().includes(q) ||
      (p.sku || '').toLowerCase().includes(q) ||
      (p.description || '').toLowerCase().includes(q)
    );
  });

  if (isProductsPage) {
    return (
      <div style={{ background: '#F8FAFC', minHeight: '100vh' }}>
        <AiwavoHeader
          title="Product Library"
          subtitle="Manage products used in your WhatsApp Automation flows and Product Catalogue messages."
          onToggleSidebar={onToggleSidebar}
        />

        <div className="p-4" style={{ maxWidth: 1400, margin: '0 auto' }}>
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
                <i className="bi bi-box-seam-fill fs-4"></i>
              </div>
              <div>
                <h4 className="fw-bold mb-0" style={{ color: '#0F172A', letterSpacing: '-0.02em' }}>
                  Product Library
                </h4>
                <p className="text-muted small mb-0">
                  Add products to reuse across WhatsApp Automation Product Catalogue &amp; Enquiry flows.
                </p>
              </div>
            </div>
            <div className="d-flex flex-wrap gap-2 align-items-center">
              <button
                className="btn btn-white bg-white border rounded-3 px-3 py-2 fw-semibold shadow-sm"
                style={{ fontSize: 13.5, color: '#334155', borderColor: '#E2E8F0' }}
                onClick={() => navigate('/automations')}
              >
                <i className="bi bi-arrow-left me-1"></i> Back to Automations
              </button>
              <button
                className="btn border-0 rounded-3 px-3 py-2 fw-semibold text-white d-flex align-items-center gap-2"
                style={{
                  fontSize: 13.5,
                  background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))',
                  boxShadow: '0 4px 14px rgba(0, 168, 68, 0.28)'
                }}
                onClick={() => setShowAddProductModal(true)}
              >
                <i className="bi bi-plus-lg"></i>
                <span>Add New Product</span>
              </button>
            </div>
          </div>

          {feedback.text && (
            <div className={`alert alert-${feedback.type || 'info'} border-0 shadow-sm rounded-3 d-flex justify-content-between align-items-center mb-4`}>
              <span>{feedback.text}</span>
              <button className="btn-close btn-sm" onClick={() => setFeedback({ type: '', text: '' })}></button>
            </div>
          )}

          {/* Product KPI Strip */}
          <div className="row g-3 mb-4">
            {[
              {
                label: 'Total Products',
                value: products.length,
                sub: 'Available in catalogue',
                icon: 'bi-box-seam-fill',
                iconBg: '#ECFDF5',
                iconColor: '#00A844'
              },
              {
                label: 'Priced Items',
                value: products.filter(p => Number(p.price || 0) > 0).length,
                sub: 'Ready for instant quote',
                icon: 'bi-currency-rupee',
                iconBg: '#F0FDF4',
                iconColor: '#16A34A'
              },
              {
                label: 'With Product Links',
                value: products.filter(p => Boolean(p.product_url)).length,
                sub: 'Direct checkout / info URL',
                icon: 'bi-link-45deg',
                iconBg: '#FEF3C7',
                iconColor: '#D97706'
              }
            ].map((stat, idx) => (
              <div key={idx} className="col-sm-4">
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

          {/* Products List Table */}
          <div className="bg-white rounded-4 overflow-hidden" style={{ border: '1px solid #E2E8F0', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)' }}>
            <div className="px-4 py-3 border-bottom d-flex flex-wrap justify-content-between align-items-center gap-2" style={{ borderColor: '#E2E8F0' }}>
              <h6 className="fw-bold mb-0">Saved Products ({filteredProducts.length})</h6>
              <div className="input-group input-group-sm" style={{ maxWidth: 280 }}>
                <span className="input-group-text bg-light border-end-0 text-muted rounded-start-3">
                  <i className="bi bi-search"></i>
                </span>
                <input
                  type="text"
                  className="form-control bg-light border-start-0 rounded-end-3"
                  placeholder="Search product, SKU..."
                  value={prodSearch}
                  onChange={e => setProdSearch(e.target.value)}
                />
              </div>
            </div>
            {loading ? (
              <div className="text-center py-5 text-muted">
                <div className="spinner-border spinner-border-sm text-success me-2" role="status"></div>
                Loading products...
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="text-center py-5 px-3 text-muted">
                <div
                  className="mx-auto mb-3 rounded-4 d-flex align-items-center justify-content-center"
                  style={{ width: 64, height: 64, background: '#ECFDF5', color: '#00A844' }}
                >
                  <i className="bi bi-box-seam fs-2"></i>
                </div>
                <p className="mb-3 fw-semibold text-dark">
                  {prodSearch ? 'No matching products found.' : 'No products in your library yet.'}
                </p>
                {!prodSearch && (
                  <button
                    className="btn btn-sm border-0 rounded-3 px-4 py-2 text-white fw-semibold"
                    style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))' }}
                    onClick={() => setShowAddProductModal(true)}
                  >
                    <i className="bi bi-plus-lg me-1"></i> Add New Product
                  </button>
                )}
              </div>
            ) : (
              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0">
                  <thead style={{ background: '#F8FAFC' }}>
                    <tr style={{ fontSize: 12, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                      <th className="ps-4 py-3 fw-semibold border-bottom">Product Name</th>
                      <th className="py-3 fw-semibold border-bottom">SKU</th>
                      <th className="py-3 fw-semibold border-bottom">Price</th>
                      <th className="py-3 fw-semibold border-bottom">Description</th>
                      <th className="pe-4 py-3 fw-semibold border-bottom text-end">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProducts.map(p => (
                      <tr key={p.id}>
                        <td className="ps-4 py-3 fw-semibold text-dark">
                          <div
                            style={{ cursor: 'pointer', color: '#0F172A' }}
                            className="fw-bold"
                            onClick={() => navigate(`/automations/products/${p.id}`)}
                          >
                            {p.name}
                          </div>
                          {p.product_url && (
                            <a href={p.product_url} target="_blank" rel="noreferrer" className="small text-success text-decoration-none">
                              {p.product_url}
                            </a>
                          )}
                        </td>
                        <td className="py-3 small text-muted">{p.sku || '-'}</td>
                        <td className="py-3 fw-semibold" style={{ color: '#059669' }}>
                          ₹{Number(p.price || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 small text-muted">{p.description || '-'}</td>
                        <td className="pe-4 py-3 text-end">
                          <div className="d-inline-flex gap-1">
                            <button
                              className="btn btn-sm btn-light border rounded-2"
                              onClick={() => navigate(`/automations/products/${p.id}`)}
                              title="Product Details"
                            >
                              <i className="bi bi-eye text-success"></i>
                            </button>
                            <button className="btn btn-sm btn-light border rounded-2" onClick={() => handleDeleteProduct(p.id)} title="Delete">
                              <i className="bi bi-trash text-danger"></i>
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

        {/* ADD NEW PRODUCT POPUP MODAL */}
        {showAddProductModal && (
          <div className="modal d-block" style={{ background: 'rgba(15, 23, 42, 0.55)', overflowY: 'auto' }}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content border-0 shadow-lg rounded-4">
                <div className="modal-header border-bottom px-4 py-3">
                  <h5 className="modal-title fw-bold">Add New Product</h5>
                  <button type="button" className="btn-close" onClick={() => setShowAddProductModal(false)}></button>
                </div>
                <form onSubmit={handleAddProduct}>
                  <div className="modal-body p-4">
                    <div className="row g-3">
                      <div className="col-12">
                        <label className="form-label small fw-semibold">Product Name *</label>
                        <input
                          className="form-control"
                          placeholder="e.g. Pragati AI Pro Plan"
                          value={prodForm.name}
                          onChange={e => setProdForm({ ...prodForm, name: e.target.value })}
                          required
                        />
                      </div>
                      <div className="col-md-6">
                        <label className="form-label small fw-semibold">Price (₹)</label>
                        <input
                          className="form-control"
                          type="number"
                          min="0"
                          placeholder="2999"
                          value={prodForm.price}
                          onChange={e => setProdForm({ ...prodForm, price: e.target.value })}
                        />
                      </div>
                      <div className="col-md-6">
                        <label className="form-label small fw-semibold">SKU (Optional)</label>
                        <input
                          className="form-control"
                          placeholder="e.g. SKU-101"
                          value={prodForm.sku}
                          onChange={e => setProdForm({ ...prodForm, sku: e.target.value })}
                        />
                      </div>
                      <div className="col-12">
                        <label className="form-label small fw-semibold">Product Link (Optional)</label>
                        <input
                          className="form-control"
                          type="url"
                          placeholder="https://example.com/product"
                          value={prodForm.product_url}
                          onChange={e => setProdForm({ ...prodForm, product_url: e.target.value })}
                        />
                      </div>
                      <div className="col-12">
                        <label className="form-label small fw-semibold">Short Description</label>
                        <textarea
                          className="form-control"
                          rows={3}
                          placeholder="Key highlights shown to customers..."
                          value={prodForm.description}
                          onChange={e => setProdForm({ ...prodForm, description: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="modal-footer border-top px-4 py-3">
                    <button type="button" className="btn btn-light rounded-3 px-3" onClick={() => setShowAddProductModal(false)}>
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn border-0 rounded-3 px-4 fw-semibold text-white"
                      style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))' }}
                      disabled={addingProduct}
                    >
                      {addingProduct ? 'Adding...' : 'Add Product'}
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

  return (
    <div style={{ background: '#F8FAFC', minHeight: '100vh' }}>
      <AiwavoHeader
        title="Automation messages"
        subtitle="Automatic WhatsApp conversations that explain products, answer common questions and collect call-back requests."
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
              <i className="bi bi-diagram-3-fill fs-4"></i>
            </div>
            <div>
              <h4 className="fw-bold mb-0" style={{ color: '#0F172A', letterSpacing: '-0.02em' }}>
                Automation Messages
              </h4>
              <p className="text-muted small mb-0">
                Automatic WhatsApp conversations that explain products, answer questions &amp; collect callbacks.
              </p>
            </div>
          </div>

          <div className="d-flex flex-wrap gap-2 align-items-center">
            <button
              className="btn btn-white bg-white border rounded-3 px-3 py-2 fw-semibold d-flex align-items-center gap-2 shadow-sm"
              style={{ fontSize: 13.5, color: '#334155', borderColor: '#E2E8F0' }}
              onClick={() => setShowProductModal(true)}
            >
              <i className="bi bi-box-seam text-success"></i>
              <span>Product Library</span>
              <span className="badge rounded-pill" style={{ background: '#ECFDF5', color: '#00A844' }}>
                {products.length}
              </span>
            </button>
            <button
              className="btn border-0 rounded-3 px-3 py-2 fw-semibold text-white d-flex align-items-center gap-2"
              style={{
                fontSize: 13.5,
                background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))',
                boxShadow: '0 4px 14px rgba(0, 168, 68, 0.28)'
              }}
              onClick={() => setShowNewModal(true)}
            >
              <i className="bi bi-plus-lg"></i>
              <span>New Automation</span>
            </button>
          </div>
        </div>

        {feedback.text && (
          <div className={`alert alert-${feedback.type || 'info'} border-0 shadow-sm rounded-3 d-flex justify-content-between align-items-center mb-4`}>
            <span>{feedback.text}</span>
            <button className="btn-close btn-sm" onClick={() => setFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        {/* KPI Stat Cards */}
        <div className="row g-3 mb-4">
          {[
            {
              label: 'Total Automations',
              value: automations.length,
              sub: `${draftCount} draft • ${pausedCount} paused`,
              icon: 'bi-diagram-3',
              iconBg: '#ECFDF5',
              iconColor: '#00A844'
            },
            {
              label: 'Live & Published',
              value: publishedCount,
              sub: 'Active on WhatsApp webhook',
              icon: 'bi-lightning-charge-fill',
              iconBg: '#F0FDF4',
              iconColor: '#16A34A'
            },
            {
              label: 'Total Conversations',
              value: totalConversations.toLocaleString('en-IN'),
              sub: 'Triggered by users',
              icon: 'bi-chat-dots-fill',
              iconBg: '#EFF6FF',
              iconColor: '#2563EB'
            },
            {
              label: 'Callback Requests',
              value: totalCallbacks.toLocaleString('en-IN'),
              sub: 'Leads captured for team',
              icon: 'bi-telephone-inbound-fill',
              iconBg: '#FEF3C7',
              iconColor: '#D97706'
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

        {/* How This Works Expandable Panel */}
        <div
          className="bg-white rounded-4 mb-4 overflow-hidden"
          style={{ border: '1px solid #A7F3D0', boxShadow: '0 1px 3px rgba(15, 23, 42, 0.03)' }}
        >
          <div
            className="px-4 py-3 d-flex justify-content-between align-items-center"
            style={{ cursor: 'pointer', background: showHowItWorks ? '#ECFDF5' : '#F6FEF9' }}
            onClick={() => setShowHowItWorks(!showHowItWorks)}
          >
            <div className="d-flex align-items-center gap-2 fw-semibold" style={{ color: '#065F46', fontSize: 13.5 }}>
              <i className="bi bi-info-circle-fill" style={{ color: '#00A844' }}></i>
              <span>How WhatsApp Automations Work</span>
            </div>
            <span className="small text-success fw-medium d-flex align-items-center gap-1">
              {showHowItWorks ? 'Hide' : 'Learn more'}
              <i className={`bi ${showHowItWorks ? 'bi-chevron-up' : 'bi-chevron-down'}`}></i>
            </span>
          </div>
          {showHowItWorks && (
            <div className="p-4 border-top" style={{ borderColor: '#A7F3D0' }}>
              <div className="row g-3">
                <div className="col-md-4">
                  <div className="p-3 rounded-3 h-100" style={{ background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                    <div className="fw-bold small mb-1" style={{ color: '#00A844' }}>1. Trigger on Keyword or Button</div>
                    <div className="small text-secondary">
                      Customers message a keyword (e.g. <code>menu</code>, <code>price</code>) or tap an interactive campaign template button.
                    </div>
                  </div>
                </div>
                <div className="col-md-4">
                  <div className="p-3 rounded-3 h-100" style={{ background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                    <div className="fw-bold small mb-1" style={{ color: '#059669' }}>2. Multi-Step Interactive Flow</div>
                    <div className="small text-secondary">
                      Automatically replies with quick-reply buttons, product cards, media, or qualification questions inside the 24h window.
                    </div>
                  </div>
                </div>
                <div className="col-md-4">
                  <div className="p-3 rounded-3 h-100" style={{ background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                    <div className="fw-bold small mb-1" style={{ color: '#D97706' }}>3. Callback Leads &amp; Handover</div>
                    <div className="small text-secondary">
                      Captures callback requests directly as leads in Lead Manager or hands over chats to a human agent in Inbox.
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Search, Filter & Automations Listing Table */}
        <div
          className="bg-white rounded-4 overflow-hidden"
          style={{ border: '1px solid #E2E8F0', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)' }}
        >
          <div className="p-3 px-4 border-bottom d-flex flex-wrap justify-content-between align-items-center gap-3" style={{ borderColor: '#E2E8F0' }}>
            <div className="d-flex flex-wrap align-items-center gap-2">
              {[
                { key: 'all', label: `All (${automations.length})` },
                { key: 'published', label: `Published (${publishedCount})` },
                { key: 'draft', label: `Draft (${draftCount})` },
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
                placeholder="Search automations or keywords..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
          </div>

          {loading ? (
            <div className="text-center py-5 text-muted">
              <div className="spinner-border spinner-border-sm text-success me-2" role="status"></div>
              Loading automations...
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-5 px-3">
              <div
                className="mx-auto mb-3 rounded-4 d-flex align-items-center justify-content-center"
                style={{ width: 64, height: 64, background: '#ECFDF5', color: '#00A844' }}
              >
                <i className="bi bi-diagram-3 fs-2"></i>
              </div>
              <h6 className="fw-bold text-dark mb-1">
                {search || statusFilter !== 'all' ? 'No matching automations found' : 'No WhatsApp automations yet'}
              </h6>
              <p className="text-muted small mb-3">
                {search || statusFilter !== 'all'
                  ? 'Try clearing your search or switching the status filter.'
                  : 'Create your first automated WhatsApp flow to reply instantly and capture leads 24/7.'}
              </p>
              {!search && statusFilter === 'all' && (
                <button
                  className="btn btn-sm border-0 rounded-3 px-4 py-2 text-white fw-semibold"
                  style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))' }}
                  onClick={() => setShowNewModal(true)}
                >
                  <i className="bi bi-plus-lg me-1"></i> Create First Automation
                </button>
              )}
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0">
                <thead style={{ background: '#F8FAFC' }}>
                  <tr style={{ fontSize: 12, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                    <th className="ps-4 py-3 fw-semibold border-bottom">Automation Name</th>
                    <th className="py-3 fw-semibold border-bottom">Status</th>
                    <th className="py-3 fw-semibold border-bottom">Starts With</th>
                    <th className="py-3 fw-semibold border-bottom text-center">Conversations</th>
                    <th className="py-3 fw-semibold border-bottom text-center">Callbacks</th>
                    <th className="py-3 fw-semibold border-bottom">Updated</th>
                    <th className="pe-4 py-3 fw-semibold border-bottom text-end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(item => {
                    const st = statusMeta(item.status);
                    return (
                      <tr key={item.id} style={{ borderColor: '#F1F5F9' }}>
                        <td className="ps-4 py-3">
                          <div className="d-flex align-items-center gap-3">
                            <div
                              className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
                              style={{ width: 38, height: 38, background: '#ECFDF5', color: '#00A844' }}
                            >
                              <i className="bi bi-robot"></i>
                            </div>
                            <div className="min-w-0">
                              <div
                                className="fw-bold text-dark"
                                style={{ cursor: 'pointer', fontSize: 14 }}
                                onClick={() => navigate(`/automations/${item.id}`)}
                              >
                                {item.name}
                              </div>
                              {item.purpose && (
                                <div className="text-muted text-truncate" style={{ maxWidth: 260, fontSize: 12 }}>
                                  {item.purpose}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3">
                          <span
                            className="badge rounded-pill d-inline-flex align-items-center gap-1 px-2 py-1 fw-semibold"
                            style={{ background: st.bg, color: st.color, border: `1px solid ${st.border}`, fontSize: 11.5 }}
                          >
                            <span style={{ width: 6, height: 6, borderRadius: '50%', background: st.dot, display: 'inline-block' }}></span>
                            {st.label}
                          </span>
                        </td>
                        <td className="py-3">
                          <span
                            className="d-inline-block rounded-2 px-2 py-1 small"
                            style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', color: '#475569', fontSize: 12, maxWidth: 240 }}
                          >
                            {item.starts_with_summary || 'Not configured'}
                          </span>
                        </td>
                        <td className="py-3 text-center fw-semibold" style={{ color: '#0F172A' }}>
                          {item.total_conversations || 0}
                        </td>
                        <td className="py-3 text-center fw-semibold" style={{ color: '#059669' }}>
                          {item.total_callbacks || 0}
                        </td>
                        <td className="py-3 small text-muted">
                          {item.updated_at ? new Date(item.updated_at).toLocaleDateString('en-IN') : '-'}
                        </td>
                        <td className="pe-4 py-3 text-end">
                          <div className="d-inline-flex gap-1">
                            <button
                              className="btn btn-sm btn-light border rounded-2"
                              title="Edit Builder"
                              onClick={() => navigate(`/automations/${item.id}`)}
                            >
                              <i className="bi bi-pencil text-success"></i>
                            </button>
                            <button
                              className="btn btn-sm btn-light border rounded-2"
                              title="View Results"
                              onClick={() => navigate(`/automations/${item.id}?tab=results`)}
                            >
                              <i className="bi bi-bar-chart text-secondary"></i>
                            </button>
                            <button
                              className="btn btn-sm btn-light border rounded-2"
                              title={item.status === 'published' ? 'Pause Automation' : 'Publish Automation'}
                              onClick={() => handleTogglePublish(item)}
                            >
                              <i className={`bi ${item.status === 'published' ? 'bi-pause-fill text-warning' : 'bi-play-fill text-success'}`}></i>
                            </button>
                            <button
                              className="btn btn-sm btn-light border rounded-2"
                              title="Duplicate"
                              onClick={() => handleDuplicate(item.id)}
                            >
                              <i className="bi bi-files text-secondary"></i>
                            </button>
                            <button
                              className="btn btn-sm btn-light border rounded-2"
                              title="Delete"
                              onClick={() => handleDelete(item.id, item.name)}
                            >
                              <i className="bi bi-trash text-danger"></i>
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
                    {templates.map(tpl => {
                      const isSel = selectedTemplate === tpl.key;
                      return (
                        <div key={tpl.key} className="col-md-4 col-sm-6">
                          <div
                            onClick={() => setSelectedTemplate(tpl.key)}
                            className="p-3 rounded-3 h-100 position-relative"
                            style={{
                              cursor: 'pointer',
                              background: isSel ? '#ECFDF5' : '#FFFFFF',
                              border: isSel ? '1.5px solid #00A844' : '1px solid #E2E8F0',
                              transition: 'all 0.15s ease'
                            }}
                          >
                            <div className="d-flex align-items-center justify-content-between gap-2 mb-1">
                              <div className="d-flex align-items-center gap-2">
                                <i className={`bi ${tpl.icon}`} style={{ color: isSel ? '#00A844' : '#64748B' }}></i>
                                <strong className="small" style={{ color: '#0F172A' }}>{tpl.name}</strong>
                              </div>
                              {isSel && <i className="bi bi-check-circle-fill" style={{ color: '#00A844', fontSize: 14 }}></i>}
                            </div>
                            <div className="text-muted" style={{ fontSize: 11.5 }}>{tpl.description}</div>
                          </div>
                        </div>
                      );
                    })}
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
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">
                        Trigger by Interactive Button Set <span className="text-muted fw-normal">(Optional)</span>
                      </label>
                      <select
                        className="form-select"
                        value={newButtonSetId}
                        onChange={e => {
                          setNewButtonSetId(e.target.value);
                          setNewButtonId('');
                        }}
                      >
                        <option value="">-- None (Set trigger later) --</option>
                        {buttonSets.map(set => (
                          <option key={set.id} value={set.id}>
                            {set.name} ({set.component_type || set.set_type} • {(set.buttons || []).length} buttons)
                          </option>
                        ))}
                      </select>
                      <div className="form-text" style={{ fontSize: 11.5 }}>
                        Select an existing button set by its <strong>Name *</strong> to start this automation on tap.
                      </div>
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">
                        Trigger Button <span className="text-muted fw-normal">(Optional)</span>
                      </label>
                      <select
                        className="form-select"
                        value={newButtonId}
                        onChange={e => setNewButtonId(e.target.value)}
                        disabled={!newButtonSetId}
                      >
                        <option value="">
                          {newButtonSetId ? 'All buttons in this set' : 'Select a button set first'}
                        </option>
                        {(buttonSets.find(s => String(s.id) === String(newButtonSetId))?.buttons || []).map(btn => (
                          <option key={btn.stable_button_id} value={btn.stable_button_id}>
                            {btn.label}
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
                  <button
                    type="submit"
                    className="btn border-0 rounded-3 px-4 fw-semibold text-white"
                    style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))' }}
                    disabled={creating}
                  >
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
