import React, { useState, useEffect } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend
} from 'recharts';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';

const TIME_RANGES = ['Today', 'Last 7 Days', 'Last 30 Days', 'This Month', 'Last 90 Days'];
const PIE_COLORS = ['#00A844', '#16A34A', '#3B82F6', '#F59E0B', '#8B5CF6', '#EF4444'];

const TAB_META = {
  overview: {
    title: 'Analytics Overview',
    subtitle: 'Cross-platform performance across WhatsApp delivery, inbox replies, leads, automations & AI credits',
    icon: 'bi-bar-chart-line-fill'
  },
  campaigns: {
    title: 'Campaign Reports',
    subtitle: 'Detailed broadcast delivery rates, read receipts, failures, and per-campaign ROI',
    icon: 'bi-graph-up-arrow'
  },
  leads: {
    title: 'Leads & Funnel Report',
    subtitle: 'Lead conversion stages, callback requests, acquisition sources, and recent leads captured',
    icon: 'bi-funnel-fill'
  },
  automations: {
    title: 'Automation & Channels Report',
    subtitle: 'Workflow conversations, callback conversions, and connected WhatsApp Business number health',
    icon: 'bi-diagram-3-fill'
  },
  ai: {
    title: 'AI & Credits Usage Report',
    subtitle: 'Track AI Credits balance, per-feature consumption, and recent deduction history',
    icon: 'bi-stars'
  }
};

export default function AnalyticsReporting() {
  const { onToggleSidebar } = useOutletContext() || {};
  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = searchParams.get('tab');
  const activeTab = ['campaigns', 'leads', 'automations', 'ai'].includes(urlTab) ? urlTab : 'overview';

  const [timeRange, setTimeRange] = useState('Last 30 Days');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [campaignSearch, setCampaignSearch] = useState('');
  const [leadSearch, setLeadSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  const fetchReport = async (useCustom = false) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      params.set('timeRange', timeRange);
      if (useCustom && startDate && endDate) {
        params.set('startDate', startDate);
        params.set('endDate', endDate);
      }
      const res = await api.get(`/analytics/report?${params.toString()}`);
      if (res.data?.success) {
        setReport(res.data.data);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load analytics report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport(false);
  }, [timeRange]);

  const cs = report?.campaignSummary || {};
  const inbox = report?.inboxSummary || {};
  const contacts = report?.contactsSummary || {};
  const leads = report?.leadsSummary || {};
  const aiSum = report?.aiSummary || {};
  const trend = report?.dailyTrend || [];
  const automations = report?.automations || [];
  const channels = report?.channels || [];

  const filteredCampaigns = (report?.campaigns || []).filter((c) =>
    !campaignSearch.trim() || String(c.name || '').toLowerCase().includes(campaignSearch.trim().toLowerCase())
  );
  const filteredLeads = (leads.recentLeads || []).filter((l) => {
    const q = leadSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(l.name || '').toLowerCase().includes(q) ||
      String(l.phone || '').toLowerCase().includes(q) ||
      String(l.status || '').toLowerCase().includes(q) ||
      String(l.source || '').toLowerCase().includes(q)
    );
  });

  const handleExportCsv = () => {
    let headers = [];
    let csvRows = [];
    if (activeTab === 'leads') {
      headers = ['Lead ID', 'Name', 'Phone', 'Status', 'Source', 'Created At'];
      csvRows = filteredLeads.map((l) => [
        l.id,
        `"${String(l.name || '').replace(/"/g, '""')}"`,
        l.phone || '',
        l.status || '',
        l.source || '',
        l.created_at ? new Date(l.created_at).toISOString() : ''
      ]);
    } else if (activeTab === 'automations') {
      headers = ['Automation ID', 'Name', 'Status', 'Conversations', 'Callbacks', 'Updated At'];
      csvRows = automations.map((a) => [
        a.id,
        `"${String(a.name || '').replace(/"/g, '""')}"`,
        a.status || '',
        a.total_conversations || 0,
        a.total_callbacks || 0,
        a.updated_at ? new Date(a.updated_at).toISOString() : ''
      ]);
    } else if (activeTab === 'ai') {
      headers = ['Transaction ID', 'Feature', 'Note', 'Credits Delta', 'Balance After', 'Date'];
      csvRows = (aiSum.recentTransactions || []).map((tx) => [
        tx.id,
        tx.feature_key || '',
        `"${String(tx.note || '').replace(/"/g, '""')}"`,
        tx.credits_delta || 0,
        tx.balance_after || 0,
        tx.created_at ? new Date(tx.created_at).toISOString() : ''
      ]);
    } else {
      headers = ['Campaign ID', 'Name', 'Status', 'Recipients', 'Sent', 'Delivered', 'Read', 'Failed', 'Delivery %', 'Read %', 'Created At'];
      csvRows = filteredCampaigns.map((c) => [
        c.id,
        `"${String(c.name || '').replace(/"/g, '""')}"`,
        c.status || '',
        c.total_recipients || 0,
        c.sent_count || 0,
        c.delivered_count || 0,
        c.read_count || 0,
        c.failed_count || 0,
        `${c.deliveryRate || 0}%`,
        `${c.readRate || 0}%`,
        c.created_at ? new Date(c.created_at).toISOString() : ''
      ]);
    }

    const csvContent = [headers.join(','), ...csvRows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pragati-ai-${activeTab}-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const meta = TAB_META[activeTab] || TAB_META.overview;
  const connectedChannels = channels.filter((c) => c.status === 'connected' || c.connection_status === 'CONNECTED').length;
  const publishedAutomations = automations.filter((a) => a.status === 'published').length;
  const totalAutoConversations = automations.reduce((s, a) => s + Number(a.total_conversations || 0), 0);
  const totalAutoCallbacks = automations.reduce((s, a) => s + Number(a.total_callbacks || 0), 0);

  const deliveryBreakdown = [
    { name: 'Delivered', value: Number(cs.delivered || 0) },
    { name: 'Read', value: Number(cs.read || 0) },
    { name: 'Inbound Replies', value: Number(inbox.inboundMessages || 0) },
    { name: 'Failed', value: Number(cs.failed || 0) }
  ].filter((d) => d.value > 0);

  const getTabKpis = () => {
    if (activeTab === 'campaigns') {
      return [
        { label: 'Total Campaigns', value: cs.totalCampaigns || 0, sub: 'In selected period', icon: 'bi-megaphone-fill', iconBg: '#ECFDF5', iconColor: '#00A844' },
        { label: 'Messages Sent', value: Number(cs.sent || 0).toLocaleString('en-IN'), sub: 'Outbound broadcasts', icon: 'bi-send-fill', iconBg: '#F0FDF4', iconColor: '#16A34A' },
        { label: 'Delivery Rate', value: `${cs.deliveryRate || 0}%`, sub: `${Number(cs.delivered || 0).toLocaleString('en-IN')} delivered`, icon: 'bi-check2-all', iconBg: '#ECFDF5', iconColor: '#059669' },
        { label: 'Read Rate', value: `${cs.readRate || 0}%`, sub: `${Number(cs.read || 0).toLocaleString('en-IN')} read`, icon: 'bi-eye-fill', iconBg: '#EFF6FF', iconColor: '#2563EB' },
        { label: 'Failed Rate', value: `${cs.failedRate || 0}%`, sub: `${Number(cs.failed || 0).toLocaleString('en-IN')} failed`, icon: 'bi-exclamation-triangle-fill', iconBg: '#FEF2F2', iconColor: '#DC2626' }
      ];
    }
    if (activeTab === 'leads') {
      return [
        { label: 'Total Leads', value: Number(leads.total || 0).toLocaleString('en-IN'), sub: 'Captured in period', icon: 'bi-person-lines-fill', iconBg: '#ECFDF5', iconColor: '#00A844' },
        { label: 'Callback Requests', value: Number(leads.callbackRequested || 0).toLocaleString('en-IN'), sub: 'High-intent callbacks', icon: 'bi-telephone-inbound-fill', iconBg: '#FEF3C7', iconColor: '#D97706' },
        { label: 'New Contacts', value: Number(contacts.newInPeriod || 0).toLocaleString('en-IN'), sub: `${Number(contacts.total || 0).toLocaleString('en-IN')} total contacts`, icon: 'bi-people-fill', iconBg: '#EFF6FF', iconColor: '#2563EB' },
        { label: 'Lead Sources', value: (leads.bySource || []).length, sub: leads.bySource?.[0] ? `Top: ${leads.bySource[0].label}` : 'No sources yet', icon: 'bi-diagram-2-fill', iconBg: '#F3E8FF', iconColor: '#9333EA' }
      ];
    }
    if (activeTab === 'automations') {
      return [
        { label: 'Total Automations', value: automations.length, sub: `${publishedAutomations} live & published`, icon: 'bi-diagram-3-fill', iconBg: '#ECFDF5', iconColor: '#00A844' },
        { label: 'Flow Conversations', value: totalAutoConversations.toLocaleString('en-IN'), sub: 'Triggered by customers', icon: 'bi-chat-dots-fill', iconBg: '#EFF6FF', iconColor: '#2563EB' },
        { label: 'Flow Callbacks', value: totalAutoCallbacks.toLocaleString('en-IN'), sub: 'Leads captured by bot', icon: 'bi-telephone-fill', iconBg: '#FEF3C7', iconColor: '#D97706' },
        { label: 'WhatsApp Channels', value: `${connectedChannels} / ${channels.length}`, sub: 'Connected numbers', icon: 'bi-whatsapp', iconBg: '#F0FDF4', iconColor: '#16A34A' }
      ];
    }
    if (activeTab === 'ai') {
      return [
        { label: 'Allotted Credits', value: Number(aiSum.totalCredits || 0).toLocaleString('en-IN'), sub: 'Workspace AI quota', icon: 'bi-stars', iconBg: '#ECFDF5', iconColor: '#00A844' },
        { label: 'Used (Period)', value: Number(aiSum.periodUsed || 0).toLocaleString('en-IN'), sub: `${Number(aiSum.usedCredits || 0).toLocaleString('en-IN')} all-time used`, icon: 'bi-lightning-charge-fill', iconBg: '#FEF3C7', iconColor: '#D97706' },
        { label: 'Remaining Balance', value: Number(aiSum.remainingCredits || 0).toLocaleString('en-IN'), sub: 'Available to spend', icon: 'bi-wallet2', iconBg: '#F0FDF4', iconColor: '#16A34A' },
        { label: 'Active AI Features', value: (aiSum.byFeature || []).length, sub: 'Features used in period', icon: 'bi-cpu-fill', iconBg: '#F3E8FF', iconColor: '#9333EA' }
      ];
    }
    return [
      { label: 'Messages Sent', value: Number(cs.sent || 0).toLocaleString('en-IN'), sub: `${cs.totalCampaigns || 0} campaigns`, icon: 'bi-send-fill', iconBg: '#ECFDF5', iconColor: '#00A844' },
      { label: 'Delivery Rate', value: `${cs.deliveryRate || 0}%`, sub: `${Number(cs.delivered || 0).toLocaleString('en-IN')} delivered`, icon: 'bi-check2-all', iconBg: '#F0FDF4', iconColor: '#16A34A' },
      { label: 'Inbound Replies', value: Number(inbox.inboundMessages || 0).toLocaleString('en-IN'), sub: `${inbox.activeConversations || 0} conversations`, icon: 'bi-chat-dots-fill', iconBg: '#EFF6FF', iconColor: '#2563EB' },
      { label: 'Leads & Callbacks', value: Number(leads.total || 0).toLocaleString('en-IN'), sub: `${leads.callbackRequested || 0} callbacks`, icon: 'bi-person-lines-fill', iconBg: '#FEF3C7', iconColor: '#D97706' },
      { label: 'Live Automations', value: `${publishedAutomations} / ${automations.length}`, sub: `${totalAutoConversations} chats handled`, icon: 'bi-diagram-3-fill', iconBg: '#ECFDF5', iconColor: '#059669' },
      { label: 'AI Credits Left', value: Number(aiSum.remainingCredits || 0).toLocaleString('en-IN'), sub: `${Number(aiSum.periodUsed || 0)} used in period`, icon: 'bi-stars', iconBg: '#F3E8FF', iconColor: '#9333EA' }
    ];
  };

  const kpis = getTabKpis();
  const kpiColClass = kpis.length === 6 ? 'col-6 col-md-4 col-xl-2' : kpis.length === 5 ? 'col-6 col-md-4 col-xl' : 'col-sm-6 col-xl-3';

  return (
    <div>
      <AiwavoHeader
        title={meta.title}
        subtitle={meta.subtitle}
        onToggleSidebar={onToggleSidebar}
      />

      <div className="logs-page-container">
        {/* 1. Hero Banner (Matches Activity Logs & Billing) */}
        <div className="logs-hero-banner">
          <div className="logs-hero-left">
            <div className="logs-hero-icon" style={{ background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))', color: '#FFFFFF' }}>
              <i className={`bi ${meta.icon} fs-5`}></i>
            </div>
            <div>
              <h1 className="logs-hero-title">{meta.title}</h1>
              <p className="logs-hero-subtitle">{meta.subtitle}</p>
            </div>
          </div>

          <div className="logs-hero-actions flex-wrap">
            <select
              className="form-select form-select-sm bg-light border rounded-3 fw-semibold"
              style={{ width: 145 }}
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value)}
            >
              {TIME_RANGES.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>

            <input
              type="date"
              className="form-control form-control-sm bg-light border rounded-3"
              style={{ width: 130 }}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              title="Start Date"
            />
            <input
              type="date"
              className="form-control form-control-sm bg-light border rounded-3"
              style={{ width: 130 }}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              title="End Date"
            />
            {startDate && endDate && (
              <button
                type="button"
                className="btn btn-sm btn-outline-success rounded-3 fw-semibold"
                onClick={() => fetchReport(true)}
              >
                Apply
              </button>
            )}

            <button
              type="button"
              className="logs-btn-refresh"
              onClick={() => fetchReport(Boolean(startDate && endDate))}
              title="Refresh report"
            >
              <i className={`bi bi-arrow-repeat ${loading ? 'spin-icon' : ''}`}></i>
              <span>Refresh</span>
            </button>

            <button
              type="button"
              className="logs-btn-export"
              onClick={handleExportCsv}
              disabled={!report}
              title="Export current report as CSV"
            >
              <i className="bi bi-download"></i>
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* 2. Section Tabs Bar */}
        <div className="cf-card mb-4">
          <div className="cf-card-body py-2 px-3 d-flex flex-wrap gap-2 align-items-center">
            {[
              { key: 'overview', label: 'Analytics Overview', icon: 'bi-bar-chart-line' },
              { key: 'campaigns', label: 'Campaign Reports', icon: 'bi-graph-up-arrow' },
              { key: 'leads', label: 'Leads & Funnel', icon: 'bi-funnel' },
              { key: 'automations', label: 'Automation Reports', icon: 'bi-diagram-3' },
              { key: 'ai', label: 'AI & Credits Usage', icon: 'bi-stars' }
            ].map((t) => {
              const active = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setSearchParams(t.key === 'overview' ? {} : { tab: t.key })}
                  className="btn btn-sm rounded-pill px-3 py-2 fw-semibold d-flex align-items-center gap-2"
                  style={{
                    fontSize: 13,
                    background: active ? '#ECFDF5' : 'transparent',
                    color: active ? '#00A844' : '#475569',
                    border: active ? '1px solid #A7F3D0' : '1px solid transparent'
                  }}
                >
                  <i className={`bi ${t.icon}`}></i>
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div className="alert alert-danger border-0 shadow-sm rounded-3 mb-4">{error}</div>
        )}

        {/* Dynamic Tab KPI Cards */}
        <div className="row g-2 g-xl-3 mb-4">
          {kpis.map((stat, idx) => (
            <div key={idx} className={kpiColClass}>
              <div
                className="bg-white rounded-4 p-3 h-100 d-flex align-items-center gap-2"
                style={{ border: '1px solid #E2E8F0', boxShadow: '0 2px 6px rgba(15, 23, 42, 0.04)' }}
              >
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
                  style={{ width: 38, height: 38, background: stat.iconBg, color: stat.iconColor }}
                >
                  <i className={`bi ${stat.icon} fs-6`}></i>
                </div>
                <div className="min-w-0">
                  <div className="text-muted fw-medium text-truncate" style={{ fontSize: 11.5 }}>{stat.label}</div>
                  <div className="fw-bold fs-5 lh-sm my-0" style={{ color: '#0F172A' }}>{stat.value}</div>
                  <div className="text-muted text-truncate" style={{ fontSize: 11 }}>{stat.sub}</div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && (
          <>
            <div className="row g-4 mb-4">
              <div className="col-12 col-lg-8">
                <div className="bg-white rounded-4 p-4 h-100" style={{ border: '1px solid #E2E8F0', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)' }}>
                  <div className="d-flex justify-content-between align-items-start mb-3">
                    <div>
                      <h6 className="fw-bold mb-1 text-dark">Message Delivery &amp; Engagement Trend</h6>
                      <small className="text-muted">Daily Sent, Delivered, Read &amp; Inbound Replies</small>
                    </div>
                    <span className="badge bg-success-subtle text-success border border-success-subtle rounded-pill px-3 py-1">
                      {timeRange}
                    </span>
                  </div>
                  {loading ? (
                    <div className="text-center py-5 text-muted">
                      <div className="spinner-border spinner-border-sm text-success me-2"></div>
                      Loading chart...
                    </div>
                  ) : trend.length === 0 ? (
                    <div className="text-center py-5">
                      <div className="mx-auto mb-2 rounded-4 d-flex align-items-center justify-content-center" style={{ width: 52, height: 52, background: '#ECFDF5', color: '#00A844' }}>
                        <i className="bi bi-graph-up fs-4"></i>
                      </div>
                      <div className="fw-semibold text-dark small mb-1">No message activity yet</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>Send a broadcast campaign or receive WhatsApp replies to see daily trends.</div>
                    </div>
                  ) : (
                    <div style={{ width: '100%', height: 290 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={trend} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                          <defs>
                            <linearGradient id="gradSent" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#00A844" stopOpacity={0.25} />
                              <stop offset="95%" stopColor="#00A844" stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                          <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                          <Tooltip />
                          <Legend />
                          <Area type="monotone" dataKey="sent" name="Sent" stroke="#00A844" fillOpacity={1} fill="url(#gradSent)" strokeWidth={2} />
                          <Area type="monotone" dataKey="delivered" name="Delivered" stroke="#16A34A" fill="none" strokeWidth={2} />
                          <Area type="monotone" dataKey="read" name="Read" stroke="#0EA5E9" fill="none" strokeWidth={2} />
                          <Area type="monotone" dataKey="inbound" name="Inbound Replies" stroke="#3B82F6" fill="none" strokeWidth={2} />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>

              <div className="col-12 col-lg-4">
                <div className="bg-white rounded-4 p-4 h-100" style={{ border: '1px solid #E2E8F0', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)' }}>
                  <h6 className="fw-bold mb-1 text-dark">Engagement Breakdown</h6>
                  <small className="text-muted d-block mb-3">Delivered vs Read vs Replies vs Failed</small>
                  {deliveryBreakdown.length === 0 ? (
                    <div className="text-center py-5">
                      <div className="mx-auto mb-2 rounded-4 d-flex align-items-center justify-content-center" style={{ width: 52, height: 52, background: '#ECFDF5', color: '#00A844' }}>
                        <i className="bi bi-pie-chart fs-4"></i>
                      </div>
                      <div className="fw-semibold text-dark small mb-1">No delivery data</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>Engagement split will appear once messages are sent.</div>
                    </div>
                  ) : (
                    <div style={{ width: '100%', height: 270 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={deliveryBreakdown} cx="50%" cy="45%" innerRadius={55} outerRadius={85} paddingAngle={3} dataKey="value">
                            {deliveryBreakdown.map((entry, idx) => (
                              <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="row g-4">
              <div className="col-lg-4">
                <div className="bg-white rounded-4 p-4 h-100" style={{ border: '1px solid #E2E8F0', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)' }}>
                  <div className="d-flex justify-content-between align-items-center mb-3">
                    <h6 className="fw-bold mb-0"><i className="bi bi-megaphone text-success me-2"></i>Recent Campaigns</h6>
                    <button type="button" className="btn btn-sm btn-link text-success p-0 text-decoration-none fw-semibold" onClick={() => setSearchParams({ tab: 'campaigns' })}>
                      View All →
                    </button>
                  </div>
                  {filteredCampaigns.length === 0 ? (
                    <div className="text-muted small py-3">No campaigns in this period.</div>
                  ) : (
                    <div className="d-flex flex-column gap-2">
                      {filteredCampaigns.slice(0, 4).map((c) => (
                        <div key={c.id} className="p-2 px-3 rounded-3 bg-light border d-flex justify-content-between align-items-center">
                          <span className="fw-semibold small text-dark text-truncate">{c.name}</span>
                          <span className="badge bg-success-subtle text-success">{c.deliveryRate}%</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="col-lg-4">
                <div className="bg-white rounded-4 p-4 h-100" style={{ border: '1px solid #E2E8F0', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)' }}>
                  <div className="d-flex justify-content-between align-items-center mb-3">
                    <h6 className="fw-bold mb-0"><i className="bi bi-funnel text-success me-2"></i>Top Lead Sources</h6>
                    <button type="button" className="btn btn-sm btn-link text-success p-0 text-decoration-none fw-semibold" onClick={() => setSearchParams({ tab: 'leads' })}>
                      View Funnel →
                    </button>
                  </div>
                  {(leads.bySource || []).length === 0 ? (
                    <div className="text-muted small py-3">No leads in this period.</div>
                  ) : (
                    <div className="d-flex flex-column gap-2">
                      {leads.bySource.slice(0, 4).map((s) => (
                        <div key={s.label} className="p-2 px-3 rounded-3 bg-light border d-flex justify-content-between align-items-center">
                          <span className="fw-semibold small text-dark">{s.label}</span>
                          <span className="badge bg-dark rounded-pill">{s.count} leads</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="col-lg-4">
                <div className="bg-white rounded-4 p-4 h-100" style={{ border: '1px solid #E2E8F0', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)' }}>
                  <div className="d-flex justify-content-between align-items-center mb-3">
                    <h6 className="fw-bold mb-0"><i className="bi bi-diagram-3 text-success me-2"></i>Automations &amp; Channels</h6>
                    <button type="button" className="btn btn-sm btn-link text-success p-0 text-decoration-none fw-semibold" onClick={() => setSearchParams({ tab: 'automations' })}>
                      Details →
                    </button>
                  </div>
                  {automations.length === 0 && channels.length === 0 ? (
                    <div className="text-muted small py-3">No automations or channels yet.</div>
                  ) : (
                    <div className="d-flex flex-column gap-2">
                      {automations.slice(0, 2).map((a) => (
                        <div key={`a-${a.id}`} className="p-2 px-3 rounded-3 bg-light border d-flex justify-content-between align-items-center">
                          <span className="fw-semibold small text-dark text-truncate">{a.name}</span>
                          <span className="badge bg-success-subtle text-success">{a.total_conversations || 0} chats</span>
                        </div>
                      ))}
                      {channels.slice(0, 2).map((ch) => {
                        const isConn = ch.status === 'connected' || ch.connection_status === 'CONNECTED';
                        return (
                          <div key={`c-${ch.id}`} className="p-2 px-3 rounded-3 bg-light border d-flex justify-content-between align-items-center">
                            <span className="fw-semibold small text-dark text-truncate">{ch.display_name || ch.phone_number}</span>
                            <span className={`badge rounded-pill ${isConn ? 'bg-success-subtle text-success' : 'bg-danger-subtle text-danger'}`}>
                              {isConn ? 'Connected' : 'Disconnected'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {/* TAB 2: CAMPAIGNS REPORT */}
        {activeTab === 'campaigns' && (
          <div className="d-flex flex-column gap-4">
            <div className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0' }}>
              <h6 className="fw-bold mb-1 text-dark">Campaign Sent vs Delivered vs Read</h6>
              <small className="text-muted d-block mb-3">Comparison across recent campaigns</small>
              {filteredCampaigns.length === 0 ? (
                <div className="text-center py-4 text-muted small">No campaign metrics to chart in this period.</div>
              ) : (
                <div style={{ width: '100%', height: 260 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={filteredCampaigns.slice(0, 10)}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="sent_count" name="Sent" fill="#00A844" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="delivered_count" name="Delivered" fill="#16A34A" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="read_count" name="Read" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="failed_count" name="Failed" fill="#EF4444" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="bg-white rounded-4 overflow-hidden" style={{ border: '1px solid #E2E8F0' }}>
              <div className="p-3 px-4 border-bottom d-flex flex-wrap justify-content-between align-items-center gap-2">
                <h6 className="fw-bold mb-0">All Campaigns Breakdown ({filteredCampaigns.length})</h6>
                <div className="input-group input-group-sm" style={{ maxWidth: 260 }}>
                  <span className="input-group-text bg-light border-end-0 text-muted"><i className="bi bi-search"></i></span>
                  <input
                    type="text"
                    className="form-control bg-light border-start-0"
                    placeholder="Search campaigns..."
                    value={campaignSearch}
                    onChange={(e) => setCampaignSearch(e.target.value)}
                  />
                </div>
              </div>
              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0">
                  <thead style={{ background: '#F8FAFC' }}>
                    <tr style={{ fontSize: 12, color: '#64748B', textTransform: 'uppercase' }}>
                      <th className="ps-4 py-3">Campaign</th>
                      <th className="py-3">Status</th>
                      <th className="py-3 text-center">Sent</th>
                      <th className="py-3 text-center">Delivered</th>
                      <th className="py-3 text-center">Read</th>
                      <th className="py-3 text-center">Failed</th>
                      <th className="py-3 text-center">Delivery %</th>
                      <th className="pe-4 py-3 text-end">Full Report</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCampaigns.length === 0 ? (
                      <tr><td colSpan="8" className="text-center py-5 text-muted small">No campaigns found in this date range.</td></tr>
                    ) : (
                      filteredCampaigns.map((c) => (
                        <tr key={c.id}>
                          <td className="ps-4 py-3 fw-semibold text-dark">{c.name}</td>
                          <td className="py-3">
                            <span
                              className={`badge rounded-pill text-capitalize ${
                                String(c.status || '').toLowerCase() === 'pending'
                                  ? 'badge-pending'
                                  : String(c.status || '').toLowerCase() === 'failed'
                                  ? 'bg-danger-subtle text-danger border border-danger-subtle'
                                  : 'bg-success-subtle text-success border border-success-subtle'
                              }`}
                            >
                              {c.status}
                            </span>
                          </td>
                          <td className="py-3 text-center fw-semibold">{c.sent_count}</td>
                          <td className="py-3 text-center text-success fw-semibold">{c.delivered_count}</td>
                          <td className="py-3 text-center text-primary fw-semibold">{c.read_count}</td>
                          <td className="py-3 text-center text-danger fw-semibold">{c.failed_count}</td>
                          <td className="py-3 text-center fw-bold">{c.deliveryRate}%</td>
                          <td className="pe-4 py-3 text-end">
                            <Link to={`/campaigns/${c.id}/report`} className="btn btn-sm btn-light border rounded-2">
                              <i className="bi bi-bar-chart text-success me-1"></i> View
                            </Link>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: LEADS & FUNNEL */}
        {activeTab === 'leads' && (
          <div className="d-flex flex-column gap-4">
            <div className="row g-4">
              <div className="col-lg-7">
                <div className="bg-white rounded-4 p-4 h-100" style={{ border: '1px solid #E2E8F0' }}>
                  <h6 className="fw-bold mb-1 text-dark">Leads Funnel by Status</h6>
                  <small className="text-muted d-block mb-3">Stage-wise lead distribution</small>
                  {(leads.byStatus || []).length === 0 ? (
                    <div className="text-center py-5 text-muted small">No leads captured in this period.</div>
                  ) : (
                    <div style={{ width: '100%', height: 260 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={leads.byStatus}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                          <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                          <Tooltip />
                          <Bar dataKey="count" name="Leads" fill="#00A844" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>

              <div className="col-lg-5">
                <div className="bg-white rounded-4 p-4 h-100" style={{ border: '1px solid #E2E8F0' }}>
                  <h6 className="fw-bold mb-1 text-dark">Leads by Source</h6>
                  <small className="text-muted d-block mb-3">Channel attribution breakdown</small>
                  {(leads.bySource || []).length === 0 ? (
                    <div className="text-center py-5 text-muted small">No lead sources recorded yet.</div>
                  ) : (
                    <div style={{ width: '100%', height: 260 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={leads.bySource} dataKey="count" nameKey="label" cx="50%" cy="45%" innerRadius={50} outerRadius={80} paddingAngle={3}>
                            {leads.bySource.map((entry, idx) => (
                              <Cell key={entry.label} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="bg-white rounded-4 overflow-hidden" style={{ border: '1px solid #E2E8F0' }}>
              <div className="p-3 px-4 border-bottom d-flex flex-wrap justify-content-between align-items-center gap-2">
                <h6 className="fw-bold mb-0">Captured Leads ({filteredLeads.length})</h6>
                <div className="input-group input-group-sm" style={{ maxWidth: 260 }}>
                  <span className="input-group-text bg-light border-end-0 text-muted"><i className="bi bi-search"></i></span>
                  <input
                    type="text"
                    className="form-control bg-light border-start-0"
                    placeholder="Search leads..."
                    value={leadSearch}
                    onChange={(e) => setLeadSearch(e.target.value)}
                  />
                </div>
              </div>
              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0">
                  <thead style={{ background: '#F8FAFC' }}>
                    <tr style={{ fontSize: 12, color: '#64748B', textTransform: 'uppercase' }}>
                      <th className="ps-4 py-3">Lead Name</th>
                      <th className="py-3">Phone</th>
                      <th className="py-3">Status</th>
                      <th className="py-3">Source</th>
                      <th className="py-3">Captured On</th>
                      <th className="pe-4 py-3 text-end">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLeads.length === 0 ? (
                      <tr><td colSpan="6" className="text-center py-5 text-muted small">No leads found in this period.</td></tr>
                    ) : (
                      filteredLeads.map((l) => (
                        <tr key={l.id}>
                          <td className="ps-4 py-3 fw-semibold text-dark">{l.name || 'Unnamed Lead'}</td>
                          <td className="py-3 font-monospace small">{l.phone}</td>
                          <td className="py-3"><span className="badge bg-success-subtle text-success rounded-pill">{l.status || 'New Lead'}</span></td>
                          <td className="py-3 small text-muted">{l.source || 'Direct'}</td>
                          <td className="py-3 small text-muted">{l.created_at ? new Date(l.created_at).toLocaleDateString('en-IN') : '-'}</td>
                          <td className="pe-4 py-3 text-end">
                            <Link to={`/leads/${l.id}`} className="btn btn-sm btn-light border rounded-2">View</Link>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: AUTOMATIONS & CHANNELS */}
        {activeTab === 'automations' && (
          <div className="d-flex flex-column gap-4">
            <div className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0' }}>
              <h6 className="fw-bold mb-1 text-dark">Automation Conversations vs Callbacks</h6>
              <small className="text-muted d-block mb-3">Performance across active WhatsApp flows</small>
              {automations.length === 0 ? (
                <div className="text-center py-4 text-muted small">No automations created yet.</div>
              ) : (
                <div style={{ width: '100%', height: 260 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={automations.slice(0, 10)}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="total_conversations" name="Conversations" fill="#00A844" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="total_callbacks" name="Callbacks" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="row g-4">
              <div className="col-lg-7">
                <div className="bg-white rounded-4 p-4 h-100" style={{ border: '1px solid #E2E8F0' }}>
                  <h6 className="fw-bold mb-3 text-dark">Automation Flows Breakdown</h6>
                  {automations.length === 0 ? (
                    <div className="text-muted small">No automations created yet.</div>
                  ) : (
                    <div className="table-responsive">
                      <table className="table table-sm align-middle mb-0">
                        <thead className="table-light">
                          <tr>
                            <th>Automation</th>
                            <th>Status</th>
                            <th className="text-center">Conversations</th>
                            <th className="text-center">Callbacks</th>
                          </tr>
                        </thead>
                        <tbody>
                          {automations.map((a) => (
                            <tr key={a.id}>
                              <td className="fw-semibold small">
                                <Link to={`/automations/${a.id}`} className="text-dark text-decoration-none">{a.name}</Link>
                              </td>
                              <td>
                                <span className={`badge rounded-pill ${a.status === 'published' ? 'bg-success-subtle text-success' : 'bg-light text-secondary border'}`}>
                                  {a.status}
                                </span>
                              </td>
                              <td className="text-center fw-semibold">{a.total_conversations || 0}</td>
                              <td className="text-center text-success fw-semibold">{a.total_callbacks || 0}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              <div className="col-lg-5">
                <div className="bg-white rounded-4 p-4 h-100" style={{ border: '1px solid #E2E8F0' }}>
                  <h6 className="fw-bold mb-3 text-dark">WhatsApp Channels Health</h6>
                  {channels.length === 0 ? (
                    <div className="text-muted small">No WhatsApp accounts connected.</div>
                  ) : (
                    <div className="d-flex flex-column gap-2">
                      {channels.map((ch) => {
                        const isConn = ch.status === 'connected' || ch.connection_status === 'CONNECTED';
                        return (
                          <div key={ch.id} className="p-3 rounded-3 border bg-light d-flex justify-content-between align-items-center">
                            <div>
                              <div className="fw-bold small text-dark">{ch.display_name || 'WhatsApp Channel'}</div>
                              <div className="text-muted font-monospace" style={{ fontSize: 11.5 }}>{ch.phone_number}</div>
                              <div className="text-muted" style={{ fontSize: 11 }}>Quality: {ch.quality_rating || 'GREEN'}</div>
                            </div>
                            <span className={`badge rounded-pill ${isConn ? 'bg-success-subtle text-success' : 'bg-danger-subtle text-danger'}`}>
                              {isConn ? 'Connected' : 'Disconnected'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: AI & CREDITS USAGE */}
        {activeTab === 'ai' && (
          <div className="d-flex flex-column gap-4">
            <div className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0' }}>
              <h6 className="fw-bold mb-1 text-dark">AI Credits Spent by Feature</h6>
              <small className="text-muted d-block mb-3">Feature-wise credit consumption in selected period</small>
              {(aiSum.byFeature || []).length === 0 ? (
                <div className="text-center py-4 text-muted small">No AI credit deductions in this period.</div>
              ) : (
                <div style={{ width: '100%', height: 250 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={aiSum.byFeature}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="feature_key" tick={{ fontSize: 11, fill: '#64748B' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="credits_spent" name="Credits Spent" fill="#00A844" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="uses" name="Total Uses" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="bg-white rounded-4 p-4" style={{ border: '1px solid #E2E8F0' }}>
              <h6 className="fw-bold mb-3 text-dark">Recent AI Credit Transactions</h6>
              {(aiSum.recentTransactions || []).length === 0 ? (
                <div className="text-muted small">No AI credit transactions yet.</div>
              ) : (
                <div className="table-responsive">
                  <table className="table table-hover table-sm align-middle mb-0">
                    <thead className="table-light">
                      <tr>
                        <th>Feature / Note</th>
                        <th className="text-end">Credits</th>
                        <th className="text-end">Balance After</th>
                        <th className="text-end">Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {aiSum.recentTransactions.map((tx) => (
                        <tr key={tx.id}>
                          <td className="small fw-semibold text-dark">{tx.note || tx.feature_key}</td>
                          <td className={`text-end fw-semibold small ${Number(tx.credits_delta) >= 0 ? 'text-success' : 'text-danger'}`}>
                            {Number(tx.credits_delta) >= 0 ? `+${tx.credits_delta}` : tx.credits_delta}
                          </td>
                          <td className="text-end small text-muted">{tx.balance_after}</td>
                          <td className="text-end small text-muted">{tx.created_at ? new Date(tx.created_at).toLocaleString('en-IN') : '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
