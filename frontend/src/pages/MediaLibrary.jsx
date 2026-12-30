import React, { useState, useEffect, useRef } from 'react';
import { useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';

export default function MediaLibrary() {
  const { onToggleSidebar } = useOutletContext() || {};
  const fileInputRef = useRef(null);

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [copiedId, setCopiedId] = useState(null);

  // Upload state
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadFile, setUploadFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  // Rename state
  const [editingId, setEditingId] = useState(null);
  const [editingTitle, setEditingTitle] = useState('');

  // Preview modal
  const [previewItem, setPreviewItem] = useState(null);

  const fetchMedia = async () => {
    try {
      setLoading(true);
      const res = await api.get('/media');
      setItems(res.data?.data || []);
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to load server media library.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMedia();
  }, []);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!uploadFile) {
      setFeedback({ type: 'danger', text: 'Please choose an image, video, or document file first.' });
      return;
    }
    setUploading(true);
    setFeedback({ type: '', text: '' });
    try {
      const fd = new FormData();
      fd.append('file', uploadFile);
      if (uploadTitle.trim()) fd.append('title', uploadTitle.trim());
      await api.post('/media', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setUploadTitle('');
      setUploadFile(null);
      setShowUploadModal(false);
      setFeedback({ type: 'success', text: 'Media uploaded to your business server library!' });
      fetchMedia();
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.error?.message || err.response?.data?.message || 'Upload failed.'
      });
    } finally {
      setUploading(false);
    }
  };

  const handleSaveRename = async (id) => {
    if (!editingTitle.trim()) return;
    try {
      await api.patch(`/media/${id}`, { title: editingTitle.trim() });
      setEditingId(null);
      setEditingTitle('');
      setFeedback({ type: 'success', text: 'Media title updated.' });
      fetchMedia();
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to rename media.' });
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete "${item.title}" from server?`)) return;
    try {
      await api.delete(`/media/${item.id}`);
      setItems((prev) => prev.filter((x) => x.id !== item.id));
      setFeedback({ type: 'success', text: `"${item.title}" deleted from server.` });
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to delete media.' });
    }
  };

  const handleCopyUrl = (item) => {
    navigator.clipboard.writeText(item.url);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const counts = {
    all: items.length,
    image: items.filter((i) => i.media_type === 'image').length,
    video: items.filter((i) => i.media_type === 'video').length,
    document: items.filter((i) => i.media_type === 'document').length
  };

  const totalSizeKb = Math.round(items.reduce((s, i) => s + Number(i.size_bytes || 0), 0) / 1024);

  const filteredItems = items.filter((item) => {
    if (typeFilter !== 'all' && item.media_type !== typeFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      String(item.title || '').toLowerCase().includes(q) ||
      String(item.original_name || '').toLowerCase().includes(q)
    );
  });

  const formatSize = (bytes) => {
    const kb = Math.max(1, Math.round((bytes || 0) / 1024));
    return kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
  };

  return (
    <div>
      <AiwavoHeader
        title="Media Library"
        subtitle="Upload, manage, and reuse Images, Videos & Documents directly from your server"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="mt-page-container">
        {/* Top Hero Banner matching Templates / App theme */}
        <div className="mt-hero-banner">
          <div className="mt-hero-left">
            <div className="mt-hero-icon">
              <i className="bi bi-images"></i>
            </div>
            <div>
              <h1 className="mt-hero-title">Server Media Library</h1>
              <p className="mt-hero-subtitle">
                Business-isolated server storage for WhatsApp template headers, campaigns, and quick test sends.
              </p>
            </div>
          </div>
          <div className="mt-hero-actions">
            <button
              type="button"
              onClick={fetchMedia}
              className="mt-btn-sync"
              disabled={loading}
            >
              <i className={`bi bi-arrow-repeat ${loading ? 'spin-icon' : ''}`}></i>
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setShowUploadModal(true)}
              className="mt-btn-create"
            >
              <i className="bi bi-cloud-arrow-up-fill"></i>
              <span>Upload Media</span>
            </button>
          </div>
        </div>

        {feedback.text && (
          <div className={`alert alert-${feedback.type} alert-dismissible fade show mb-3 rounded-3`} role="alert">
            <i className={`bi ${feedback.type === 'success' ? 'bi-check-circle-fill' : 'bi-exclamation-triangle-fill'} me-2`}></i>
            {feedback.text}
            <button type="button" className="btn-close" onClick={() => setFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        {/* KPI Summary Strip */}
        <div className="row g-3 mb-4">
          {[
            { label: 'Total Files', value: counts.all, icon: 'bi-folder2-open', color: '#00A844', bg: '#ECFDF5' },
            { label: 'Images', value: counts.image, icon: 'bi-image-fill', color: '#0284C7', bg: '#E0F2FE' },
            { label: 'Videos', value: counts.video, icon: 'bi-camera-video-fill', color: '#7C3AED', bg: '#F3E8FF' },
            { label: 'Documents & Storage', value: `${counts.document} • ${totalSizeKb >= 1024 ? `${(totalSizeKb / 1024).toFixed(1)} MB` : `${totalSizeKb} KB`}`, icon: 'bi-file-earmark-pdf-fill', color: '#D97706', bg: '#FEF3C7' }
          ].map((stat, i) => (
            <div key={i} className="col-6 col-md-3">
              <div className="card border-0 shadow-sm rounded-4 h-100">
                <div className="card-body p-3 d-flex align-items-center gap-3">
                  <div
                    className="d-flex align-items-center justify-content-center rounded-3 flex-shrink-0"
                    style={{ width: 44, height: 44, background: stat.bg, color: stat.color, fontSize: 18 }}
                  >
                    <i className={`bi ${stat.icon}`}></i>
                  </div>
                  <div className="min-w-0">
                    <div className="text-muted small fw-medium">{stat.label}</div>
                    <div className="fw-bold fs-5 text-dark text-truncate">{stat.value}</div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Filter & Search Toolbar */}
        <div className="card border-0 shadow-sm rounded-4 mb-4">
          <div className="card-body p-3 d-flex flex-wrap align-items-center justify-content-between gap-3">
            <div className="d-flex flex-wrap gap-2">
              {[
                { id: 'all', label: `All (${counts.all})`, icon: 'bi-grid' },
                { id: 'image', label: `Images (${counts.image})`, icon: 'bi-image' },
                { id: 'video', label: `Videos (${counts.video})`, icon: 'bi-camera-video' },
                { id: 'document', label: `Documents (${counts.document})`, icon: 'bi-file-earmark-pdf' }
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTypeFilter(tab.id)}
                  className={`btn btn-sm rounded-3 px-3 fw-semibold d-flex align-items-center gap-1 ${
                    typeFilter === tab.id ? 'btn-success text-white' : 'btn-light text-secondary border'
                  }`}
                >
                  <i className={`bi ${tab.icon}`}></i>
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>

            <div className="input-group input-group-sm" style={{ maxWidth: 300 }}>
              <span className="input-group-text bg-white border-end-0 text-muted">
                <i className="bi bi-search"></i>
              </span>
              <input
                type="text"
                className="form-control border-start-0"
                placeholder="Search by title or filename..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  onClick={() => setSearch('')}
                >
                  <i className="bi bi-x"></i>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Media Grid */}
        {loading ? (
          <div className="card border-0 shadow-sm rounded-4 p-5 text-center text-muted">
            <div className="spinner-border text-success mx-auto mb-2" role="status"></div>
            <div>Loading your server media library...</div>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="card border-0 shadow-sm rounded-4 p-5 text-center">
            <div
              className="mx-auto mb-3 d-flex align-items-center justify-content-center rounded-circle"
              style={{ width: 64, height: 64, background: '#ECFDF5', color: '#00A844', fontSize: 28 }}
            >
              <i className="bi bi-cloud-arrow-up"></i>
            </div>
            <h5 className="fw-bold text-dark mb-1">No media files found</h5>
            <p className="text-muted small mb-3">
              Upload your Images, Videos, or PDFs once to your server and reuse them directly in Campaigns & Templates.
            </p>
            <div>
              <button type="button" className="btn btn-success px-4 fw-semibold" onClick={() => setShowUploadModal(true)}>
                <i className="bi bi-plus-lg me-1"></i> Upload First Media
              </button>
            </div>
          </div>
        ) : (
          <div className="row g-3">
            {filteredItems.map((item) => (
              <div key={item.id} className="col-12 col-sm-6 col-md-4 col-xl-3">
                <div className="card border-0 shadow-sm rounded-4 h-100 overflow-hidden">
                  {/* Preview Area */}
                  <div
                    className="position-relative bg-light d-flex align-items-center justify-content-center"
                    style={{ height: 170, cursor: 'pointer' }}
                    onClick={() => setPreviewItem(item)}
                  >
                    {item.media_type === 'image' ? (
                      <img
                        src={item.url}
                        alt={item.title}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : item.media_type === 'video' ? (
                      <div className="w-100 h-100 position-relative bg-dark d-flex align-items-center justify-content-center">
                        <video src={item.url} style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.75 }} />
                        <div
                          className="position-absolute d-flex align-items-center justify-content-center rounded-circle bg-white text-success shadow"
                          style={{ width: 44, height: 44 }}
                        >
                          <i className="bi bi-play-fill fs-4"></i>
                        </div>
                      </div>
                    ) : (
                      <div className="text-center px-3">
                        <i className="bi bi-file-earmark-pdf-fill text-danger" style={{ fontSize: 44 }}></i>
                        <div className="small text-muted text-truncate mt-1" style={{ maxWidth: 200 }}>
                          {item.original_name}
                        </div>
                      </div>
                    )}

                    <span
                      className="position-absolute top-0 start-0 m-2 badge rounded-pill text-uppercase"
                      style={{ background: 'rgba(15, 23, 42, 0.72)', backdropFilter: 'blur(4px)', fontSize: 10 }}
                    >
                      {item.media_type}
                    </span>
                    <span
                      className="position-absolute top-0 end-0 m-2 badge rounded-pill bg-white text-dark shadow-sm"
                      style={{ fontSize: 10 }}
                    >
                      {formatSize(item.size_bytes)}
                    </span>
                  </div>

                  {/* Card Body */}
                  <div className="card-body p-3 d-flex flex-column justify-content-between">
                    <div>
                      {editingId === item.id ? (
                        <div className="input-group input-group-sm mb-2">
                          <input
                            type="text"
                            className="form-control"
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            autoFocus
                          />
                          <button type="button" className="btn btn-success" onClick={() => handleSaveRename(item.id)}>
                            <i className="bi bi-check-lg"></i>
                          </button>
                          <button type="button" className="btn btn-outline-secondary" onClick={() => setEditingId(null)}>
                            <i className="bi bi-x"></i>
                          </button>
                        </div>
                      ) : (
                        <div className="fw-bold text-dark text-truncate mb-1" style={{ fontSize: 14 }} title={item.title}>
                          {item.title}
                        </div>
                      )}
                      <div className="text-muted text-truncate" style={{ fontSize: 11.5 }} title={item.original_name}>
                        {item.original_name}
                      </div>
                    </div>

                    <div className="d-flex align-items-center gap-2 mt-3 pt-2 border-top">
                      <button
                        type="button"
                        className={`btn btn-sm flex-fill fw-semibold ${
                          copiedId === item.id ? 'btn-success text-white' : 'btn-outline-success'
                        }`}
                        onClick={() => handleCopyUrl(item)}
                      >
                        <i className={`bi ${copiedId === item.id ? 'bi-check2' : 'bi-link-45deg'} me-1`}></i>
                        {copiedId === item.id ? 'Copied!' : 'Copy URL'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-light border text-secondary"
                        onClick={() => {
                          setEditingId(item.id);
                          setEditingTitle(item.title);
                        }}
                        title="Rename"
                      >
                        <i className="bi bi-pencil"></i>
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-light border text-danger"
                        onClick={() => handleDelete(item)}
                        title="Delete from Server"
                      >
                        <i className="bi bi-trash"></i>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Upload Media Modal */}
      {showUploadModal && (
        <div className="modal d-block" style={{ background: 'rgba(15, 23, 42, 0.55)', zIndex: 1055 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4 overflow-hidden">
              <div className="modal-header border-bottom px-4 py-3">
                <h5 className="modal-title fw-bold mb-0">
                  <i className="bi bi-cloud-arrow-up-fill text-success me-2"></i>
                  Upload Media to Server
                </h5>
                <button type="button" className="btn-close" onClick={() => !uploading && setShowUploadModal(false)}></button>
              </div>
              <form onSubmit={handleUpload}>
                <div className="modal-body p-4">
                  <div className="mb-3">
                    <label className="form-label small fw-semibold">Media Title (Optional)</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. Festive Offer Banner"
                      value={uploadTitle}
                      onChange={(e) => setUploadTitle(e.target.value)}
                      disabled={uploading}
                    />
                  </div>

                  <div
                    className="p-4 rounded-4 border text-center"
                    style={{
                      borderStyle: 'dashed',
                      borderWidth: 2,
                      borderColor: dragActive ? '#00A844' : '#CBD5E1',
                      background: dragActive ? '#ECFDF5' : '#F8FAFC',
                      cursor: 'pointer'
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragActive(true);
                    }}
                    onDragLeave={() => setDragActive(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragActive(false);
                      const f = e.dataTransfer.files?.[0];
                      if (f) setUploadFile(f);
                    }}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="d-none"
                      accept="image/png,image/jpeg,image/webp,video/mp4,video/3gpp,application/pdf,.doc,.docx,.xls,.xlsx"
                      onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                    />
                    <i className="bi bi-cloud-arrow-up text-success fs-1"></i>
                    <div className="fw-semibold text-dark mt-2">
                      {uploadFile ? uploadFile.name : 'Click or drag & drop file here'}
                    </div>
                    <div className="text-muted small mt-1">
                      Supports JPG, PNG, WEBP, MP4, PDF, DOC, XLS (Max 16 MB)
                    </div>
                  </div>
                </div>
                <div className="modal-footer border-top px-4 py-3">
                  <button
                    type="button"
                    className="btn btn-light border px-3"
                    onClick={() => setShowUploadModal(false)}
                    disabled={uploading}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-success fw-semibold px-4" disabled={uploading || !uploadFile}>
                    {uploading ? 'Uploading...' : 'Upload to Server'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewItem && (
        <div className="modal d-block" style={{ background: 'rgba(15, 23, 42, 0.72)', zIndex: 1060 }} onClick={() => setPreviewItem(null)}>
          <div className="modal-dialog modal-lg modal-dialog-centered" onClick={(e) => e.stopPropagation()}>
            <div className="modal-content border-0 shadow-lg rounded-4 overflow-hidden">
              <div className="modal-header border-bottom px-4 py-3">
                <h6 className="modal-title fw-bold mb-0 text-truncate">{previewItem.title}</h6>
                <button type="button" className="btn-close" onClick={() => setPreviewItem(null)}></button>
              </div>
              <div className="modal-body p-3 bg-dark text-center">
                {previewItem.media_type === 'image' ? (
                  <img src={previewItem.url} alt={previewItem.title} className="img-fluid rounded" style={{ maxHeight: '70vh' }} />
                ) : previewItem.media_type === 'video' ? (
                  <video src={previewItem.url} controls autoPlay className="w-100 rounded" style={{ maxHeight: '70vh' }} />
                ) : (
                  <div className="p-5 bg-white rounded">
                    <i className="bi bi-file-earmark-pdf-fill text-danger fs-1"></i>
                    <div className="fw-bold mt-2">{previewItem.original_name}</div>
                    <a href={previewItem.url} target="_blank" rel="noreferrer" className="btn btn-success btn-sm mt-3">
                      Open Document in New Tab
                    </a>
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
