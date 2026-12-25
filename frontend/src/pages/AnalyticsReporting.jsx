import React, { useState, useEffect } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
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
const PIE_COLORS = ['#00A844', '#16A34A', '#3B82F6', '#EF4444'];

export default function AnalyticsReporting() {
  const { onToggleSidebar } = useOutletContext() || {};
  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = searchParams.get('tab');
  const [timeRange, setTimeRange] = useState('Last 30 Days');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activeTab, setActiveTab] = useState(urlTab || 'campaigns');

  useEffect(() => {
    if (urlTab && ['campaigns', 'leads', 'automations', 'ai'].includes(urlTab)) {
      setActiveTab(urlTab);
    } else if (!urlTab) {
      setActiveTab('campaigns');
    }
  }, [urlTab]);
  const [campaignSearch, setCampaignSearch] = useState('');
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

  const handleExportCsv = () => {
    const rows = report?.campaigns || [];
    const headers = ['Campaign ID', 'Name', 'Status', 'Recipients', 'Sent', 'Delivered', 'Read', 'Failed', 'Delivery %', 'Read %', 'Created At'];
    const csvLines = [
      headers.join(','),
      ...rows.map((c) => [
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
      ].join(','))
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pragati-ai-analytics-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cs = report?.campaignSummary || {};
  const inbox = report?.inboxSummary || {};
  const contacts = report?.contactsSummary || {};
  const leads = report?.leadsSummary || {};
  const trend = report?.dailyTrend || [];
  const filteredCampaigns = (report?.campaigns || []).filter((c) =>
    !campaignSearch.trim() || String(c.name || '').toLowerCase().includes(campaignSearch.trim().toLowerCase())
  );

  const deliveryBreakdown = [
    { name: 'Delivered', value: Number(cs.delivered || 0) },
    { name: 'Read', value: Number(cs.read || 0) },
    { name: 'Inbound Replies', value: Number(inbox.inboundMessages || 0) },
    { name: 'Failed', value: Number(cs.failed || 0) }
  ].filter((d) => d.value > 0);

  return (
    <div style={{ background: '#F8FAFC', minHeight: '100vh' }}>
      <AiwavoHeader
        title="Analytics & Reporting"
        subtitle="Track WhatsApp delivery rates, campaign ROI, lead conversions, automation performance, and AI credit usage"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="p-4" style={{ maxWidth: 1400, margin: '0 auto' }}>
        {/* Top Controls Bar */}
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
          <div className="d-flex align-items-center gap-3">
            <div
              className="d-flex align-items-center justify-content-center rounded-4 text-white flex-shrink-0"
              style={{
                width: 48,
                height: 48,
                background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))',
                boxShadow: '0 6px 18px rgba(0, 168, 68, 0.24)'
              }}
            >
              <i className="bi bi-bar-chart-line-fill fs-4"></i>
            </div>
            <div>
              <h4 className="fw-bold mb-0" style={{ color: '#0F172A', letterSpacing: '-0.02em' }}>
                Analytics &amp; Reporting
              </h4>
              <p className="text-muted small mb-0">
                Real-time campaign delivery, inbox engagement, lead funnel &amp; automation metrics.
              </p>
            </div>
          </div>

          <div className="d-flex flex-wrap align-items-center gap-2">
            <select
              className="form-select form-select-sm bg-white rounded-3 fw-semibold"
              style={{ width: 155 }}
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value)}
            >
              {TIME_RANGES.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>

            <input
              type="date"
              className="form-control form-control-sm bg-white rounded-3"
              style={{ width: 135 }}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              title="Start Date"
            />
            <input
              type="date"
              className="form-control form-control-sm bg-white rounded-3"
              style={{ width: 135 }}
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
              onClick={handleExportCsv}
              disabled={!report || filteredCampaigns.length === 0}
              className="btn btn-sm border-0 rounded-3 px-3 py-2 fw-semibold text-white d-flex align-items-center gap-2"
              style={{
                background: 'var(--brand-gradient, linear-gradient(135deg, #008A36 0%, #00B248 55%, #00D924 100%))',
                boxShadow: '0 4px 14px rgba(0, 168, 68, 0.24)'
              }}
            >
              <i className="bi bi-download"></i>
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="alert alert-danger border-0 shadow-sm rounded-3 mb-4">{error}</div>
        )}

        {/* KPI Cards Row */}
        <div className="row g-3 mb-4">
          {[
            {
              label: 'Messages Sent',
              value: Number(cs.sent || 0).toLocaleString('en-IN'),
              sub: `${cs.totalCampaigns || 0} campaigns • ${Number(cs.failed || 0)} failed`,
              icon: 'bi-send-fill',
              iconBg: '#ECFDF5',
              iconColor: '#00A844'
            },
            {
              label: 'Delivery Rate',
              value: `${cs.deliveryRate || 0}%`,
              sub: `${Number(cs.delivered || 0).toLocaleString('en-IN')} delivered`,
              icon: 'bi-check2-all',
              iconBg: '#F0FDF4',
              iconColor: '#16A34A'
            },
            {
              label: 'Read Rate',
              value: `${cs.readRate || 0}%`,
              sub: `${Number(cs.read || 0).toLocaleString('en-IN')} messages read`,
              icon: 'bi-eye-fill',
              iconBg: '#EFF6FF',
              iconColor: '#2563EB'
            },
            {
              label: 'Inbound Replies',
              value: Number(inbox.inboundMessages || 0).toLocaleString('en-IN'),
              sub: `${inbox.activeConversations || 0} total conversations`,
              icon: 'bi-chat-dots-fill',
              iconBg: '#ECFDF5',
              iconColor: '#059669'
            },
            {
              label: 'Leads & Contacts',
              value: Number(leads.total || 0).toLocaleString('en-IN'),
              sub: `${leads.callbackRequested || 0} callbacks • +${contacts.newInPeriod || 0} contacts`,
              icon: 'bi-person-lines-fill',
              iconBg: '#FEF3C7',
              iconColor: '#D97706'
            },
            {
              label: 'AI Credits Used',
              value: Number(report?.aiCreditsUsed || 0).toLocaleString('en-IN'),
              sub: `${(report?.channels || []).filter(c => c.status === 'connected' || c.connection_status === 'CONNECTED').length} active WA channels`,
              icon: 'bi-stars',
              iconBg: '#F3E8FF',
              iconColor: '#9333EA'
            }
          ].map((stat, idx) => (
            <div key={idx} className="col-sm-6 col-lg-4 col-xl-2">
              <div
                className="bg-white rounded-4 p-3 h-100 d-flex flex-column justify-content-between"
                style={{ border: '1px solid #E2E8F0', boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)' }}
              >
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <span className="text-muted fw-medium" style={{ fontSize: 12 }}>{stat.label}</span>
                  <div
                    className="rounded-3 d-flex align-items-center justify-content-center"
                    style={{ width: 34, height: 34, background: stat.iconBg, color: stat.iconColor }}
                  >
                    <i className={`bi ${stat.icon}`}></i>
                  </div>
                </div>
                <div className="fw-bold fs-4 lh-sm mb-1" style={{ color: '#0F172A' }}>{stat.value}</div>
                <div className="text-muted text-truncate" style={{ fontSize: 11 }}>{stat.sub}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Charts Row */}
        <div className="row g-4 mb-4">
          <div className="col-12 col-lg-8">
            <div className="bg-white rounded-4 p-4 h-100" style={{ border: '1px solid #E2E8F0', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)' }}>
              <div className="d-flex justify-content-between align-items-center mb-3">
                <div>
                  <h6 className="fw-bold mb-0 text-dark">Message Delivery &amp; Engagement Trend</h6>
                  <small className="text-muted">Daily Sent, Delivered, Read &amp; Inbound Replies</small>
                </div>
              </div>

              {loading ? (
                <div className="text-center py-5 text-muted">
                  <div className="spinner-border spinner-border-sm text-success me-2"></div>
                  Loading chart...
                </div>
              ) : trend.length === 0 ? (
                <div className="text-center py-5 text-muted small">
                  No message activity recorded in this period yet.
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
                        <linearGradient id="gradInbound" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.2} />
                          <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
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
                      <Area type="monotone" dataKey="inbound" name="Inbound Replies" stroke="#3B82F6" fillOpacity={1} fill="url(#gradInbound)" strokeWidth={2} />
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
                <div className="text-center py-5 text-muted small">
                  No delivery data available for this period.
                </div>
              ) : (
                <div style={{ width: '100%', height: 270 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={deliveryBreakdown}
                        cx="50%"
                        cy="45%"
                        innerRadius={55}
                        outerRadius={85}
                        paddingAngle={3}
                        dataKey="value"
                      >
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

        {/* Detailed Reporting Tabs */}
        <div className="bg-white rounded-4 overflow-hidden" style={{ border: '1px solid #E2E8F0', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)' }}>
          <div className="p-3 px-4 border-bottom d-flex flex-wrap justify-content-between align-items-center gap-3">
            <div className="d-flex flex-wrap gap-2">
              {[
                { key: 'campaigns', label: `Campaigns Report (${filteredCampaigns.length})` },
                { key: 'leads', label: `Leads Funnel (${leads.total || 0})` },
                { key: 'automations', label: `Automations & Channels (${(report?.automations || []).length})` },
                { key: 'ai', label: `AI & Credits (${report?.aiCreditsUsed || 0} used)` }
              ].map((t) => {
                const active = activeTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => {
                      setActiveTab(t.key);
                      setSearchParams(t.key === 'campaigns' ? {} : { tab: t.key });
                    }}
                    className="btn btn-sm rounded-pill px-3 fw-semibold"
                    style={{
                      fontSize: 12.5,
                      background: active ? '#ECFDF5' : 'transparent',
                      color: active ? '#00A844' : '#64748B',
                      border: active ? '1px solid #A7F3D0' : '1px solid transparent'
                    }}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {activeTab === 'campaigns' && (
              <div className="input-group input-group-sm" style={{ maxWidth: 260 }}>
                <span className="input-group-text bg-light border-end-0 text-muted rounded-start-3">
                  <i className="bi bi-search"></i>
                </span>
                <input
                  type="text"
                  className="form-control bg-light border-start-0 rounded-end-3"
                  placeholder="Search campaigns..."
                  value={campaignSearch}
                  onChange={(e) => setCampaignSearch(e.target.value)}
                />
              </div>
            )}
          </div>

          {activeTab === 'campaigns' && (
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
                    <tr>
                      <td colSpan="8" className="text-center py-5 text-muted small">
                        No campaigns found in this date range.
                      </td>
                    </tr>
                  ) : (
                    filteredCampaigns.map((c) => (
                      <tr key={c.id}>
                        <td className="ps-4 py-3 fw-semibold text-dark">{c.name}</td>
                        <td className="py-3">
                          <span className="badge bg-success-subtle text-success border border-success-subtle rounded-pill text-capitalize">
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
          )}

          {activeTab === 'leads' && (
            <div className="p-4">
              <div className="row g-4">
                <div className="col-md-6">
                  <h6 className="fw-bold mb-3 text-dark">Leads by Status</h6>
                  {(leads.byStatus || []).length === 0 ? (
                    <div className="text-muted small">No leads captured in this period.</div>
                  ) : (
                    <div className="d-flex flex-column gap-2">
                      {leads.byStatus.map((item) => (
                        <div key={item.label} className="p-3 rounded-3 bg-light border d-flex justify-content-between align-items-center">
                          <span className="fw-semibold text-dark small">{item.label}</span>
                          <span className="badge bg-success rounded-pill px-3 py-1">{item.count}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="col-md-6">
                  <h6 className="fw-bold mb-3 text-dark">Leads by Source</h6>
                  {(leads.bySource || []).length === 0 ? (
                    <div className="text-muted small">No lead sources recorded in this period.</div>
                  ) : (
                    <div className="d-flex flex-column gap-2">
                      {leads.bySource.map((item) => (
                        <div key={item.label} className="p-3 rounded-3 bg-light border d-flex justify-content-between align-items-center">
                          <span className="fw-semibold text-dark small">{item.label}</span>
                          <span className="badge bg-dark rounded-pill px-3 py-1">{item.count}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'automations' && (
            <div className="p-4">
              <div className="row g-4">
                <div className="col-lg-7">
                  <h6 className="fw-bold mb-3 text-dark">Automation Flows Performance</h6>
                  {(report?.automations || []).length === 0 ? (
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
                          {report.automations.map((a) => (
                            <tr key={a.id}>
                              <td className="fw-semibold small">{a.name}</td>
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

                <div className="col-lg-5">
                  <h6 className="fw-bold mb-3 text-dark">WhatsApp Channels Health</h6>
                  {(report?.channels || []).length === 0 ? (
                    <div className="text-muted small">No WhatsApp accounts connected.</div>
                  ) : (
                    <div className="d-flex flex-column gap-2">
                      {report.channels.map((ch) => {
                        const isConn = ch.status === 'connected' || ch.connection_status === 'CONNECTED';
                        return (
                          <div key={ch.id} className="p-3 rounded-3 border bg-light d-flex justify-content-between align-items-center">
                            <div>
                              <div className="fw-bold small text-dark">{ch.display_name || 'WhatsApp Channel'}</div>
                              <div className="text-muted font-monospace" style={{ fontSize: 11.5 }}>{ch.phone_number}</div>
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
          )}

          {activeTab === 'ai' && (
            <div className="p-4">
              <div className="row g-3 mb-4">
                <div className="col-sm-4">
                  <div className="p-3 rounded-3 bg-light border">
                    <div className="text-muted small">Total AI Credits Allotted</div>
                    <div className="fw-bold fs-4 text-dark">{Number(report?.aiSummary?.totalCredits || 0).toLocaleString('en-IN')}</div>
                  </div>
                </div>
                <div className="col-sm-4">
                  <div className="p-3 rounded-3 bg-light border">
                    <div className="text-muted small">Credits Used (All Time / Period)</div>
                    <div className="fw-bold fs-4 text-warning">{Number(report?.aiSummary?.usedCredits || 0).toLocaleString('en-IN')} <span className="fs-6 text-muted">({Number(report?.aiSummary?.periodUsed || 0)} in period)</span></div>
                  </div>
                </div>
                <div className="col-sm-4">
                  <div className="p-3 rounded-3 bg-light border">
                    <div className="text-muted small">Remaining AI Credits</div>
                    <div className="fw-bold fs-4 text-success">{Number(report?.aiSummary?.remainingCredits || 0).toLocaleString('en-IN')}</div>
                  </div>
                </div>
              </div>

              <div className="row g-4">
                <div className="col-lg-5">
                  <h6 className="fw-bold mb-3 text-dark">Usage by AI Feature</h6>
                  {(report?.aiSummary?.byFeature || []).length === 0 ? (
                    <div className="text-muted small">No AI credit deductions in this period.</div>
                  ) : (
                    <div className="d-flex flex-column gap-2">
                      {report.aiSummary.byFeature.map((f) => (
                        <div key={f.feature_key} className="p-3 rounded-3 bg-light border d-flex justify-content-between align-items-center">
                          <div>
                            <div className="fw-semibold small text-dark">{f.feature_key}</div>
                            <div className="text-muted" style={{ fontSize: 11.5 }}>{f.uses} runs</div>
                          </div>
                          <span className="badge bg-success-subtle text-success border border-success-subtle rounded-pill px-3 py-1">
                            -{f.credits_spent} credits
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="col-lg-7">
                  <h6 className="fw-bold mb-3 text-dark">Recent AI Credit Transactions</h6>
                  {(report?.aiSummary?.recentTransactions || []).length === 0 ? (
                    <div className="text-muted small">No AI credit transactions yet.</div>
                  ) : (
                    <div className="table-responsive">
                      <table className="table table-sm align-middle mb-0">
                        <thead className="table-light">
                          <tr>
                            <th>Feature / Note</th>
                            <th className="text-end">Delta</th>
                            <th className="text-end">Balance</th>
                            <th className="text-end">Date</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.aiSummary.recentTransactions.map((tx) => (
                            <tr key={tx.id}>
                              <td className="small">{tx.note || tx.feature_key}</td>
                              <td className={`text-end fw-semibold small ${Number(tx.credits_delta) >= 0 ? 'text-success' : 'text-danger'}`}>
                                {Number(tx.credits_delta) >= 0 ? `+${tx.credits_delta}` : tx.credits_delta}
                              </td>
                              <td className="text-end small text-muted">{tx.balance_after}</td>
                              <td className="text-end small text-muted">{tx.created_at ? new Date(tx.created_at).toLocaleDateString('en-IN') : '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
