import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';

export default function ProductDetails() {
  const { productId } = useParams();
  const navigate = useNavigate();
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const [product, setProduct] = useState(null);
  const [form, setForm] = useState({
    name: '',
    sku: '',
    price: '',
    currency: 'INR',
    description: '',
    image_url: '',
    product_url: ''
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  useEffect(() => {
    loadProduct();
  }, [productId]);

  async function loadProduct() {
    setLoading(true);
    try {
      const res = await api.get(`/automations/products/${productId}`);
      const p = res.data?.data;
      setProduct(p);
      setForm({
        name: p.name || '',
        sku: p.sku || '',
        price: p.price !== undefined && p.price !== null ? String(p.price) : '',
        currency: p.currency || 'INR',
        description: p.description || '',
        image_url: p.image_url || '',
        product_url: p.product_url || ''
      });
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.message || 'Product not found' });
    } finally {
      setLoading(false);
    }
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.put(`/automations/products/${productId}`, {
        name: form.name.trim(),
        sku: form.sku.trim(),
        price: Number(form.price || 0),
        currency: form.currency || 'INR',
        description: form.description.trim(),
        image_url: form.image_url.trim(),
        product_url: form.product_url.trim()
      });
      setProduct(res.data?.data);
      setFeedback({ type: 'success', text: 'Product details updated successfully.' });
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.message || 'Failed to update product' });
    } finally {
      setSaving(false);
    }
  }

  async function handleImageUpload(file) {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.post('/automations/upload-media', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      const url = res.data?.data?.url;
      if (url) {
        setForm(prev => ({ ...prev, image_url: url }));
        setFeedback({ type: 'success', text: 'Product image uploaded.' });
      }
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.message || 'Image upload failed' });
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm(`Delete product "${product?.name}"?`)) return;
    try {
      await api.delete(`/automations/products/${productId}`);
      navigate('/automations/products');
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to delete product' });
    }
  }

  return (
    <div style={{ background: '#F8FAFC', minHeight: '100vh' }}>
      <AiwavoHeader
        title={product?.name || 'Product Details'}
        subtitle="View and edit product information used in WhatsApp Automation flows."
        onToggleSidebar={onToggleSidebar}
      />

      <div className="p-4" style={{ maxWidth: 1200, margin: '0 auto' }}>
        {/* Header Bar */}
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
          <div className="d-flex align-items-center gap-3">
            <div
              className="d-flex align-items-center justify-content-center rounded-4 text-white flex-shrink-0"
              style={{
                width: 48,
                height: 48,
                background: 'linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%)',
                boxShadow: '0 6px 18px rgba(0, 102, 255, 0.22)'
              }}
            >
              <i className="bi bi-box-seam-fill fs-4"></i>
            </div>
            <div>
              <div className="d-flex align-items-center gap-2 flex-wrap">
                <h4 className="fw-bold mb-0" style={{ color: '#0F172A', letterSpacing: '-0.02em' }}>
                  {loading ? 'Loading...' : product?.name || 'Product Details'}
                </h4>
                {product?.sku && (
                  <span className="badge rounded-pill px-2 py-1" style={{ background: '#EFF6FF', color: '#0066FF', fontSize: 11.5 }}>
                    {product.sku}
                  </span>
                )}
                {product && (
                  <span className="badge rounded-pill px-2 py-1" style={{ background: '#ECFDF5', color: '#059669', fontSize: 11.5 }}>
                    Active
                  </span>
                )}
              </div>
              <p className="text-muted small mb-0">
                Manage pricing, description, image, and checkout/info link for WhatsApp automations.
              </p>
            </div>
          </div>

          <div className="d-flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-white bg-white border rounded-3 px-3 py-2 fw-semibold shadow-sm"
              style={{ fontSize: 13.5, color: '#334155', borderColor: '#E2E8F0' }}
              onClick={() => navigate('/automations/products')}
            >
              <i className="bi bi-arrow-left me-1"></i> Back to Product Library
            </button>
            {product && (
              <button
                type="button"
                className="btn btn-outline-danger rounded-3 px-3 py-2 fw-semibold"
                style={{ fontSize: 13.5 }}
                onClick={handleDelete}
              >
                <i className="bi bi-trash me-1"></i> Delete
              </button>
            )}
          </div>
        </div>

        {feedback.text && (
          <div className={`alert alert-${feedback.type || 'info'} border-0 shadow-sm rounded-3 d-flex justify-content-between align-items-center mb-4`}>
            <span>{feedback.text}</span>
            <button className="btn-close btn-sm" onClick={() => setFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        {loading ? (
          <div className="bg-white rounded-4 p-5 text-center text-muted" style={{ border: '1px solid #E2E8F0' }}>
            <div className="spinner-border spinner-border-sm text-primary me-2" role="status"></div>
            Loading product details...
          </div>
        ) : !product ? (
          <div className="bg-white rounded-4 p-5 text-center" style={{ border: '1px solid #E2E8F0' }}>
            <i className="bi bi-exclamation-circle fs-1 text-muted d-block mb-2"></i>
            <h6 className="fw-bold">Product not found</h6>
            <button className="btn btn-primary btn-sm mt-2" onClick={() => navigate('/automations/products')}>
              Return to Product Library
            </button>
          </div>
        ) : (
          <div className="row g-4">
            {/* Left: Edit Form */}
            <div className="col-lg-7">
              <div className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)' }}>
                <h6 className="fw-bold mb-3" style={{ color: '#0F172A' }}>Product Information</h6>
                <form onSubmit={handleSave}>
                  <div className="row g-3">
                    <div className="col-12">
                      <label className="form-label small fw-semibold">Product Name *</label>
                      <input
                        className="form-control"
                        maxLength={150}
                        value={form.name}
                        onChange={e => setForm({ ...form, name: e.target.value })}
                        required
                      />
                    </div>
                    <div className="col-md-5">
                      <label className="form-label small fw-semibold">Price</label>
                      <div className="input-group">
                        <span className="input-group-text bg-light">₹</span>
                        <input
                          className="form-control"
                          type="number"
                          min="0"
                          step="0.01"
                          value={form.price}
                          onChange={e => setForm({ ...form, price: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="col-md-3">
                      <label className="form-label small fw-semibold">Currency</label>
                      <select
                        className="form-select"
                        value={form.currency}
                        onChange={e => setForm({ ...form, currency: e.target.value })}
                      >
                        <option value="INR">INR (₹)</option>
                        <option value="USD">USD ($)</option>
                        <option value="EUR">EUR (€)</option>
                      </select>
                    </div>
                    <div className="col-md-4">
                      <label className="form-label small fw-semibold">SKU</label>
                      <input
                        className="form-control"
                        maxLength={80}
                        placeholder="e.g. MAI-PRO-02"
                        value={form.sku}
                        onChange={e => setForm({ ...form, sku: e.target.value })}
                      />
                    </div>
                    <div className="col-12">
                      <label className="form-label small fw-semibold">Product Link (URL)</label>
                      <div className="input-group">
                        <input
                          className="form-control"
                          type="url"
                          maxLength={500}
                          placeholder="https://example.com/product"
                          value={form.product_url}
                          onChange={e => setForm({ ...form, product_url: e.target.value })}
                        />
                        {form.product_url && (
                          <a
                            href={form.product_url}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-outline-secondary"
                            title="Open link"
                          >
                            <i className="bi bi-box-arrow-up-right"></i>
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="col-12">
                      <label className="form-label small fw-semibold">Product Image URL</label>
                      <div className="d-flex gap-2">
                        <input
                          className="form-control"
                          maxLength={500}
                          placeholder="https://... or upload image"
                          value={form.image_url}
                          onChange={e => setForm({ ...form, image_url: e.target.value })}
                        />
                        <label className="btn btn-outline-primary flex-shrink-0 mb-0" style={{ cursor: 'pointer' }}>
                          {uploading ? 'Uploading...' : 'Upload'}
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            hidden
                            disabled={uploading}
                            onChange={e => handleImageUpload(e.target.files?.[0])}
                          />
                        </label>
                      </div>
                    </div>
                    <div className="col-12">
                      <label className="form-label small fw-semibold">Description</label>
                      <textarea
                        className="form-control"
                        rows={4}
                        maxLength={1000}
                        placeholder="Describe product features, benefits, and pricing details..."
                        value={form.description}
                        onChange={e => setForm({ ...form, description: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="d-flex justify-content-between align-items-center mt-4 pt-3 border-top">
                    <span className="text-muted small">
                      Created: {product.created_at ? new Date(product.created_at).toLocaleDateString('en-IN') : '-'}
                    </span>
                    <button
                      type="submit"
                      className="btn border-0 rounded-3 px-4 py-2 text-white fw-semibold"
                      style={{ background: 'linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%)' }}
                      disabled={saving}
                    >
                      {saving ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                </form>
              </div>
            </div>

            {/* Right: Live WhatsApp Preview */}
            <div className="col-lg-5">
              <div className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)' }}>
                <h6 className="fw-bold mb-1" style={{ color: '#0F172A' }}>WhatsApp Message Preview</h6>
                <p className="text-muted small mb-3">How this product appears in an automation flow.</p>

                <div
                  className="rounded-4 p-3"
                  style={{
                    background: '#ECE5DD',
                    backgroundImage: 'radial-gradient(#d7cfc7 1px, transparent 1px)',
                    backgroundSize: '14px 14px'
                  }}
                >
                  <div className="bg-white rounded-3 shadow-sm overflow-hidden" style={{ maxWidth: 320 }}>
                    {form.image_url ? (
                      <img
                        src={form.image_url}
                        alt={form.name}
                        style={{ width: '100%', maxHeight: 170, objectFit: 'cover' }}
                        onError={e => { e.currentTarget.style.display = 'none'; }}
                      />
                    ) : (
                      <div
                        className="d-flex align-items-center justify-content-center text-muted"
                        style={{ height: 110, background: '#F1F5F9', fontSize: 12 }}
                      >
                        <i className="bi bi-image me-2"></i> No product image set
                      </div>
                    )}
                    <div className="p-3">
                      <div className="fw-bold text-dark mb-1" style={{ fontSize: 14 }}>
                        {form.name || 'Product Name'}
                      </div>
                      <div className="fw-bold mb-2" style={{ color: '#059669', fontSize: 13.5 }}>
                        {form.currency === 'USD' ? '$' : form.currency === 'EUR' ? '€' : '₹'}
                        {Number(form.price || 0).toLocaleString('en-IN')}
                      </div>
                      <div className="text-secondary small mb-2" style={{ whiteSpace: 'pre-wrap' }}>
                        {form.description || 'Product description will appear here.'}
                      </div>
                      {form.product_url && (
                        <div className="small text-primary text-truncate">
                          {form.product_url}
                        </div>
                      )}
                      <div className="text-end text-muted mt-1" style={{ fontSize: 10 }}>
                        12:00 PM
                      </div>
                    </div>
                    <div className="border-top text-center py-2 small fw-semibold" style={{ color: '#0066FF' }}>
                      <i className="bi bi-telephone me-1"></i> Request Callback
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

