import React, { useState, useEffect } from 'react';
import { useOutletContext, Link } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';

export default function MetaBalance() {
  const { onToggleSidebar } = useOutletContext() || {};
  const [metaBalance, setMetaBalance] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [error, setError] = useState('');

  const fetchMetaBalance = async (accId = '') => {
    try {
      setLoading(true);
      setError('');
      const q = accId ? `?accountId=${encodeURIComponent(accId)}` : '';
      const res = await api.get(`/billing/meta-balance${q}`);
      if (res.data?.success) {
        setMetaBalance(res.data.data);
        if (!accId && res.data.data?.selectedAccount?.id) {
          setSelectedAccountId(String(res.data.data.selectedAccount.id));
        }
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to fetch Meta balance.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMetaBalance();
  }, []);

  return (
    <div>
      <AiwavoHeader
        title="Meta Balance"
        subtitle="Check your connected WhatsApp Business Account Meta balance & add funds directly"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="mt-page-container">
        {/* Hero Banner */}
        <div className="mt-hero-banner">
          <div className="mt-hero-left">
            <div className="mt-hero-icon">
              <i className="bi bi-wallet2"></i>
            </div>
            <div>
              <h1 className="mt-hero-title">Meta WhatsApp Balance</h1>
              <p className="mt-hero-subtitle">
                View your Meta WABA available balance, billing mode, and add funds directly in Meta Billing Hub.
              </p>
            </div>
          </div>

          <div className="mt-hero-actions">
            {metaBalance?.accounts?.length > 1 && (
              <select
                className="form-select form-select-sm"
                style={{ width: 'auto' }}
                value={selectedAccountId}
                onChange={(e) => {
                  setSelectedAccountId(e.target.value);
                  fetchMetaBalance(e.target.value);
                }}
              >
                {metaBalance.accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.display_name} ({acc.phone_number})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => fetchMetaBalance(selectedAccountId)}
              disabled={loading}
              className="mt-btn-sync"
            >
              <i className={`bi bi-arrow-repeat ${loading ? 'spin-icon' : ''}`}></i>
              <span>Refresh</span>
            </button>

            <a
              href={metaBalance?.addBalanceUrl || 'https://business.facebook.com/billing_hub/accounts'}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-btn-create text-decoration-none"
            >
              <i className="bi bi-plus-circle-fill"></i>
              <span>Add Balance</span>
              <i className="bi bi-box-arrow-up-right" style={{ fontSize: 11 }}></i>
            </a>
          </div>
        </div>

        {error && (
          <div className="alert alert-danger rounded-3 mb-4">
            <i className="bi bi-exclamation-triangle-fill me-2"></i>
            {error}
          </div>
        )}

        {loading && !metaBalance ? (
          <div className="card border-0 shadow-sm rounded-4 p-5 text-center text-muted">
            <div className="spinner-border text-success mx-auto mb-2" role="status"></div>
            <div>Fetching Meta account balance...</div>
          </div>
        ) : !metaBalance?.connected ? (
          <div className="card border-0 shadow-sm rounded-4 p-5 text-center">
            <div
              className="mx-auto mb-3 d-flex align-items-center justify-content-center rounded-circle"
              style={{ width: 64, height: 64, background: '#ECFDF5', color: '#00A844', fontSize: 28 }}
            >
              <i className="bi bi-whatsapp"></i>
            </div>
            <h5 className="fw-bold text-dark mb-1">No Connected WhatsApp Account</h5>
            <p className="text-muted small mb-3">
              Connect your WhatsApp Business Account first to view Meta billing & add funds.
            </p>
            <div>
              <Link to="/whatsapp" className="btn btn-success px-4 fw-semibold">
                <i className="bi bi-plug me-1"></i> Connect WhatsApp Number
              </Link>
            </div>
          </div>
        ) : (
          <div className="row g-4">
            {/* Available Balance Card */}
            <div className="col-12 col-md-4">
              <div className="card border-0 shadow-sm rounded-4 h-100">
                <div className="card-body p-4">
                  <div className="d-flex align-items-center justify-content-between mb-2">
                    <span className="text-muted small fw-semibold">
                      {metaBalance.hasCreditLine ? 'Meta Available Balance' : '30-Day Meta Spend'}
                    </span>
                    <span className="badge bg-success-subtle text-success border border-success-subtle">
                      {metaBalance.billingMode}
                    </span>
                  </div>
                  <div className="fs-2 fw-bold text-success mt-2">
                    {metaBalance.hasCreditLine && metaBalance.availableBalance !== null
                      ? `${metaBalance.currency === 'INR' ? '₹' : `${metaBalance.currency} `}${Number(metaBalance.availableBalance).toLocaleString()}`
                      : metaBalance.metaError
                      ? 'Reconnect Token'
                      : metaBalance.recentSpend !== null && metaBalance.recentSpend !== undefined
                      ? `${metaBalance.currency === 'INR' ? '₹' : `${metaBalance.currency} `}${Number(metaBalance.recentSpend).toLocaleString()}`
                      : 'Managed in Meta Hub'}
                  </div>
                  <div className="text-muted small mt-2">
                    {metaBalance.hasCreditLine
                      ? `Credit Limit: ${metaBalance.currency === 'INR' ? '₹' : `${metaBalance.currency} `}${Number(metaBalance.maxBalance || 0).toLocaleString()}`
                      : metaBalance.metaError
                      ? metaBalance.metaError
                      : 'Meta API restricts Prepaid "Available funds" (e.g. ₹40.00) to BSP partners only. Click "Add Balance" to view exact wallet funds & top up in Meta Billing Hub.'}
                  </div>
                </div>
              </div>
            </div>

            {/* WABA Details Card */}
            <div className="col-12 col-md-4">
              <div className="card border-0 shadow-sm rounded-4 h-100">
                <div className="card-body p-4">
                  <div className="text-muted small fw-semibold mb-2">Connected WABA & Number</div>
                  <div className="fs-5 fw-bold text-dark">{metaBalance.wabaName}</div>
                  <div className="text-muted small mt-1 font-monospace">
                    {metaBalance.selectedAccount?.phone_number}
                  </div>
                  <div className="mt-3 pt-2 border-top d-flex align-items-center justify-content-between small">
                    <span className="text-muted">Billing Currency</span>
                    <strong className="text-dark">{metaBalance.currency || 'INR'}</strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Meta Business Portfolio & Add Balance Card */}
            <div className="col-12 col-md-4">
              <div className="card border-0 shadow-sm rounded-4 h-100">
                <div className="card-body p-4 d-flex flex-column justify-content-between">
                  <div>
                    <div className="d-flex align-items-center justify-content-between mb-2">
                      <span className="text-muted small fw-semibold">Meta Business Portfolio</span>
                      <span className="badge bg-success-subtle text-success border border-success-subtle fw-bold">
                        {metaBalance.accountReviewStatus || 'APPROVED'}
                      </span>
                    </div>
                    <div className="fw-bold text-dark font-monospace">
                      ID: {metaBalance.metaBusinessId || metaBalance.selectedAccount?.waba_id || 'N/A'}
                    </div>
                    <div className="text-muted small mt-1">
                      {metaBalance.metaBusinessName || 'Verified Meta Business Account'}
                    </div>
                  </div>
                  <div className="mt-3 pt-2 border-top">
                    <a
                      href={metaBalance.addBalanceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-success btn-sm w-100 fw-semibold d-flex align-items-center justify-content-center gap-2"
                    >
                      <i className="bi bi-plus-circle-fill"></i>
                      <span>Add Balance in Meta Account</span>
                      <i className="bi bi-box-arrow-up-right" style={{ fontSize: 11 }}></i>
                    </a>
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
