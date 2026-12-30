import React, { useState, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';

export default function MediaLibrary() {
  const { onToggleSidebar } = useOutletContext() || {};
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Upload state
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadFile, setUploadFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  // Rename state
  const [editingId, setEditingId] = useState(null);
  const [editingTitle, setEditingTitle] = useState('');

  const fetchMedia = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (typeFilter !== 'all') params.set('type', typeFilter);
      if (search.trim()) params.set('search', search.trim());
      const res = await api.get(`/media?${params.toString()}`);
      setItems(res.data?.data || []);
    } catch {
      setFeedback({ type: 'danger', text: 'Failed to load server media library.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMedia();
  }, [typeFilter]);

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
      setFeedback({ type: 'success', text: 'Media uploaded to server successfully!' });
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

  const handleCopyUrl = (url) => {
    navigator.clipboard.writeText(url);
    setFeedback({ type: 'success', text: 'Server media URL copied to clipboard!' });
  };

  const filteredItems = items.filter((item) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      String(item.title || '').toLowerCase().includes(q) ||
      String(item.original_name || '').toLowerCase().includes(q)
    );
  });

  return (
    <div>
      <AiwavoHeader
        title="Server Media Library"
        subtitle="Upload, manage (CRUD), and reuse Image, Video & Document headers directly from your server"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="container-fluid py-4 px-3 px-md-4">
        {feedback.text && (
          <div className={`alert alert-${feedback.type} alert-dismissible fade show mb-3`} role="alert">
            {feedback.text}
            <button type="button" className="btn-close" onClick={() => setFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        {/* Upload Card */}
        <div className="card border-0 shadow-sm rounded-4 mb-4">
          <div className="card-body p-4">
            <h6 className="fw-bold mb-3">
              <i className="bi bi-cloud-arrow-up-fill text-success me-2"></i>
              Upload Media to Server
            </h6>
            <form onSubmit={handleUpload} className="row g-3 align-items-end">
              <div className="col-md-4">
                <label className="form-label small fw-semibold">Media Title (Optional)</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. Diwali Offer Banner"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  disabled={uploading}
                />
              </div>
              <div className="col-md-5">
                <label className="form-label small fw-semibold">Choose File (JPG, PNG, WEBP, MP4, PDF, DOC)</label>
                <input
                  type="file"
                  className="form-control"
                  accept="image/png,image/jpeg,image/webp,video/mp4,video/3gpp,application/pdf,.doc,.docx,.xls,.xlsx"
                  onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                  disabled={uploading}
                  required
                />
              </div>
              <div className="col-md-3">
                <button type="submit" className="btn btn-success w-100 fw-semibold" disabled={uploading}>
                  {uploading ? 'Uploading...' : 'Upload to Server'}
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
          <div className="btn-group">
            {[
              { id: 'all', label: 'All Media' },
              { id: 'image', label: 'Images' },
              { id: 'video', label: 'Videos' },
              { id: 'document', label: 'Documents' }
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`btn btn-sm ${typeFilter === tab.id ? 'btn-success' : 'btn-outline-secondary'}`}
                onClick={() => setTypeFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <input
            type="text"
            className="form-control form-control-sm"
            style={{ maxWidth: 280 }}
            placeholder="Search uploaded files..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {/* Media Grid */}
        {loading ? (
          <div className="text-center py-5 text-muted">Loading server media...</div>
        ) : filteredItems.length === 0 ? (
          <div className="card border-0 shadow-sm rounded-4 p-5 text-center text-muted">
            <i className="bi bi-images fs-1 mb-2 text-success opacity-50"></i>
            <div className="fw-semibold">No media files on server yet</div>
            <div className="small">Upload your first image, video, or PDF above to reuse it in Campaigns & Templates.</div>
          </div>
        ) : (
          <div className="row g-3">
            {filteredItems.map((item) => (
              <div key={item.id} className="col-12 col-sm-6 col-md-4 col-lg-3">
                <div className="card border-0 shadow-sm rounded-4 h-100 overflow-hidden">
                  <div
                    className="bg-light d-flex align-items-center justify-content-center"
                    style={{ height: 150 }}
                  >
                    {item.media_type === 'image' ? (
                      <img
                        src={item.url}
                        alt={item.title}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : item.media_type === 'video' ? (
                      <video
                        src={item.url}
                        controls
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <div className="text-center text-danger">
                        <i className="bi bi-file-earmark-pdf fs-1"></i>
                        <div className="small text-muted mt-1">{item.original_name}</div>
                      </div>
                    )}
                  </div>

                  <div className="card-body p-3 d-flex flex-column justify-content-between">
                    <div>
                      {editingId === item.id ? (
                        <div className="input-group input-group-sm mb-2">
                          <input
                            type="text"
                            className="form-control"
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn btn-success"
                            onClick={() => handleSaveRename(item.id)}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-secondary"
                            onClick={() => setEditingId(null)}
                          >
                            ×
                          </button>
                        </div>
                      ) : (
                        <div className="fw-bold small text-dark text-truncate mb-1" title={item.title}>
                          {item.title}
                        </div>
                      )}
                      <div className="d-flex align-items-center justify-content-between text-muted" style={{ fontSize: 11.5 }}>
                        <span className="badge bg-success-subtle text-success text-uppercase">{item.media_type}</span>
                        <span>{Math.max(1, Math.round((item.size_bytes || 0) / 1024))} KB</span>
                      </div>
                    </div>

                    <div className="d-flex align-items-center justify-content-between gap-1 mt-3 pt-2 border-top">
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-success flex-fill"
                        onClick={() => handleCopyUrl(item.url)}
                        title="Copy Server URL"
                      >
                        <i className="bi bi-clipboard me-1"></i>Copy URL
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary"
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
                        className="btn btn-sm btn-outline-danger"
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
    </div>
  );
}
