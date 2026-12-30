import React, { useState, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import AiwavoHeader from '../components/AiwavoHeader';
import WhatsAppBusinessProfile from '../components/WhatsAppBusinessProfile';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';

export default function Settings() {
  const { user, business, subscription, checkAuth } = useAuth();
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const webhookUrl = `${window.location.origin}/api/webhooks/whatsapp`;
  const verifyToken = 'campaignflow_meta_verify_token_xyz';

  // Active Settings Tab
  const [activeTab, setActiveTab] = useState('whatsapp-profile');

  // Security & Masking State
  const [isVerified, setIsVerified] = useState(false);
  const [showUrl, setShowUrl] = useState(false);
  const [showToken, setShowToken] = useState(false);

  // Password Modal State
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [showPasswordPlain, setShowPasswordPlain] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [pendingAction, setPendingAction] = useState(null); // 'COPY_URL' | 'COPY_TOKEN' | 'TOGGLE_URL' | 'TOGGLE_TOKEN'

  // Feedback Toasts
  const [copiedField, setCopiedField] = useState(null);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Workspace Profile (All Business Details + OTP-gated Name & Password edit)
  const [wpBusinessName, setWpBusinessName] = useState(business?.name || '');
  const [wpOwnerName, setWpOwnerName] = useState(user?.name || '');
  const [wpNewPassword, setWpNewPassword] = useState('');
  const [showWpPassword, setShowWpPassword] = useState(false);
  const [wpOtpStep, setWpOtpStep] = useState('idle'); // 'idle' | 'otp_sent' | 'verified'
  const [wpOtpCode, setWpOtpCode] = useState('');
  const [wpVerificationToken, setWpVerificationToken] = useState('');
  const [wpBusy, setWpBusy] = useState(false);
  const [wpError, setWpError] = useState('');
  const [wpSuccess, setWpSuccess] = useState('');

  useEffect(() => {
    setWpBusinessName(business?.name || '');
    setWpOwnerName(user?.name || '');
  }, [business?.name, user?.name]);

  const handleSendWorkspaceOtp = async () => {
    setWpError('');
    setWpSuccess('');
    setWpBusy(true);
    try {
      const res = await api.post('/auth/workspace-profile/send-otp');
      setWpOtpStep('otp_sent');
      setWpOtpCode('');
      setWpSuccess(res.data?.message || `Verification OTP sent to ${user?.email}`);
    } catch (err) {
      setWpError(err.response?.data?.error?.message || err.response?.data?.message || 'Failed to send Email OTP.');
    } finally {
      setWpBusy(false);
    }
  };

  const handleVerifyWorkspaceOtp = async (e) => {
    e.preventDefault();
    if (!wpOtpCode.trim()) {
      setWpError('Please enter the 6-digit OTP sent to your email.');
      return;
    }
    setWpError('');
    setWpSuccess('');
    setWpBusy(true);
    try {
      const res = await api.post('/auth/workspace-profile/verify-otp', { otp: wpOtpCode.trim() });
      const token = res.data?.data?.verificationToken;
      if (!token) throw new Error('Verification token missing');
      setWpVerificationToken(token);
      setWpOtpStep('verified');
      setWpSuccess('Email verified! You can now update Name and Password.');
    } catch (err) {
      setWpError(err.response?.data?.error?.message || err.response?.data?.message || 'Invalid or expired OTP.');
    } finally {
      setWpBusy(false);
    }
  };

  const handleSaveWorkspaceProfile = async (e) => {
    e.preventDefault();
    setWpError('');
    setWpSuccess('');
    if (!wpBusinessName.trim() || !wpOwnerName.trim()) {
      setWpError('Business Name and Account Name cannot be empty.');
      return;
    }
    setWpBusy(true);
    try {
      await api.patch('/auth/workspace-profile', {
        verificationToken: wpVerificationToken,
        businessName: wpBusinessName.trim(),
        name: wpOwnerName.trim(),
        newPassword: wpNewPassword.trim() || undefined
      });
      await checkAuth();
      setWpNewPassword('');
      setWpOtpCode('');
      setWpVerificationToken('');
      setWpOtpStep('idle');
      setWpSuccess('Workspace Name & Password updated successfully!');
    } catch (err) {
      setWpError(err.response?.data?.error?.message || err.response?.data?.message || 'Failed to update profile.');
    } finally {
      setWpBusy(false);
    }
  };

  const MASKED_STRING = '••••••••••••••••••••••••••••••••••••••••';

  // Trigger copy or reveal with password verification gate
  const requestProtectedAction = (actionType) => {
    if (isVerified) {
      executeAction(actionType);
      return;
    }

    setPendingAction(actionType);
    setPasswordInput('');
    setPasswordError('');
    setShowPasswordModal(true);
  };

  const executeAction = (actionType) => {
    if (actionType === 'COPY_URL') {
      navigator.clipboard.writeText(webhookUrl);
      setCopiedField('URL');
      setFeedback({ type: 'success', text: 'Callback URL copied to clipboard!' });
      setTimeout(() => setCopiedField(null), 2500);
      setTimeout(() => setFeedback({ type: '', text: '' }), 3500);
    } else if (actionType === 'COPY_TOKEN') {
      navigator.clipboard.writeText(verifyToken);
      setCopiedField('TOKEN');
      setFeedback({ type: 'success', text: 'Verify Token copied to clipboard!' });
      setTimeout(() => setCopiedField(null), 2500);
      setTimeout(() => setFeedback({ type: '', text: '' }), 3500);
    } else if (actionType === 'TOGGLE_URL') {
      setShowUrl((prev) => !prev);
    } else if (actionType === 'TOGGLE_TOKEN') {
      setShowToken((prev) => !prev);
    }
  };

  // Submit Password Verification
  const handleVerifyPassword = async (e) => {
    e.preventDefault();
    if (!passwordInput.trim()) {
      setPasswordError('Please enter your account password.');
      return;
    }

    try {
      setVerifying(true);
      setPasswordError('');

      const res = await api.post('/auth/verify-password', { password: passwordInput });
      if (res.data?.success) {
        setIsVerified(true);
        setShowPasswordModal(false);

        // Auto reveal both fields for user convenience
        setShowUrl(true);
        setShowToken(true);

        // Execute the intended action
        if (pendingAction) {
          executeAction(pendingAction);
        }
      }
    } catch (err) {
      setPasswordError(
        err.response?.data?.error?.message || 'Incorrect password. Please enter your valid account password.'
      );
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div>
      <AiwavoHeader
        title="Settings"
        subtitle="Platform configuration, tenant profile & Meta Webhook callback"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="settings-page-container">
        {feedback.text && (
          <div className={`alert alert-${feedback.type} alert-dismissible fade show mb-4`} role="alert">
            <i className="bi bi-check-circle-fill me-2"></i>
            {feedback.text}
            <button type="button" className="btn-close" onClick={() => setFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        {/* 1. Settings Tabs */}
        <div className="settings-tabs-bar">
          <button
            type="button"
            className={`settings-tab-btn ${activeTab === 'whatsapp-profile' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('whatsapp-profile')}
          >
            <i className="bi bi-whatsapp"></i>
            <span>WhatsApp Business Profile</span>
          </button>
          <button
            type="button"
            className={`settings-tab-btn ${activeTab === 'workspace-profile' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('workspace-profile')}
          >
            <i className="bi bi-building"></i>
            <span>Workspace Profile</span>
          </button>
        </div>

        {/* 3. Tab Content */}
        {activeTab === 'whatsapp-profile' ? (
          <WhatsAppBusinessProfile businessName={business?.name} />
        ) : (
          <div className="row g-4">
            {/* Workspace Profile */}
            <div className="col-12 col-lg-9">
              <div className="settings-card">
                <div className="settings-card-header">
                  <div>
                    <h5 className="settings-card-title mb-0">
                      <i className="bi bi-building text-success"></i>
                      <span>Workspace Profile</span>
                    </h5>
                    <small className="text-muted">
                      Complete business details. Only Name & Password can be edited after Email OTP verification.
                    </small>
                  </div>
                  <span className="badge bg-success-subtle text-success fw-bold px-2 py-1">Verified Tenant</span>
                </div>

                <div className="settings-card-body">
                  {wpError && (
                    <div className="alert alert-danger py-2 px-3 small mb-3">
                      <i className="bi bi-exclamation-triangle-fill me-2"></i>
                      {wpError}
                    </div>
                  )}
                  {wpSuccess && (
                    <div className="alert alert-success py-2 px-3 small mb-3">
                      <i className="bi bi-check-circle-fill me-2"></i>
                      {wpSuccess}
                    </div>
                  )}

                  {/* Email OTP Verification Gate */}
                  <div
                    className="p-3 rounded-3 mb-4 border"
                    style={{
                      background: wpOtpStep === 'verified' ? '#ECFDF5' : '#F8FAFC',
                      borderColor: wpOtpStep === 'verified' ? '#A7F3D0' : '#E2E8F0'
                    }}
                  >
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                      <div>
                        <div className="fw-semibold small text-dark">
                          <i
                            className={`bi ${
                              wpOtpStep === 'verified' ? 'bi-patch-check-fill text-success' : 'bi-shield-lock-fill text-success'
                            } me-1`}
                          ></i>
                          {wpOtpStep === 'verified'
                            ? 'Email OTP Verified — Name & Password Unlocked'
                            : 'Email OTP Verification Required to Edit Name or Password'}
                        </div>
                        <div className="text-muted" style={{ fontSize: 12 }}>
                          OTP will be sent to your registered email: <strong>{user?.email || 'N/A'}</strong>
                        </div>
                      </div>

                      {wpOtpStep === 'idle' && (
                        <button
                          type="button"
                          className="btn btn-sm btn-success fw-semibold px-3"
                          onClick={handleSendWorkspaceOtp}
                          disabled={wpBusy || !user?.email}
                        >
                          {wpBusy ? 'Sending OTP...' : 'Send Email OTP to Edit'}
                        </button>
                      )}
                      {wpOtpStep === 'verified' && (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary"
                          onClick={() => {
                            setWpOtpStep('idle');
                            setWpVerificationToken('');
                            setWpNewPassword('');
                            setWpBusinessName(business?.name || '');
                            setWpOwnerName(user?.name || '');
                          }}
                          disabled={wpBusy}
                        >
                          Cancel Edit
                        </button>
                      )}
                    </div>

                    {wpOtpStep === 'otp_sent' && (
                      <form onSubmit={handleVerifyWorkspaceOtp} className="d-flex flex-wrap align-items-center gap-2 mt-3">
                        <input
                          type="text"
                          className="form-control form-control-sm"
                          style={{ maxWidth: 200 }}
                          placeholder="Enter 6-digit OTP"
                          value={wpOtpCode}
                          onChange={(e) => setWpOtpCode(e.target.value)}
                          maxLength={10}
                          autoFocus
                          disabled={wpBusy}
                        />
                        <button type="submit" className="btn btn-sm btn-success fw-semibold" disabled={wpBusy}>
                          {wpBusy ? 'Verifying...' : 'Verify OTP'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary"
                          onClick={handleSendWorkspaceOtp}
                          disabled={wpBusy}
                        >
                          Resend OTP
                        </button>
                      </form>
                    )}
                  </div>

                  <form onSubmit={handleSaveWorkspaceProfile}>
                    <div className="row g-3">
                      <div className="col-md-6">
                        <label className="settings-label">
                          Workspace / Business Name{' '}
                          <span className="badge bg-light text-secondary border ms-1" style={{ fontSize: 10 }}>
                            {wpOtpStep === 'verified' ? 'Editable' : 'OTP Locked'}
                          </span>
                        </label>
                        <input
                          type="text"
                          className="settings-input"
                          value={wpBusinessName}
                          onChange={(e) => setWpBusinessName(e.target.value)}
                          readOnly={wpOtpStep !== 'verified'}
                        />
                      </div>

                      <div className="col-md-6">
                        <label className="settings-label">
                          Owner / Account Name{' '}
                          <span className="badge bg-light text-secondary border ms-1" style={{ fontSize: 10 }}>
                            {wpOtpStep === 'verified' ? 'Editable' : 'OTP Locked'}
                          </span>
                        </label>
                        <input
                          type="text"
                          className="settings-input"
                          value={wpOwnerName}
                          onChange={(e) => setWpOwnerName(e.target.value)}
                          readOnly={wpOtpStep !== 'verified'}
                        />
                      </div>

                      <div className="col-md-6">
                        <label className="settings-label">Registered Email (Read-only)</label>
                        <input type="text" className="settings-input" value={user?.email || 'N/A'} readOnly />
                      </div>

                      <div className="col-md-6">
                        <label className="settings-label">Contact Number (Read-only)</label>
                        <input type="text" className="settings-input" value={user?.phone || 'Not provided'} readOnly />
                      </div>

                      <div className="col-md-6">
                        <label className="settings-label">Tenant Slug Identifier (Read-only)</label>
                        <input
                          type="text"
                          className="settings-input font-monospace"
                          value={business?.slug || 'N/A'}
                          readOnly
                        />
                      </div>

                      <div className="col-md-6">
                        <label className="settings-label">Workspace Timezone (Read-only)</label>
                        <input
                          type="text"
                          className="settings-input"
                          value={business?.timezone || 'Asia/Kolkata'}
                          readOnly
                        />
                      </div>

                      <div className="col-md-6">
                        <label className="settings-label">Subscription Plan (Read-only)</label>
                        <input
                          type="text"
                          className="settings-input"
                          value={`${subscription?.plan_name || 'Free Trial'} (${subscription?.status || 'active'})`}
                          readOnly
                        />
                      </div>

                      <div className="col-md-6">
                        <label className="settings-label">Account Role & Status (Read-only)</label>
                        <div className="d-flex align-items-center gap-2 mt-1">
                          <span className="badge bg-light text-dark border px-3 py-2 text-uppercase">
                            {user?.role || 'owner'}
                          </span>
                          <span className="badge bg-success-subtle text-success border border-success-subtle px-3 py-2 fw-bold">
                            <i className="bi bi-patch-check-fill me-1"></i> {business?.status || 'Active'}
                          </span>
                        </div>
                      </div>

                      <div className="col-12">
                        <label className="settings-label">
                          New Login Password{' '}
                          <span className="badge bg-light text-secondary border ms-1" style={{ fontSize: 10 }}>
                            {wpOtpStep === 'verified' ? 'Editable (Optional)' : 'OTP Locked'}
                          </span>
                        </label>
                        <div className="input-group">
                          <input
                            type={showWpPassword ? 'text' : 'password'}
                            className="form-control"
                            placeholder={
                              wpOtpStep === 'verified'
                                ? 'Enter new password (leave blank to keep current password)'
                                : 'Verify Email OTP above to set a new password'
                            }
                            value={wpNewPassword}
                            onChange={(e) => setWpNewPassword(e.target.value)}
                            readOnly={wpOtpStep !== 'verified'}
                            disabled={wpOtpStep !== 'verified'}
                          />
                          {wpOtpStep === 'verified' && (
                            <button
                              type="button"
                              className="btn btn-outline-secondary"
                              onClick={() => setShowWpPassword((p) => !p)}
                            >
                              <i className={`bi ${showWpPassword ? 'bi-eye-slash' : 'bi-eye'}`}></i>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {wpOtpStep === 'verified' && (
                      <div className="d-flex justify-content-end mt-4 pt-3 border-top">
                        <button type="submit" className="btn btn-success fw-semibold px-4" disabled={wpBusy}>
                          {wpBusy ? 'Saving...' : 'Save Name & Password'}
                        </button>
                      </div>
                    )}
                  </form>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 3. Password Verification Security Modal */}
        {showPasswordModal && (
          <div className="settings-modal-overlay">
            <div className="settings-modal-dialog">
              <div className="settings-modal-header">
                <h5 className="settings-modal-title">
                  <i className="bi bi-shield-lock-fill text-success"></i>
                  <span>Security Verification Required</span>
                </h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setShowPasswordModal(false)}
                ></button>
              </div>

              <form onSubmit={handleVerifyPassword}>
                <div className="settings-modal-body">
                  <p className="text-muted small mb-3">
                    Meta Cloud API Webhook credentials provide direct webhook access to your workspace. Please verify
                    your account password to copy and decrypt these credentials.
                  </p>

                  {passwordError && (
                    <div className="alert alert-danger py-2 px-3 small mb-3">
                      <i className="bi bi-exclamation-triangle-fill me-1"></i>
                      {passwordError}
                    </div>
                  )}

                  <div className="mb-2">
                    <label className="form-label small fw-bold text-dark">Account Password</label>
                    <div className="input-group">
                      <input
                        type={showPasswordPlain ? 'text' : 'password'}
                        className="form-control"
                        placeholder="Enter your login password"
                        value={passwordInput}
                        autoFocus
                        onChange={(e) => setPasswordInput(e.target.value)}
                        required
                      />
                      <button
                        type="button"
                        className="btn btn-outline-secondary"
                        onClick={() => setShowPasswordPlain((p) => !p)}
                        title={showPasswordPlain ? 'Hide password' : 'Show password'}
                      >
                        <i className={`bi ${showPasswordPlain ? 'bi-eye-slash' : 'bi-eye'}`}></i>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="settings-modal-footer">
                  <button
                    type="button"
                    className="btn btn-light px-3 fw-semibold"
                    onClick={() => setShowPasswordModal(false)}
                    disabled={verifying}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-success px-4 fw-bold d-inline-flex align-items-center gap-2"
                    style={{ backgroundColor: '#00a859', borderColor: '#00a859' }}
                    disabled={verifying}
                  >
                    {verifying && <span className="spinner-border spinner-border-sm" role="status"></span>}
                    <span>{verifying ? 'Verifying...' : 'Verify & Copy'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
