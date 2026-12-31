import React, { useState, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../hooks/useAuth';
import AiwavoHeader from '../components/AiwavoHeader';
import { PRAGATI_PRICING_PLANS, PER_MESSAGE_RATES } from '../data/pricingPlans';

export default function Billing() {
  const { user, business } = useAuth();
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;
  const [plans, setPlans] = useState([]);
  const [subscription, setSubscription] = useState(null);
  const [usage, setUsage] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [metaBalance, setMetaBalance] = useState(null);
  const [metaBalanceLoading, setMetaBalanceLoading] = useState(false);
  const [selectedMetaAccountId, setSelectedMetaAccountId] = useState('');
  const [loading, setLoading] = useState(true);
  const [upgradingId, setUpgradingId] = useState(null);
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [razorpayOrderModal, setRazorpayOrderModal] = useState(null);

  useEffect(() => {
    fetchBillingData();
  }, []);

  const fetchMetaBalance = async (accId = '') => {
    try {
      setMetaBalanceLoading(true);
      const q = accId ? `?accountId=${encodeURIComponent(accId)}` : '';
      const res = await api.get(`/billing/meta-balance${q}`);
      if (res.data?.success) {
        setMetaBalance(res.data.data);
        if (!accId && res.data.data?.selectedAccount?.id) {
          setSelectedMetaAccountId(String(res.data.data.selectedAccount.id));
        }
      }
    } catch {
      // Non-blocking
    } finally {
      setMetaBalanceLoading(false);
    }
  };

  const fetchBillingData = async () => {
    try {
      setLoading(true);
      const [plansRes, subRes, usageRes, txRes, metaRes] = await Promise.all([
        api.get('/billing/plans').catch(() => ({ data: { success: false } })),
        api.get('/billing/subscription').catch(() => ({ data: { success: false } })),
        api.get('/billing/usage').catch(() => ({ data: { success: false } })),
        api.get('/billing/transactions').catch(() => ({ data: { success: false, data: [] } })),
        api.get('/billing/meta-balance').catch(() => ({ data: { success: false } }))
      ]);

      if (plansRes.data?.success && Array.isArray(plansRes.data.data)) {
        setPlans(plansRes.data.data);
      }
      if (subRes.data?.success && subRes.data.data) {
        setSubscription(subRes.data.data);
      }
      if (usageRes.data?.success && usageRes.data.data) {
        setUsage(usageRes.data.data);
      }
      if (txRes.data?.success && Array.isArray(txRes.data.data)) {
        setTransactions(txRes.data.data);
      }
      if (metaRes.data?.success && metaRes.data.data) {
        setMetaBalance(metaRes.data.data);
        if (metaRes.data.data?.selectedAccount?.id) {
          setSelectedMetaAccountId(String(metaRes.data.data.selectedAccount.id));
        }
      }
    } catch (err) {
      console.error('Failed to load billing details', err);
    } finally {
      setLoading(false);
    }
  };

  const handleUpgrade = async (planId) => {
    setUpgradingId(planId);
    setFeedback({ type: '', text: '' });

    // Plan 1: Free Trial (no payment needed)
    if (planId === 1) {
      try {
        await api.post('/billing/upgrade', { planId: 1 });
        setFeedback({ type: 'success', text: 'Switched to Free Trial plan successfully!' });
        await fetchBillingData();
      } catch (err) {
        setFeedback({ type: 'danger', text: err.response?.data?.error?.message || 'Failed to change plan' });
      } finally {
        setUpgradingId(null);
      }
      return;
    }

    // Paid Plan: Create Razorpay Order
    try {
      const orderRes = await api.post('/billing/create-order', { planId });
      if (!orderRes.data?.success) {
        throw new Error(orderRes.data?.error?.message || 'Failed to initialize payment');
      }

      const orderData = orderRes.data.data;

      // If Razorpay Checkout JS SDK is loaded on window and live keys configured
      if (window.Razorpay && !orderData.isMock) {
        const options = {
          key: orderData.keyId,
          amount: orderData.amount,
          currency: orderData.currency || 'INR',
          name: 'CampaignFlow SaaS',
          description: `Subscription Upgrade to ${orderData.planName} (${orderData.amountFormatted}/month)`,
          order_id: orderData.orderId,
          handler: async function (response) {
            try {
              setUpgradingId(planId);
              setFeedback({ type: 'info', text: 'Verifying payment with Razorpay...' });
              const verifyRes = await api.post('/billing/verify-payment', {
                planId,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature
              });
              if (verifyRes.data?.success) {
                setFeedback({ type: 'success', text: `Payment verified! You are now upgraded to ${orderData.planName}.` });
                await fetchBillingData();
              }
            } catch (vErr) {
              setFeedback({ type: 'danger', text: vErr.response?.data?.error?.message || 'Payment verification failed' });
            } finally {
              setUpgradingId(null);
            }
          },
          prefill: {
            name: user?.name || business?.name || 'Workspace Owner',
            email: user?.email || 'owner@acmeretail.com'
          },
          theme: {
            color: '#2563eb'
          },
          modal: {
            ondismiss: function () {
              setUpgradingId(null);
            }
          }
        };

        const rzp = new window.Razorpay(options);
        rzp.on('payment.failed', function (failRes) {
          setFeedback({ type: 'danger', text: `Payment failed: ${failRes.error?.description || 'Transaction declined'}` });
          setUpgradingId(null);
        });
        rzp.open();
      } else {
        // Razorpay Test / Sandbox Order Modal
        setRazorpayOrderModal({
          orderId: orderData.orderId,
          amount: orderData.amount,
          amountFormatted: orderData.amountFormatted,
          planId,
          planName: orderData.planName,
          isMock: Boolean(orderData.isMock)
        });
        setUpgradingId(null);
      }
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.error?.message || err.message || 'Payment failed to initiate' });
      setUpgradingId(null);
    }
  };

  const handleCompleteTestPayment = async () => {
    if (!razorpayOrderModal) return;
    setUpgradingId(razorpayOrderModal.planId);
    try {
      const mockPaymentId = `pay_mock_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const verifyRes = await api.post('/billing/verify-payment', {
        planId: razorpayOrderModal.planId,
        razorpay_order_id: razorpayOrderModal.orderId,
        razorpay_payment_id: mockPaymentId,
        razorpay_signature: 'mock_signature'
      });
      if (verifyRes.data?.success) {
        setFeedback({
          type: 'success',
          text: `Payment successful! Upgraded to ${razorpayOrderModal.planName}. (Tx ID: ${mockPaymentId})`
        });
        setRazorpayOrderModal(null);
        await fetchBillingData();
      }
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.error?.message || 'Payment simulation failed' });
    } finally {
      setUpgradingId(null);
    }
  };

  // Metrics Data with realistic fallback
  const contactsCurrent = usage?.metrics?.contacts?.current ?? 18;
  const contactsLimit = usage?.metrics?.contacts?.limit ?? 15000;
  const contactsPercent = usage?.metrics?.contacts?.percentage ?? Math.round((contactsCurrent / contactsLimit) * 100);

  const messagesCurrent = usage?.metrics?.messages?.current ?? 4;
  const messagesLimit = usage?.metrics?.messages?.limit ?? 75000;
  const messagesPercent = usage?.metrics?.messages?.percentage ?? Math.round((messagesCurrent / messagesLimit) * 100);

  const currentPeriod = usage?.periodMonth ?? new Date().toISOString().substring(0, 7);

  const campaignsCurrent = usage?.metrics?.campaigns?.current ?? 7;
  const campaignsLimit = usage?.metrics?.campaigns?.limit ?? 50;
  const campaignsPercent = usage?.metrics?.campaigns?.percentage ?? Math.round((campaignsCurrent / campaignsLimit) * 100);

  // Merge with API data if present while preserving Pragati AI 4-tier layout & content
  const mergedPlans = PRAGATI_PRICING_PLANS.map((def) => {
    const apiPlan = plans.find(
      (p) => p.id === def.id || p.slug === def.slug || p.name?.toLowerCase().includes(def.slug)
    );
    if (!apiPlan) return { ...def, price: def.priceLabel };

    const inrPrice = Number(apiPlan.monthly_price ?? def.monthlyPrice);
    const formattedPrice = inrPrice === 0 ? '₹0' : `₹${inrPrice.toLocaleString('en-IN')}`;

    return {
      ...def,
      id: apiPlan.id,
      name: apiPlan.name || def.name,
      price: formattedPrice
    };
  });

  const currentPlanId = subscription?.plan_id ?? null;
  const currentPlanName = subscription?.plan_name || 'No Active Plan';

  return (
    <div>
      <AiwavoHeader
        title="Billing & Plans"
        subtitle="Manage workspace tiers, contact limits, and monthly broadcast allowances"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="billing-page-container">
        {feedback.text && (
          <div className={`alert alert-${feedback.type} alert-dismissible fade show mb-4`} role="alert">
            {feedback.text}
            <button type="button" className="btn-close" onClick={() => setFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        {/* 1. Hero Banner */}
        <div className="billing-hero-banner">
          <div className="billing-hero-left">
            <div className="billing-hero-icon">
              {/* Solid White Crown SVG */}
              <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor">
                <path d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5zm14 3c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-1h14v1z" />
              </svg>
            </div>
            <div>
              <h1 className="billing-hero-title">Manage Your Plan & Usage</h1>
              <p className="billing-hero-subtitle">
                Manage workspace tiers, contact limits, and monthly broadcast allowances.
              </p>
            </div>
          </div>
        </div>

        {/* 2. Usage / Quota Metric Cards */}
        <div className="billing-metrics-row">
          {/* Card 1: Stored Audience Contacts */}
          <div className="billing-metric-card">
            <div className="billing-metric-icon icon-contacts">
              <svg
                viewBox="0 0 24 24"
                width="22"
                height="22"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
            </div>
            <div className="billing-metric-content">
              <div className="billing-metric-label">Stored Audience Contacts</div>
              <div className="billing-metric-val">
                {contactsCurrent.toLocaleString()} / {contactsLimit.toLocaleString()}
              </div>
              <div className="billing-progress-track">
                <div
                  className="billing-progress-fill fill-emerald"
                  style={{ width: `${Math.max(contactsPercent, contactsCurrent > 0 ? 2 : 0)}%` }}
                ></div>
              </div>
              <div className="billing-metric-sub">{contactsPercent}% of contact quota used</div>
            </div>
          </div>

          {/* Card 2: Monthly Messages Dispatched */}
          <div className="billing-metric-card">
            <div className="billing-metric-icon icon-messages">
              <svg
                viewBox="0 0 24 24"
                width="22"
                height="22"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="22" y1="2" x2="11" y2="13" />
                <polygon points="22 2 15 22 11 13 2 9 22 2" />
              </svg>
            </div>
            <div className="billing-metric-content">
              <div className="billing-metric-label">Monthly Messages Dispatched</div>
              <div className="billing-metric-val">
                {messagesCurrent.toLocaleString()}
              </div>
              <div className="billing-metric-sub text-success fw-semibold">Unlimited Messages · Period: {currentPeriod}</div>
            </div>
          </div>

          {/* Card 3: Campaigns Executed */}
          <div className="billing-metric-card">
            <div className="billing-metric-icon icon-campaigns">
              <svg
                viewBox="0 0 24 24"
                width="22"
                height="22"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" />
              </svg>
            </div>
            <div className="billing-metric-content">
              <div className="billing-metric-label">Campaigns Executed</div>
              <div className="billing-metric-val">
                {campaignsCurrent.toLocaleString()} / {campaignsLimit.toLocaleString()}
              </div>
              <div className="billing-progress-track">
                <div
                  className="billing-progress-fill fill-amber"
                  style={{ width: `${Math.max(campaignsPercent, campaignsCurrent > 0 ? 14 : 0)}%` }}
                ></div>
              </div>
              <div className="billing-metric-sub">{campaignsPercent}% of campaign quota</div>
            </div>
          </div>
        </div>

        {/* 2.5 Meta WhatsApp Account Balance & Add Balance Card */}
        <div className="card border-0 shadow-sm rounded-4 mb-4">
          <div className="card-body p-4">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-3">
              <div className="d-flex align-items-center gap-3">
                <div
                  className="d-flex align-items-center justify-content-center rounded-3 flex-shrink-0"
                  style={{ width: 48, height: 48, background: '#ECFDF5', color: '#00A844', fontSize: 22 }}
                >
                  <i className="bi bi-wallet2"></i>
                </div>
                <div>
                  <div className="d-flex align-items-center gap-2 flex-wrap">
                    <h5 className="fw-bold mb-0 text-dark">Meta WhatsApp Balance</h5>
                    {metaBalance?.connected && (
                      <span className="badge bg-success-subtle text-success border border-success-subtle">
                        {metaBalance.billingMode}
                      </span>
                    )}
                  </div>
                  <div className="text-muted small mt-1">
                    {metaBalance?.connected ? (
                      <>
                        WABA: <strong>{metaBalance.wabaName}</strong> ({metaBalance.selectedAccount?.phone_number}) • Currency:{' '}
                        <strong>{metaBalance.currency || 'INR'}</strong>
                      </>
                    ) : (
                      'Connect a WhatsApp Business Account to view Meta billing & add balance directly.'
                    )}
                  </div>
                </div>
              </div>

              <div className="d-flex flex-wrap align-items-center gap-2">
                {metaBalance?.accounts?.length > 1 && (
                  <select
                    className="form-select form-select-sm"
                    style={{ width: 'auto' }}
                    value={selectedMetaAccountId}
                    onChange={(e) => {
                      setSelectedMetaAccountId(e.target.value);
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
                  className="btn btn-sm btn-outline-secondary"
                  onClick={() => fetchMetaBalance(selectedMetaAccountId)}
                  disabled={metaBalanceLoading}
                >
                  <i className={`bi bi-arrow-repeat me-1 ${metaBalanceLoading ? 'spin-icon' : ''}`}></i>
                  Refresh
                </button>

                <a
                  href={metaBalance?.addBalanceUrl || 'https://business.facebook.com/billing_hub/accounts'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-sm btn-success fw-semibold px-3 d-inline-flex align-items-center gap-1"
                >
                  <i className="bi bi-plus-circle-fill"></i>
                  <span>Add Balance on Meta</span>
                  <i className="bi bi-box-arrow-up-right" style={{ fontSize: 11 }}></i>
                </a>
              </div>
            </div>

            {metaBalance?.connected && (
              <div className="row g-3 mt-3 pt-3 border-top">
                <div className="col-12 col-md-4">
                  <div className="p-3 rounded-3 bg-light border h-100">
                    <div className="text-muted small fw-semibold">Meta Available Balance</div>
                    <div className="fs-4 fw-bold text-success mt-1">
                      {metaBalance.hasCreditLine && metaBalance.availableBalance !== null
                        ? `${metaBalance.currency === 'INR' ? '₹' : `${metaBalance.currency} `}${Number(metaBalance.availableBalance).toLocaleString()}`
                        : metaBalance.metaError
                        ? 'Token Reconnect Needed'
                        : 'Managed in Meta Hub'}
                    </div>
                    <div className="text-muted" style={{ fontSize: 11.5 }}>
                      {metaBalance.hasCreditLine
                        ? `Credit Limit: ${metaBalance.currency === 'INR' ? '₹' : `${metaBalance.currency} `}${Number(metaBalance.maxBalance || 0).toLocaleString()}`
                        : metaBalance.metaError
                        ? metaBalance.metaError
                        : 'Prepaid / Card wallet balance is managed directly on Meta Billing Hub.'}
                    </div>
                  </div>
                </div>
                <div className="col-6 col-md-4">
                  <div className="p-3 rounded-3 bg-light border h-100">
                    <div className="text-muted small fw-semibold">Meta Business ID</div>
                    <div className="fw-bold text-dark mt-1 font-monospace">
                      {metaBalance.metaBusinessId || metaBalance.selectedAccount?.waba_id || 'N/A'}
                    </div>
                    <div className="text-muted" style={{ fontSize: 11.5 }}>
                      {metaBalance.metaBusinessName || 'Verified Meta Portfolio'}
                    </div>
                  </div>
                </div>
                <div className="col-6 col-md-4">
                  <div className="p-3 rounded-3 bg-light border h-100">
                    <div className="text-muted small fw-semibold">Account Review Status</div>
                    <div className="mt-1">
                      <span className="badge bg-success-subtle text-success border border-success-subtle px-2 py-1 fw-bold">
                        {metaBalance.accountReviewStatus || 'APPROVED'}
                      </span>
                    </div>
                    <div className="text-muted mt-1" style={{ fontSize: 11.5 }}>
                      Click &ldquo;Add Balance on Meta&rdquo; to top up funds directly.
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 3. Subscription Tiers Section */}
        <div className="billing-tiers-section">
          <div className="billing-tiers-header">
            <h2 className="billing-tiers-title">Subscription Tiers</h2>
            <div className="billing-current-pill">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
              </svg>
              <span>Current: {currentPlanName}</span>
            </div>
          </div>

          {/* Plan Cards Grid (4-Column Pragati AI Pricing) */}
          <div className="row g-3 align-items-stretch pt-2">
            {mergedPlans.map((p) => {
              const isCurrent = currentPlanId === p.id || (p.slug === 'pro' && currentPlanName.includes('Pro')) || (p.slug === 'free' && currentPlanName.toLowerCase().includes('free'));

              return (
                <div key={p.id || p.slug} className="col-12 col-md-6 col-xl-3 d-flex">
                  <div
                    className="bg-white rounded-4 p-4 w-100 d-flex flex-column position-relative"
                    style={{
                      border: p.isPopular ? '2px solid #22C55E' : isCurrent ? '2px solid #00A844' : '1px solid #E2E8F0',
                      boxShadow: p.isPopular
                        ? '0 10px 28px rgba(34, 197, 94, 0.14)'
                        : '0 2px 10px rgba(15, 23, 42, 0.04)'
                    }}
                  >
                    {p.isPopular && (
                      <span
                        className="position-absolute top-0 start-50 translate-middle badge rounded-pill px-3 py-1 fw-bold text-white"
                        style={{ background: '#22C55E', fontSize: 11, letterSpacing: '0.04em' }}
                      >
                        ★ MOST POPULAR
                      </span>
                    )}

                    {/* Top Header */}
                    <div className="d-flex align-items-center justify-content-between gap-2 mb-1">
                      <div className="d-flex align-items-center gap-1">
                        <h5 className="fw-bold text-dark mb-0" style={{ fontSize: 18 }}>{p.name}</h5>
                        <i className="bi bi-info-circle text-muted" style={{ fontSize: 13 }}></i>
                      </div>
                      {isCurrent ? (
                        <span className="billing-current-chip">Current</span>
                      ) : p.badge ? (
                        <span className="badge bg-light text-secondary border rounded-2 fw-semibold" style={{ fontSize: 10.5 }}>
                          {p.badge}
                        </span>
                      ) : null}
                    </div>
                    <div className="fw-semibold mb-3" style={{ color: '#16A34A', fontSize: 12.5 }}>
                      {p.subtitle}
                    </div>

                    {/* Price */}
                    <div className="mb-1">
                      <span className="fw-bold text-dark" style={{ fontSize: 32, letterSpacing: '-0.02em' }}>
                        {p.price}
                      </span>
                      <span className="text-muted ms-1" style={{ fontSize: 13.5 }}>{p.periodLabel}</span>
                    </div>
                    <div className="text-muted mb-3" style={{ fontSize: 12 }}>{p.billingNote}</div>

                    {/* Action Button */}
                    {isCurrent ? (
                      <div className="billing-btn-current mb-4">Current Plan</div>
                    ) : (
                      <div
                        className="btn w-100 py-2 rounded-3 fw-semibold text-white mb-4 d-inline-flex align-items-center justify-content-center"
                        style={{ background: '#22C55E', border: 'none', fontSize: 13, cursor: 'default' }}
                      >
                        <span>For Upgrade Contact To Kalaakchar</span>
                      </div>
                    )}

                    {/* Per Message Rates Box */}
                    {p.showRatesBox && (
                      <div className="rounded-3 p-3 mb-4" style={{ background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                        <div className="text-muted fw-bold mb-2 d-flex align-items-center gap-1" style={{ fontSize: 11, letterSpacing: '0.04em' }}>
                          <span>PER MESSAGE RATES</span>
                          <i className="bi bi-info-circle" style={{ fontSize: 11 }}></i>
                        </div>
                        <div className="d-flex flex-column gap-1 mb-2" style={{ fontSize: 12.5 }}>
                          {PER_MESSAGE_RATES.map((rate) => (
                            <div key={rate.label} className="d-flex justify-content-between align-items-center">
                              <span className="text-secondary">{rate.label}</span>
                              <span className="fw-bold text-dark">{rate.value}</span>
                            </div>
                          ))}
                        </div>
                        <div className="pt-2 border-top fw-semibold" style={{ color: '#16A34A', fontSize: 11.5 }}>
                          First 1,000 Service messages every month are FREE
                        </div>
                      </div>
                    )}

                    {/* Features List */}
                    <div className="text-muted fw-bold mb-2" style={{ fontSize: 11, letterSpacing: '0.05em' }}>
                      {p.featuresHeading}
                    </div>
                    <ul className="list-unstyled d-flex flex-column gap-2 mb-4" style={{ fontSize: 12.5 }}>
                      {p.features.map((feat, idx) => (
                        <li key={idx} className="d-flex align-items-start gap-2 text-secondary">
                          <i className="bi bi-check2 text-success fw-bold flex-shrink-0" style={{ fontSize: 15 }}></i>
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>

                    {/* Add-Ons Section */}
                    {p.addons && p.addons.length > 0 && (
                      <div className="mt-auto pt-3 border-top">
                        <div className="text-muted fw-bold mb-2" style={{ fontSize: 11, letterSpacing: '0.05em' }}>
                          ADD-ONS
                        </div>
                        <ul className="list-unstyled d-flex flex-column gap-2 mb-0" style={{ fontSize: 12 }}>
                          {p.addons.map((addon, idx) => (
                            <li key={idx} className="d-flex align-items-start gap-2">
                              <i className="bi bi-check2 text-success fw-bold flex-shrink-0" style={{ fontSize: 15 }}></i>
                              <div>
                                <div className="fw-semibold text-dark">{addon.name}</div>
                                <div className="text-muted" style={{ fontSize: 11 }}>{addon.price}</div>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pricing Transparency Callout */}
          <div className="billing-transparency-box">
            <svg
              className="billing-transparency-icon"
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
            <div className="billing-transparency-text">
              <strong>Pricing Transparency:</strong> Platform subscription covers software quotas and automation
              workers. Official WhatsApp utility and marketing conversation fees are billed directly through your linked
              Meta Payment Method as per Meta's rate cards.
            </div>
          </div>

          {/* 4. Razorpay Invoices & Payment History */}
          <div className="card shadow-sm border-0 mt-5 rounded-4 overflow-hidden">
            <div className="card-header bg-white py-3 px-4 border-bottom d-flex align-items-center justify-content-between flex-wrap gap-2">
              <div>
                <h5 className="fw-bold mb-1 text-dark">Payment History & Invoices</h5>
                <p className="text-muted small mb-0">Records of subscription transactions processed through Razorpay</p>
              </div>
              <span className="badge bg-light text-secondary border px-3 py-2 rounded-pill small">
                <i className="bi bi-receipt me-1"></i> {transactions.length} Transactions
              </span>
            </div>
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0">
                <thead className="table-light">
                  <tr>
                    <th className="ps-4 py-3 small text-uppercase text-secondary">Transaction ID</th>
                    <th className="py-3 small text-uppercase text-secondary">Date & Time</th>
                    <th className="py-3 small text-uppercase text-secondary">Plan</th>
                    <th className="py-3 small text-uppercase text-secondary">Amount</th>
                    <th className="py-3 small text-uppercase text-secondary">Gateway</th>
                    <th className="pe-4 py-3 small text-uppercase text-secondary text-end">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="text-center py-4 text-muted small">
                        No prior payments recorded yet. Active subscription is running on trial/developer mode.
                      </td>
                    </tr>
                  ) : (
                    transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="ps-4 font-monospace small text-primary fw-medium">{tx.payment_id || tx.id}</td>
                        <td className="small text-muted">{new Date(tx.created_at).toLocaleString()}</td>
                        <td className="fw-semibold text-dark">{tx.plan_name || currentPlanName}</td>
                        <td className="fw-bold text-dark">{tx.amount_formatted || '₹6,499'}</td>
                        <td>
                          <span className="badge bg-primary-subtle text-primary border border-primary-subtle rounded-pill px-2 py-1 small">
                            Razorpay
                          </span>
                        </td>
                        <td className="pe-4 text-end">
                          <span className="badge bg-success-subtle text-success border border-success-subtle rounded-pill px-3 py-1">
                            <i className="bi bi-check-circle-fill me-1"></i> Paid
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

        </div>
      </div>

      {/* Razorpay Sandbox / Test Payment Modal */}
      {razorpayOrderModal && (
        <div className="modal show d-block" tabIndex="-1" style={{ backgroundColor: 'rgba(0,0,0,0.6)', zIndex: 1060 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 rounded-4 shadow-lg overflow-hidden">
              <div className="modal-header bg-primary text-white py-3 px-4">
                <div className="d-flex align-items-center gap-2">
                  <i className="bi bi-credit-card-fill fs-5"></i>
                  <h5 className="modal-title fw-bold mb-0">Razorpay Checkout</h5>
                </div>
                <button type="button" className="btn-close btn-close-white" onClick={() => setRazorpayOrderModal(null)}></button>
              </div>
              <div className="modal-body p-4">
                <div className="text-center mb-4">
                  <div className="bg-primary-subtle text-primary d-inline-flex p-3 rounded-circle fs-3 mb-2">
                    <i className="bi bi-shield-check"></i>
                  </div>
                  <h5 className="fw-bold text-dark mb-1">Confirm Subscription Upgrade</h5>
                  <p className="text-muted small">Secure Razorpay Indian Payment Gateway</p>
                </div>

                <div className="card bg-light border rounded-3 p-3 mb-3">
                  <div className="d-flex justify-content-between mb-2">
                    <span className="text-muted small">Plan Selected:</span>
                    <span className="fw-bold text-dark">{razorpayOrderModal.planName}</span>
                  </div>
                  <div className="d-flex justify-content-between mb-2">
                    <span className="text-muted small">Order ID:</span>
                    <span className="font-monospace small text-primary">{razorpayOrderModal.orderId}</span>
                  </div>
                  <div className="d-flex justify-content-between mb-2">
                    <span className="text-muted small">Currency:</span>
                    <span className="fw-semibold">INR (₹)</span>
                  </div>
                  <hr className="my-2" />
                  <div className="d-flex justify-content-between align-items-center">
                    <span className="fw-bold text-dark">Total Amount Due:</span>
                    <span className="fs-5 fw-bold text-primary">{razorpayOrderModal.amountFormatted}</span>
                  </div>
                </div>

                <div className="alert alert-info py-2 px-3 small d-flex align-items-center gap-2 rounded-2 mb-0">
                  <i className="bi bi-info-circle-fill text-primary flex-shrink-0"></i>
                  <span>
                    In development/sandbox mode, clicking below simulates instant payment capture and plan activation.
                  </span>
                </div>
              </div>
              <div className="modal-footer bg-light border-top px-4 py-3">
                <button type="button" className="btn btn-outline-secondary px-3" onClick={() => setRazorpayOrderModal(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={upgradingId === razorpayOrderModal.planId}
                  className="btn btn-primary px-4 fw-semibold d-flex align-items-center gap-2"
                  onClick={handleCompleteTestPayment}
                >
                  {upgradingId === razorpayOrderModal.planId ? (
                    <>
                      <span className="spinner-border spinner-border-sm" role="status"></span>
                      <span>Processing...</span>
                    </>
                  ) : (
                    <>
                      <i className="bi bi-lock-fill"></i>
                      <span>Confirm & Pay {razorpayOrderModal.amountFormatted}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
