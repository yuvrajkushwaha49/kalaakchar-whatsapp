import React, { useState, useEffect } from 'react';
import { useOutletContext, Link } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';

const QUICK_PRESETS = [
  {
    label: 'Festive Sale',
    data: {
      businessDescription: 'Acme Retail - Premium Fashion & Ethnic Wear',
      productOrService: 'Diwali Festive Kurta & Saree Collection',
      offerDetails: 'Flat 30% OFF + Free Gift on orders above ₹1999',
      targetAudience: 'Returning Festive Shoppers',
      language: 'Hinglish',
      tone: 'Festive & Joyful'
    }
  },
  {
    label: 'Product Launch',
    data: {
      businessDescription: 'GlowCare Skincare - Natural Ayurvedic Beauty',
      productOrService: 'Vitamin C + Saffron Radiance Serum',
      offerDetails: 'Early Bird 20% OFF + Free Express Delivery',
      targetAudience: 'Skincare Enthusiasts (22-40 yrs)',
      language: 'English',
      tone: 'Exclusive VIP'
    }
  },
  {
    label: 'Demo / Callback',
    data: {
      businessDescription: 'Kalaakchar Tech - WhatsApp Business Automation',
      productOrService: 'AI Agent + WhatsApp Broadcast Suite',
      offerDetails: 'Free 1-on-1 Live Demo + Setup Assistance',
      targetAudience: 'D2C Brands & Local Businesses',
      language: 'Hinglish',
      tone: 'Professional & Direct'
    }
  },
  {
    label: 'Win-Back Offer',
    data: {
      businessDescription: 'UrbanBite Kitchen - Healthy Meal Subscriptions',
      productOrService: 'Weekly High-Protein Tiffin Plan',
      offerDetails: '₹300 Instant Cashback on renewal this week',
      targetAudience: 'Inactive Customers (Last 60 Days)',
      language: 'Hindi',
      tone: 'Engaging & Urgent'
    }
  }
];

export default function AiAssistant() {
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const [formData, setFormData] = useState(QUICK_PRESETS[0].data);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [activeCopyIdx, setActiveCopyIdx] = useState(0);
  const [copiedIdx, setCopiedIdx] = useState(null);
  const [planFeatures, setPlanFeatures] = useState(null);
  const [planLockedMsg, setPlanLockedMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [aiCredits, setAiCredits] = useState(null);

  const freeMonthlyRemaining = aiCredits?.copywriter_free_monthly?.remaining ?? null;
  const copywriterCost = Number(
    aiCredits?.pricing?.find((p) => p.feature_key === 'ai_copywriter')?.credits_per_use ?? 3
  );

  const loadCredits = () => {
    api.get('/ai/credits')
      .then(res => {
        if (res.data?.success && res.data?.data) {
          setAiCredits(res.data.data);
        }
      })
      .catch(() => { });
  };

  useEffect(() => {
    api.get('/billing/features').then(res => {
      if (res.data?.success) {
        setPlanFeatures(res.data.data);
        if (res.data.data.features && !res.data.data.features.ai_copy_generator) {
          setPlanLockedMsg(`AI Campaign Copywriter is not included in your current "${res.data.data.planName}" plan. Upgrade to Starter or Pro to unlock AI copy generation.`);
        }
      }
    }).catch(() => { });
    loadCredits();
  }, []);

  const isLocked = planFeatures?.features && !planFeatures.features.ai_copy_generator;

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (isLocked) {
      setPlanLockedMsg('AI Campaign Assistant is locked on your current plan. Please upgrade to unlock.');
      return;
    }
    setLoading(true);
    setPlanLockedMsg('');
    setErrorMsg('');
    setInfoMsg('');
    try {
      const res = await api.post('/ai/generate-copy', formData);
      if (res.data?.success) {
        setResult(res.data.data);
        setActiveCopyIdx(0);
        if (res.data?.creditInfo?.freeMonthlyUsed) {
          setInfoMsg(`1/mo Free AI Copywriter used! Subsequent generations this month will deduct ${copywriterCost} AI Credits.`);
        } else if (res.data?.creditInfo?.deducted > 0) {
          setInfoMsg(`${res.data.creditInfo.deducted} AI Credits deducted. Remaining: ${res.data.creditInfo.remaining_credits}.`);
        }
        loadCredits();
      }
    } catch (err) {
      const code = err.response?.data?.error?.code || err.response?.data?.code;
      const msg = err.response?.data?.error?.message || err.response?.data?.message || 'Failed to generate copy';
      if (code === 'PLAN_FEATURE_LOCKED') {
        setPlanLockedMsg(msg);
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = (copy, idx) => {
    const parts = [copy.header, copy.body, copy.footer].filter(Boolean);
    navigator.clipboard.writeText(parts.join('\n\n'));
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 2000);
  };

  const copies = result?.suggestedCopies || [];
  const selectedCopy = copies[activeCopyIdx] || copies[0] || null;

  return (
    <div className="pb-5">
      <AiwavoHeader
        title="AI Copywriter"
        subtitle="Generate high-converting WhatsApp promotional messages in Hindi, Hinglish, and English"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="px-4 pt-3">
        {/* Status & Credits Strip */}
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
          <div className="d-flex flex-wrap align-items-center gap-2">
            {planFeatures && !isLocked && (
              <span className="badge bg-success-subtle text-success border border-success-subtle px-3 py-2 rounded-pill fw-semibold">
                <i className="bi bi-patch-check-fill me-1"></i>
                Plan: {planFeatures.planName} · Unlocked
              </span>
            )}
            {aiCredits && (
              <span className="badge bg-white text-dark border shadow-sm px-3 py-2 rounded-pill fw-semibold">
                <i className="bi bi-stars text-warning me-1"></i>
                AI Credits: <span className="text-success">{Number(aiCredits.remaining_credits || 0).toLocaleString()}</span> / {Number(aiCredits.total_credits || 0).toLocaleString()} left
              </span>
            )}
            {freeMonthlyRemaining !== null && (
              <span className={`badge border px-3 py-2 rounded-pill fw-semibold ${
                freeMonthlyRemaining > 0
                  ? 'bg-primary-subtle text-primary border-primary-subtle'
                  : 'bg-light text-secondary'
              }`}>
                <i className={`bi ${freeMonthlyRemaining > 0 ? 'bi-gift-fill' : 'bi-lightning-charge-fill text-warning'} me-1`}></i>
                {freeMonthlyRemaining > 0
                  ? '1/mo Free Available'
                  : `Free 1/mo Used · ${copywriterCost} Credits/use`}
              </span>
            )}
          </div>

          <div className="d-flex align-items-center gap-2">
            <Link to="/templates" className="btn btn-sm btn-outline-secondary rounded-pill px-3">
              <i className="bi bi-file-earmark-text me-1"></i> Templates
            </Link>
            <Link to="/campaigns/new" className="btn btn-sm btn-outline-success rounded-pill px-3">
              <i className="bi bi-send me-1"></i> New Campaign
            </Link>
          </div>
        </div>

        {/* Locked Plan Banner */}
        {planLockedMsg && (
          <div className="alert alert-warning border-warning-subtle shadow-sm d-flex align-items-center justify-content-between flex-wrap gap-3 mb-4 rounded-4 p-3">
            <div className="d-flex align-items-center gap-3">
              <div className="bg-warning-subtle text-warning p-2 rounded-circle fs-4 d-flex align-items-center justify-content-center" style={{ width: 44, height: 44 }}>
                <i className="bi bi-lock-fill"></i>
              </div>
              <div>
                <h6 className="fw-bold mb-1 text-dark">Feature Locked on Current Plan</h6>
                <p className="mb-0 text-secondary small">{planLockedMsg}</p>
              </div>
            </div>
            <Link to="/billing" className="btn btn-warning text-dark fw-semibold px-4 py-2 rounded-pill shadow-sm">
              <i className="bi bi-arrow-up-circle-fill me-1"></i> Upgrade to Unlock
            </Link>
          </div>
        )}

        {/* Inline Info / Credit Usage Alert */}
        {infoMsg && (
          <div className="alert alert-success border-success-subtle shadow-sm d-flex align-items-center justify-content-between gap-2 mb-4 rounded-4 py-2 px-3">
            <div className="d-flex align-items-center gap-2 small">
              <i className="bi bi-check-circle-fill fs-5"></i>
              <span>{infoMsg}</span>
            </div>
            <button type="button" className="btn-close btn-sm" onClick={() => setInfoMsg('')} aria-label="Close"></button>
          </div>
        )}

        {/* Inline Error Alert */}
        {errorMsg && (
          <div className="alert alert-danger border-danger-subtle shadow-sm d-flex align-items-center justify-content-between gap-2 mb-4 rounded-4 py-2 px-3">
            <div className="d-flex align-items-center gap-2 small">
              <i className="bi bi-exclamation-triangle-fill fs-5"></i>
              <span>{errorMsg}</span>
            </div>
            <button type="button" className="btn-close btn-sm" onClick={() => setErrorMsg('')} aria-label="Close"></button>
          </div>
        )}

        <div className="row g-4 align-items-start">
          {/* Left Panel: Campaign Brief Form */}
          <div className="col-12 col-lg-5">
            <div className="card border-0 shadow-sm rounded-4 overflow-hidden">
              <div className="card-header bg-white border-bottom px-4 py-3 d-flex align-items-center justify-content-between">
                <div>
                  <h6 className="mb-0 fw-bold text-dark">
                    <i className="bi bi-magic text-success me-2"></i>Campaign Brief
                  </h6>
                  <small className="text-muted">Describe your offer to craft WhatsApp-ready copy</small>
                </div>
              </div>

              <div className="card-body p-4">
                {/* Quick Presets */}
                <div className="mb-3">
                  <div className="small fw-semibold text-muted mb-2">Quick Fill Presets</div>
                  <div className="d-flex flex-wrap gap-2">
                    {QUICK_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setFormData(preset.data)}
                        className="btn btn-sm btn-light border rounded-pill px-3 py-1"
                        style={{ fontSize: '12px' }}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <form onSubmit={handleGenerate}>
                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">Business / Brand Name &amp; Type</label>
                    <input
                      type="text"
                      className="form-control rounded-3"
                      placeholder="e.g. Acme Retail - Ethnic Wear"
                      value={formData.businessDescription}
                      onChange={(e) => setFormData({ ...formData, businessDescription: e.target.value })}
                      required
                    />
                  </div>

                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">Product or Service</label>
                    <input
                      type="text"
                      className="form-control rounded-3"
                      placeholder="e.g. Festive Kurta Collection"
                      value={formData.productOrService}
                      onChange={(e) => setFormData({ ...formData, productOrService: e.target.value })}
                      required
                    />
                  </div>

                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">Offer Details / Discount</label>
                    <textarea
                      rows="2"
                      className="form-control rounded-3"
                      placeholder="e.g. Flat 30% OFF + Free Delivery"
                      value={formData.offerDetails}
                      onChange={(e) => setFormData({ ...formData, offerDetails: e.target.value })}
                      required
                    />
                  </div>

                  <div className="row g-2 mb-3">
                    <div className="col-6">
                      <label className="form-label small fw-semibold text-dark">Language</label>
                      <select
                        className="form-select rounded-3"
                        value={formData.language}
                        onChange={(e) => setFormData({ ...formData, language: e.target.value })}
                      >
                        <option value="Hinglish">Hinglish (Recommended)</option>
                        <option value="Hindi">Hindi (हिंदी)</option>
                        <option value="English">English</option>
                      </select>
                    </div>

                    <div className="col-6">
                      <label className="form-label small fw-semibold text-dark">Tone</label>
                      <select
                        className="form-select rounded-3"
                        value={formData.tone}
                        onChange={(e) => setFormData({ ...formData, tone: e.target.value })}
                      >
                        <option value="Engaging & Urgent">Engaging &amp; Urgent</option>
                        <option value="Festive & Joyful">Festive &amp; Joyful</option>
                        <option value="Exclusive VIP">Exclusive VIP</option>
                        <option value="Professional & Direct">Professional &amp; Direct</option>
                        <option value="Friendly & Helpful">Friendly &amp; Helpful</option>
                      </select>
                    </div>
                  </div>

                  <div className="mb-4">
                    <label className="form-label small fw-semibold text-dark">Target Audience</label>
                    <input
                      type="text"
                      className="form-control rounded-3"
                      placeholder="e.g. Returning Shoppers, VIP Leads"
                      value={formData.targetAudience}
                      onChange={(e) => setFormData({ ...formData, targetAudience: e.target.value })}
                    />
                  </div>

                  {isLocked ? (
                    <Link
                      to="/billing"
                      className="btn btn-warning w-100 py-2 rounded-3 d-flex align-items-center justify-content-center gap-2 fw-semibold text-dark shadow-sm"
                    >
                      <i className="bi bi-lock-fill"></i>
                      <span>Upgrade Plan to Unlock AI</span>
                    </Link>
                  ) : (
                    <button
                      type="submit"
                      disabled={loading}
                      className="btn btn-cf-primary w-100 py-2 rounded-3 d-flex align-items-center justify-content-center gap-2 fw-semibold shadow-sm"
                    >
                      {loading ? (
                        <>
                          <span className="spinner-border spinner-border-sm" role="status"></span>
                          <span>Crafting WhatsApp Copy...</span>
                        </>
                      ) : (
                        <>
                          <i className="bi bi-stars"></i>
                          <span>
                            {freeMonthlyRemaining > 0
                              ? 'Generate Marketing Copy (Free 1/mo)'
                              : freeMonthlyRemaining === 0
                                ? `Generate Marketing Copy (${copywriterCost} Credits)`
                                : 'Generate Marketing Copy'}
                          </span>
                        </>
                      )}
                    </button>
                  )}
                </form>
              </div>
            </div>
          </div>

          {/* Right Panel: Live WhatsApp Preview & Variations */}
          <div className="col-12 col-lg-7">
            {result && selectedCopy ? (
              <div className="d-flex flex-column gap-3">
                {/* Variation Tabs + Active Preview Card */}
                <div className="card border-0 shadow-sm rounded-4 overflow-hidden">
                  <div className="card-header bg-white border-bottom px-4 py-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
                    <div className="d-flex flex-wrap gap-2">
                      {copies.map((copy, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setActiveCopyIdx(idx)}
                          className={`btn btn-sm rounded-pill px-3 fw-semibold ${activeCopyIdx === idx
                              ? 'btn-success text-white'
                              : 'btn-light border text-secondary'
                            }`}
                        >
                          {copy.title || `Option ${idx + 1}`}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => copyToClipboard(selectedCopy, activeCopyIdx)}
                      className={`btn btn-sm rounded-pill px-3 fw-semibold ${copiedIdx === activeCopyIdx ? 'btn-success' : 'btn-outline-success'
                        }`}
                    >
                      <i className={`bi ${copiedIdx === activeCopyIdx ? 'bi-check2-all' : 'bi-clipboard'} me-1`}></i>
                      {copiedIdx === activeCopyIdx ? 'Copied!' : 'Copy Message'}
                    </button>
                  </div>

                  <div className="card-body p-4">
                    {/* Authentic WhatsApp Chat Frame */}
                    <div
                      className="rounded-4 p-4 mb-3 border"
                      style={{
                        backgroundColor: '#EFEAE2',
                        backgroundImage: 'radial-gradient(rgba(0,0,0,0.03) 1px, transparent 0)',
                        backgroundSize: '18px 18px'
                      }}
                    >
                      <div className="d-flex align-items-center gap-2 mb-3 pb-2 border-bottom border-dark-subtle">
                        <div
                          className="rounded-circle bg-success text-white d-flex align-items-center justify-content-center fw-bold"
                          style={{ width: 32, height: 32, fontSize: 13 }}
                        >
                          <i className="bi bi-whatsapp"></i>
                        </div>
                        <div>
                          <div className="fw-bold text-dark" style={{ fontSize: 13 }}>WhatsApp Business Preview</div>
                          <div className="text-muted" style={{ fontSize: 11 }}>Template Message Layout</div>
                        </div>
                      </div>

                      <div
                        className="bg-white rounded-3 shadow-sm p-3"
                        style={{ maxWidth: 440, borderTopLeftRadius: 4 }}
                      >
                        {selectedCopy.header && (
                          <div className="fw-bold text-dark mb-2" style={{ fontSize: 14 }}>
                            {selectedCopy.header}
                          </div>
                        )}
                        <div className="text-dark" style={{ fontSize: 13.5, whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                          {selectedCopy.body}
                        </div>
                        {selectedCopy.footer && (
                          <div className="text-muted mt-2" style={{ fontSize: 11.5 }}>
                            {selectedCopy.footer}
                          </div>
                        )}
                        <div className="text-end text-muted mt-1" style={{ fontSize: 10.5 }}>
                          11:55 AM <i className="bi bi-check2-all text-primary ms-1"></i>
                        </div>

                        {selectedCopy.ctaText && (
                          <div className="border-top mt-2 pt-2 text-center">
                            <span className="text-primary fw-semibold" style={{ fontSize: 13 }}>
                              <i className="bi bi-reply-fill me-1"></i>
                              {selectedCopy.ctaText}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Variable Suggestions */}
                    {result.variableSuggestions && Object.keys(result.variableSuggestions).length > 0 && (
                      <div className="p-3 bg-light rounded-3 border">
                        <div className="fw-bold small text-dark mb-2">
                          <i className="bi bi-braces text-success me-1"></i> Recommended Template Variables
                        </div>
                        <div className="row g-2">
                          {Object.entries(result.variableSuggestions).map(([key, desc]) => (
                            <div key={key} className="col-12 col-md-6 small">
                              <span className="badge bg-white text-success border border-success-subtle me-2 font-monospace">
                                {key}
                              </span>
                              <span className="text-muted">{desc}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* All Variations Quick List */}
                {copies.length > 1 && (
                  <div className="card border-0 shadow-sm rounded-4 p-3">
                    <div className="small fw-bold text-muted mb-2 px-1">All Generated Variations ({copies.length})</div>
                    <div className="d-flex flex-column gap-2">
                      {copies.map((copy, idx) => (
                        <div
                          key={idx}
                          onClick={() => setActiveCopyIdx(idx)}
                          role="button"
                          className={`p-3 rounded-3 border d-flex justify-content-between align-items-start gap-3 ${activeCopyIdx === idx ? 'border-success bg-success-subtle bg-opacity-25' : 'bg-white'
                            }`}
                        >
                          <div className="min-w-0">
                            <div className="fw-semibold text-dark small mb-1">{copy.title || `Option ${idx + 1}`}</div>
                            <div className="text-muted small text-truncate" style={{ maxWidth: 460 }}>
                              {copy.body}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyToClipboard(copy, idx);
                            }}
                            className="btn btn-sm btn-light border text-nowrap rounded-pill px-3"
                          >
                            {copiedIdx === idx ? '✓ Copied' : 'Copy'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="alert alert-light border shadow-sm py-2 px-3 small d-flex align-items-center gap-2 rounded-4 mb-0">
                  <i className="bi bi-shield-check text-success fs-5"></i>
                  <div className="text-muted">
                    <strong className="text-dark">WhatsApp Policy Compliance:</strong> Map AI-generated copy to an approved Meta template before sending bulk broadcasts.
                  </div>
                </div>
              </div>
            ) : (
              /* Empty State with Helpful Guide */
              <div className="card border-0 shadow-sm rounded-4 p-4 p-md-5 text-center">
                <div
                  className="rounded-circle bg-success-subtle text-success d-inline-flex align-items-center justify-content-center mx-auto mb-3"
                  style={{ width: 64, height: 64 }}
                >
                  <i className="bi bi-stars fs-2"></i>
                </div>
                <h5 className="fw-bold text-dark mb-2">WhatsApp AI Copywriter</h5>
                <p className="text-muted small mx-auto mb-4" style={{ maxWidth: 440 }}>
                  Fill in your brand, product, and offer on the left (or pick a Quick Preset) and click <strong>Generate Marketing Copy</strong> to get ready-to-use WhatsApp templates.
                </p>

                <div className="row g-3 text-start">
                  <div className="col-md-4">
                    <div className="p-3 rounded-3 bg-light border h-100">
                      <div className="fw-bold small text-dark mb-1">
                        <i className="bi bi-translate text-success me-1"></i> Multi-Language
                      </div>
                      <div className="text-muted" style={{ fontSize: 12 }}>
                        Hinglish, Hindi &amp; English variations tailored for Indian shoppers.
                      </div>
                    </div>
                  </div>
                  <div className="col-md-4">
                    <div className="p-3 rounded-3 bg-light border h-100">
                      <div className="fw-bold small text-dark mb-1">
                        <i className="bi bi-whatsapp text-success me-1"></i> Live Preview
                      </div>
                      <div className="text-muted" style={{ fontSize: 12 }}>
                        See Header, Body, Footer &amp; CTA button exactly as on WhatsApp.
                      </div>
                    </div>
                  </div>
                  <div className="col-md-4">
                    <div className="p-3 rounded-3 bg-light border h-100">
                      <div className="fw-bold small text-dark mb-1">
                        <i className="bi bi-braces text-success me-1"></i> Smart Variables
                      </div>
                      <div className="text-muted" style={{ fontSize: 12 }}>
                        Auto-suggests Meta template placeholders like <code>{'{{1}}'}</code>.
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
