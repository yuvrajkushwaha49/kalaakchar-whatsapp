import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';

export default function HeaderMediaPicker({ mediaType = 'IMAGE', value = '', onChange }) {
  const normalizedType = String(mediaType || 'IMAGE').toUpperCase();
  const filterType = normalizedType === 'VIDEO' ? 'video' : normalizedType === 'DOCUMENT' ? 'document' : 'image';

  const [sourceMode, setSourceMode] = useState('server'); // 'server' | 'local'
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const fetchServerMedia = async () => {
    try {
      setLoading(true);
      const res = await api.get(`/media?type=${filterType}`);
      setItems(res.data?.data || []);
    } catch {
      // Non-blocking
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchServerMedia();
  }, [filterType]);

  const handleLocalUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', file.name.replace(/\.[^/.]+$/, ''));
      const res = await api.post('/media', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      const created = res.data?.data;
      if (created?.url) {
        setItems((prev) => [created, ...prev]);
        onChange?.(created.url, created.original_name || file.name);
        setSourceMode('server');
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || err.response?.data?.message || 'Failed to upload file to server.');
    } finally {
      setUploading(false);
    }
  };

  const acceptAttr =
    normalizedType === 'IMAGE'
      ? 'image/png,image/jpeg,image/webp'
      : normalizedType === 'VIDEO'
      ? 'video/mp4,video/3gpp'
      : 'application/pdf,.doc,.docx,.xls,.xlsx';

  return (
    <div className="p-3 rounded-3 border bg-light mt-2 mb-3">
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
        <label className="form-label small fw-bold mb-0">
          <i className="bi bi-cloud-arrow-up-fill text-success me-1"></i>
          Header {normalizedType} Media <span className="text-danger">*</span>
        </label>
        <Link to="/media-library" className="small text-success fw-semibold text-decoration-none">
          <i className="bi bi-folder2-open me-1"></i>Manage Media Library
        </Link>
      </div>

      {/* Source Switcher */}
      <div className="btn-group btn-group-sm w-100 mb-3 bg-white p-1 rounded-3 border">
        <button
          type="button"
          className={`btn btn-sm rounded-2 fw-semibold ${sourceMode === 'server' ? 'btn-success text-white' : 'btn-light border-0 text-secondary'}`}
          onClick={() => setSourceMode('server')}
        >
          <i className="bi bi-hdd-network me-1"></i>Direct from Server ({items.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm rounded-2 fw-semibold ${sourceMode === 'local' ? 'btn-success text-white' : 'btn-light border-0 text-secondary'}`}
          onClick={() => setSourceMode('local')}
        >
          <i className="bi bi-laptop me-1"></i>Upload from Local PC
        </button>
      </div>

      {error && (
        <div className="alert alert-danger py-2 px-3 small mb-2">
          <i className="bi bi-exclamation-triangle-fill me-1"></i>
          {error}
        </div>
      )}

      {sourceMode === 'local' ? (
        <div className="p-3 bg-white rounded-3 border border-dashed text-center">
          <input
            type="file"
            className="form-control form-control-sm"
            accept={acceptAttr}
            disabled={uploading}
            onChange={handleLocalUpload}
          />
          <div className="small text-muted mt-2">
            {uploading ? (
              <span className="text-success fw-semibold">
                <span className="spinner-border spinner-border-sm me-1"></span>
                Uploading to server first...
              </span>
            ) : (
              <span>File will be uploaded to your Server Media Library first, then attached automatically.</span>
            )}
          </div>
        </div>
      ) : (
        <div>
          {loading ? (
            <div className="small text-muted py-2">Loading server media...</div>
          ) : items.length === 0 ? (
            <div className="p-3 bg-white rounded-3 border text-center small text-muted">
              No {filterType} files on server yet. Switch to <strong>Upload from Local PC</strong> to upload one now.
            </div>
          ) : (
            <div className="d-flex flex-column gap-2" style={{ maxHeight: 190, overflowY: 'auto' }}>
              {items.map((item) => {
                const isSelected = value === item.url;
                return (
                  <div
                    key={item.id}
                    onClick={() => onChange?.(item.url, item.original_name || item.title)}
                    className={`d-flex align-items-center justify-content-between p-2 rounded-3 border bg-white`}
                    style={{
                      cursor: 'pointer',
                      borderColor: isSelected ? '#00A844' : '#E2E8F0',
                      background: isSelected ? '#ECFDF5' : '#FFFFFF'
                    }}
                  >
                    <div className="d-flex align-items-center gap-2 text-truncate">
                      {item.media_type === 'image' ? (
                        <img
                          src={item.url}
                          alt={item.title}
                          style={{ width: 36, height: 36, objectFit: 'cover', borderRadius: 6 }}
                        />
                      ) : (
                        <div
                          className="d-flex align-items-center justify-content-center bg-light border rounded"
                          style={{ width: 36, height: 36 }}
                        >
                          <i className={`bi ${item.media_type === 'video' ? 'bi-camera-video text-success' : 'bi-file-earmark-pdf text-danger'}`}></i>
                        </div>
                      )}
                      <div className="text-truncate">
                        <div className="small fw-semibold text-dark text-truncate">{item.title}</div>
                        <div className="text-muted" style={{ fontSize: 11 }}>
                          {item.original_name} • {Math.max(1, Math.round((item.size_bytes || 0) / 1024))} KB
                        </div>
                      </div>
                    </div>
                    {isSelected && (
                      <span className="badge bg-success ms-2">
                        <i className="bi bi-check-lg me-1"></i>Selected
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {value && (
        <div className="mt-2 p-2 bg-white rounded-3 border d-flex align-items-center justify-content-between gap-2">
          <div className="small text-truncate text-success fw-medium">
            <i className="bi bi-link-45deg me-1"></i>
            Server URL: <code>{value}</code>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-link text-danger p-0 text-decoration-none"
            onClick={() => onChange?.('', '')}
          >
            Clear
          </button>
        </div>
      )}
    </div>
  );
}
