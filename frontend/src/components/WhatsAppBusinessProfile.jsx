import React, { useState, useEffect, useRef } from 'react';
import api from '../services/api';

const VERTICAL_OPTIONS = [
  'OTHER',
  'AUTO',
  'BEAUTY',
  'APPAREL',
  'EDU',
  'ENTERTAIN',
  'EVENT_PLAN',
  'FINANCE',
  'GROCERY',
  'GOVT',
  'HOTEL',
  'HEALTH',
  'NONPROFIT',
  'PROF_SERVICES',
  'RETAIL',
  'TRAVEL',
  'RESTAURANT',
  'ALCOHOL',
  'ONLINE_GAMBLING',
  'PHYSICAL_GAMBLING',
  'OTC_DRUGS'
];

function formatSyncTimestamp(value) {
  if (!value) return 'Not synced yet';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Not synced yet';
  return `Last synced ${d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  })}, ${d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  })}`;
}

export default function WhatsAppBusinessProfile({ businessName = '' }) {
  const fileInputRef = useRef(null);

  const [accounts, setAccounts] = useState([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingPic, setUploadingPic] = useState(false);
  const [alert, setAlert] = useState({ type: '', text: '' });

  const [metaInfo, setMetaInfo] = useState({
    displayName: '',
    phoneNumber: '',
    connected: false,
    lastSyncedAt: null,
    profilePictureUrl: ''
  });

  const [form, setForm] = useState({
    description: '',
    address: '',
    email: '',
    vertical: 'OTHER',
    about: '',
    websites: ['']
  });

  const [savedSnapshot, setSavedSnapshot] = useState(null);

  const applyProfileData = (data) => {
    const websitesList = Array.isArray(data.websites) && data.websites.length > 0
      ? data.websites.slice(0, 2)
      : [''];

    const nextForm = {
      description: data.description || '',
      address: data.address || '',
      email: data.email || '',
      vertical: data.vertical || 'OTHER',
      about: data.about || '',
      websites: websitesList
    };

    setMetaInfo({
      displayName: data.displayName || businessName || 'WhatsApp Business',
      phoneNumber: data.phoneNumber || '',
      connected: Boolean(data.connected),
      lastSyncedAt: data.last_synced_at || null,
      profilePictureUrl: data.profile_picture_url || ''
    });
    setForm(nextForm);
    setSavedSnapshot(nextForm);
  };

  useEffect(() => {
    let mounted = true;
    const initAccounts = async () => {
      try {
        const res = await api.get('/whatsapp/accounts');
        const list = res.data?.data || [];
        if (!mounted) return;
        setAccounts(list);
        if (list.length > 0) {
          const primary = list.find(a => a.is_primary) || list[0];
          setSelectedAccountId(String(primary.id));
        } else {
          // Fallback load if no account list returned
          loadProfile('');
        }
      } catch {
        if (mounted) loadProfile('');
      }
    };
    initAccounts();
    return () => { mounted = false; };
  }, []);

  const loadProfile = async (accId) => {
    try {
      setLoading(true);
      const qs = accId ? `?accountId=${encodeURIComponent(accId)}` : '';
      const res = await api.get(`/whatsapp/business-profile${qs}`);
      if (res.data?.success && res.data?.data) {
        applyProfileData(res.data.data);
      }
    } catch (err) {
      setAlert({
        type: 'danger',
        text: err.response?.data?.error?.message || 'Failed to load WhatsApp Business Profile.'
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedAccountId) {
      loadProfile(selectedAccountId);
    }
  }, [selectedAccountId]);

  const showToast = (type, text) => {
    setAlert({ type, text });
    setTimeout(() => {
      setAlert((prev) => (prev.text === text ? { type: '', text: '' } : prev));
    }, 4500);
  };

  const handleSync = async () => {
    try {
      setSyncing(true);
      const res = await api.post('/whatsapp/business-profile/sync', {
        accountId: selectedAccountId ? Number(selectedAccountId) : undefined
      });
      if (res.data?.success && res.data?.data) {
        applyProfileData(res.data.data);
        showToast('success', 'WhatsApp Business Profile synced with Meta.');
      }
    } catch (err) {
      showToast('danger', err.response?.data?.error?.message || 'Failed to sync WhatsApp Business Profile.');
    } finally {
      setSyncing(false);
    }
  };

  const handleWebsiteChange = (index, value) => {
    setForm((prev) => {
      const next = [...prev.websites];
      next[index] = value;
      return { ...prev, websites: next };
    });
  };

  const handleAddWebsite = () => {
    setForm((prev) => {
      if (prev.websites.length >= 2) return prev;
      return { ...prev, websites: [...prev.websites, ''] };
    });
  };

  const handleRemoveWebsite = (index) => {
    setForm((prev) => {
      const filtered = prev.websites.filter((_, i) => i !== index);
      return { ...prev, websites: filtered.length > 0 ? filtered : [''] };
    });
  };

  const handleCancel = () => {
    if (savedSnapshot) {
      setForm(savedSnapshot);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      const cleanWebsites = form.websites.map((w) => w.trim()).filter(Boolean);
      const res = await api.put('/whatsapp/business-profile', {
        accountId: selectedAccountId ? Number(selectedAccountId) : undefined,
        description: form.description,
        address: form.address,
        email: form.email,
        vertical: form.vertical,
        about: form.about,
        websites: cleanWebsites
      });
      if (res.data?.success && res.data?.data) {
        applyProfileData(res.data.data);
        showToast('success', 'WhatsApp Business Profile saved successfully!');
      }
    } catch (err) {
      showToast('danger', err.response?.data?.error?.message || 'Failed to save WhatsApp Business Profile.');
    } finally {
      setSaving(false);
    }
  };

  const handlePictureSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      showToast('danger', 'Max size of 5MB allowed for Profile Picture.');
      return;
    }

    try {
      setUploadingPic(true);
      const fd = new FormData();
      fd.append('file', file);
      if (selectedAccountId) fd.append('accountId', selectedAccountId);
      const res = await api.post('/whatsapp/business-profile/picture', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      if (res.data?.success && res.data?.data) {
        applyProfileData(res.data.data);
        showToast('success', 'Profile picture updated successfully!');
      }
    } catch (err) {
      showToast('danger', err.response?.data?.error?.message || 'Failed to upload profile picture.');
    } finally {
      setUploadingPic(false);
    }
  };

  const handleRemovePicture = async () => {
    try {
      setUploadingPic(true);
      const qs = selectedAccountId ? `?accountId=${encodeURIComponent(selectedAccountId)}` : '';
      const res = await api.delete(`/whatsapp/business-profile/picture${qs}`);
      if (res.data?.success && res.data?.data) {
        applyProfileData(res.data.data);
        showToast('success', 'Profile picture removed.');
      }
    } catch (err) {
      showToast('danger', err.response?.data?.error?.message || 'Failed to remove profile picture.');
    } finally {
      setUploadingPic(false);
    }
  };

  return (
    <div className="wbp-wrapper mb-4">
      {alert.text && (
        <div className={`alert alert-${alert.type} alert-dismissible fade show mb-3`} role="alert">
          {alert.text}
          <button type="button" className="btn-close" onClick={() => setAlert({ type: '', text: '' })}></button>
        </div>
      )}

      {/* Top Header Bar */}
      <div className="wbp-header-card" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 className="wbp-title">WhatsApp Business Profile</h2>
          <p className="wbp-subtitle">{formatSyncTimestamp(metaInfo.lastSyncedAt)}</p>
        </div>
        <div className="d-flex flex-wrap align-items-center gap-2">
          {accounts.length > 0 && (
            <div className="d-flex align-items-center gap-2">
              <span className="small fw-semibold text-muted d-none d-md-inline">
                <i className="bi bi-whatsapp text-success me-1"></i>Account:
              </span>
              <select
                className="form-select form-select-sm"
                style={{ minWidth: 230, borderRadius: 10 }}
                value={selectedAccountId}
                onChange={e => setSelectedAccountId(e.target.value)}
                disabled={loading || syncing || saving}
              >
                {accounts.map(acc => (
                  <option key={acc.id} value={String(acc.id)}>
                    {acc.verified_name || acc.display_name || 'WhatsApp'} ({acc.phone_number}){acc.is_primary ? ' • Primary' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
          <button
            type="button"
            className="wbp-sync-btn"
            onClick={handleSync}
            disabled={syncing || loading}
          >
            <i className={`bi bi-arrow-clockwise ${syncing ? 'wbp-spin' : ''}`}></i>
            <span>{syncing ? 'Syncing...' : 'Sync with WhatsApp'}</span>
          </button>
        </div>
      </div>

      {/* Main Two-Column Grid */}
      <div className="wbp-grid">
        {/* Left Column */}
        <div className="wbp-left-col">
          {/* Profile Picture Card */}
          <div className="wbp-card">
            <h3 className="wbp-card-title">Profile Picture</h3>
            <p className="wbp-helper-text mb-3">
              Max size of 5MB allowed. Image size of 640×640 is recommended. Images with a height or width of less than 192px may cause issues.
            </p>
            <div className="wbp-avatar-row">
              <div className="wbp-avatar-circle">
                {metaInfo.profilePictureUrl ? (
                  <img src={metaInfo.profilePictureUrl} alt="WhatsApp Business Avatar" />
                ) : (
                  <i className="bi bi-whatsapp"></i>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="d-none"
                onChange={handlePictureSelected}
              />
              <button
                type="button"
                className="wbp-btn-green"
                disabled={uploadingPic || loading}
                onClick={() => fileInputRef.current?.click()}
              >
                {uploadingPic ? 'Uploading...' : 'Change'}
              </button>
              <button
                type="button"
                className="wbp-btn-outline"
                disabled={uploadingPic || loading || !metaInfo.profilePictureUrl}
                onClick={handleRemovePicture}
              >
                Remove
              </button>
            </div>
          </div>

          {/* Business Information Card */}
          <form className="wbp-card" onSubmit={handleSave}>
            <div className="wbp-info-header">
              <div>
                <h3 className="wbp-card-title mb-0">Business Information</h3>
                <div className="wbp-account-meta">
                  {metaInfo.displayName || businessName || 'Workspace'}
                  {metaInfo.phoneNumber ? ` · ${metaInfo.phoneNumber}` : ' · No WhatsApp number connected'}
                </div>
              </div>
              <span className={`wbp-status-pill ${metaInfo.connected ? 'is-connected' : 'is-disconnected'}`}>
                {metaInfo.connected ? 'Connected' : 'Not Connected'}
              </span>
            </div>

            {loading ? (
              <div className="py-4 text-center text-muted small">Loading WhatsApp Business Profile...</div>
            ) : (
              <div className="wbp-form-grid mt-3">
                {/* Description */}
                <div className="wbp-field">
                  <label className="wbp-field-label">Description</label>
                  <p className="wbp-field-hint">Description of the business. Maximum of 256 characters.</p>
                  <input
                    type="text"
                    className="wbp-input"
                    maxLength={256}
                    placeholder="Enter Description"
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                  />
                </div>

                {/* Address */}
                <div className="wbp-field">
                  <label className="wbp-field-label">Address</label>
                  <p className="wbp-field-hint">Address of the business. Maximum of 256 characters.</p>
                  <input
                    type="text"
                    className="wbp-input"
                    maxLength={256}
                    placeholder="Enter Address"
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                  />
                </div>

                {/* Email */}
                <div className="wbp-field">
                  <label className="wbp-field-label">Email</label>
                  <p className="wbp-field-hint">Email address (in valid email format) to contact the business. Maximum of 128 characters.</p>
                  <input
                    type="email"
                    className="wbp-input"
                    maxLength={128}
                    placeholder="Enter Email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>

                {/* Vertical */}
                <div className="wbp-field">
                  <label className="wbp-field-label">Vertical</label>
                  <p className="wbp-field-hint">Industry of the business.</p>
                  <select
                    className="wbp-input"
                    value={form.vertical}
                    onChange={(e) => setForm({ ...form, vertical: e.target.value })}
                  >
                    {VERTICAL_OPTIONS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                {/* About */}
                <div className="wbp-field">
                  <label className="wbp-field-label">About</label>
                  <p className="wbp-field-hint">Short status shown under your business name. Maximum of 139 characters.</p>
                  <input
                    type="text"
                    className="wbp-input"
                    maxLength={139}
                    placeholder="Enter About"
                    value={form.about}
                    onChange={(e) => setForm({ ...form, about: e.target.value })}
                  />
                </div>

                {/* Websites */}
                <div className="wbp-field">
                  <label className="wbp-field-label">Websites</label>
                  <p className="wbp-field-hint">URLs (including http:// or https://). Maximum of 2 websites with 256 characters each.</p>
                  <div className="wbp-website-group">
                    {form.websites.map((site, idx) => (
                      <div key={idx} className="d-flex gap-2">
                        <input
                          type="url"
                          className="wbp-input"
                          maxLength={256}
                          placeholder="https://example.com"
                          value={site}
                          onChange={(e) => handleWebsiteChange(idx, e.target.value)}
                        />
                        {idx === 0 && form.websites.length < 2 ? (
                          <button
                            type="button"
                            className="wbp-icon-btn"
                            onClick={handleAddWebsite}
                            title="Add another website"
                          >
                            +
                          </button>
                        ) : idx > 0 ? (
                          <button
                            type="button"
                            className="wbp-icon-btn"
                            onClick={() => handleRemoveWebsite(idx)}
                            title="Remove website"
                          >
                            −
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="wbp-actions-footer">
              <button
                type="button"
                className="wbp-btn-outline"
                onClick={handleCancel}
                disabled={saving || loading}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="wbp-btn-green"
                disabled={saving || loading}
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: About Info Panel */}
        <div className="wbp-right-col">
          <div className="wbp-card wbp-guide-card">
            <h3 className="wbp-guide-title">
              <i className="bi bi-info-circle text-success"></i>
              <span>About your WhatsApp profile</span>
            </h3>
            <p className="wbp-guide-text">
              This is the identity your customers see when they receive a message from you — the picture, the name and the business details WhatsApp shows on your profile card.
            </p>

            <div className="wbp-guide-item">
              <h4>The picture is yours</h4>
              <p>Upload your own business logo. Pragati AI never replaces a customer profile picture with its own branding.</p>
            </div>

            <div className="wbp-guide-item">
              <h4>Square works best</h4>
              <p>WhatsApp crops the picture into a circle. A square logo with some padding around it survives that crop cleanly.</p>
            </div>

            <div className="wbp-guide-item">
              <h4>Name and number are fixed</h4>
              <p>Your business name is approved by Meta and changed in Business Manager, not here. The same goes for the phone number.</p>
            </div>

            <div className="wbp-guide-item">
              <h4>Updates take a moment</h4>
              <p>The new picture is sent to Meta and can take a few seconds to appear. We read the profile back afterwards to confirm it took.</p>
            </div>

            <div className="wbp-guide-callout">
              Changing the picture affects what every one of your customers sees in WhatsApp — it is not limited to new conversations.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
