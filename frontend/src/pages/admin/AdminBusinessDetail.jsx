import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { decodeId } from '../../utils/idHash';
import { formatMessagingTier } from '../../utils/whatsappFormat';
import api from '../../services/api';

const PLATFORM_MODULES = [
  { key: 'inbox', label: 'WhatsApp Inbox', icon: 'bi-chat-dots' },
  { key: 'whatsapp', label: 'Connected Numbers & Profile', icon: 'bi-whatsapp' },
  { key: 'templates', label: 'Templates', icon: 'bi-file-earmark-text' },
  { key: 'automations', label: 'Automations & Products', icon: 'bi-diagram-3' },
  { key: 'auto_replies', label: 'Auto-Replies & Bot', icon: 'bi-robot' },
  { key: 'ai_assistant', label: 'AI Copywriter', icon: 'bi-stars' },
  { key: 'ai_agents', label: 'AI Agent Builder', icon: 'bi-shield-lock' },
  { key: 'leads', label: 'Lead Manager', icon: 'bi-person-lines-fill' },
  { key: 'contacts', label: 'Contacts & Groups', icon: 'bi-people' },
  { key: 'campaigns', label: 'Campaigns & Broadcast', icon: 'bi-send' },
  { key: 'analytics', label: 'Analytics & Logs', icon: 'bi-bar-chart' },
  { key: 'team', label: 'Team & Billing', icon: 'bi-credit-card' }
];

export default function AdminBusinessDetail() {
  const { id: rawId } = useParams();
  const id = decodeId(rawId);
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'numbers' | 'billing' | 'team' | 'logs'
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Modal States
  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState({
    name: '',
    timezone: 'Asia/Kolkata',
    status: 'active',
    allowedNumbersInput: ''
  });
  const [updatingBiz, setUpdatingBiz] = useState(false);

  const [showPlanModal, setShowPlanModal] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [updatingPlan, setUpdatingPlan] = useState(false);

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [resettingPass, setResettingPass] = useState(false);

  // Number Matrix Pre-Approval & Limit Controls
  const [newAllowedNumber, setNewAllowedNumber] = useState('');
  const [savingAllowedNumbers, setSavingAllowedNumbers] = useState(false);
  const [maxNumbersInput, setMaxNumbersInput] = useState('');
  const [enforceMatrix, setEnforceMatrix] = useState(true);
  const [allowConnect, setAllowConnect] = useState(true);
  const [allowMultiAppScan, setAllowMultiAppScan] = useState(true);
  const [savingNumberPolicy, setSavingNumberPolicy] = useState(false);

  // Module Allotment Matrix
  const [allowedModules, setAllowedModules] = useState(null); // null = all enabled
  const [savingModules, setSavingModules] = useState(false);

  // AI Credits Allocation
  const [aiCredits, setAiCredits] = useState({ total_credits: 0, used_credits: 0, remaining_credits: 0, transactions: [] });
  const [creditAddInput, setCreditAddInput] = useState('');
  const [creditTotalInput, setCreditTotalInput] = useState('');
  const [creditNoteInput, setCreditNoteInput] = useState('');
  const [savingCredits, setSavingCredits] = useState(false);

  const fetchTenantDetail = async () => {
    try {
      setLoading(true);
      const [resDetail, resPlans, resCredits] = await Promise.all([
        api.get(`/admin/businesses/${id}`),
        api.get('/admin/billing/plans').catch(() => ({ data: { data: [] } })),
        api.get(`/admin/businesses/${id}/ai-credits`).catch(() => ({ data: { data: null } }))
      ]);

      if (resDetail.data?.success) {
        setData(resDetail.data.data);
        const b = resDetail.data.data.business;
        setEditForm({
          name: b.name || '',
          timezone: b.timezone || 'Asia/Kolkata',
          status: b.status || 'active',
          allowedNumbersInput: Array.isArray(b.allowed_phone_numbers) ? b.allowed_phone_numbers.join(', ') : ''
        });
        setMaxNumbersInput(b.max_whatsapp_numbers !== null && b.max_whatsapp_numbers !== undefined ? String(b.max_whatsapp_numbers) : '');
        setEnforceMatrix(b.enforce_number_matrix === undefined || b.enforce_number_matrix === null ? true : Boolean(b.enforce_number_matrix));
        setAllowConnect(b.allow_whatsapp_connect === undefined || b.allow_whatsapp_connect === null ? true : Boolean(b.allow_whatsapp_connect));
        setAllowMultiAppScan(b.allow_multi_app_scan === undefined || b.allow_multi_app_scan === null ? true : Boolean(b.allow_multi_app_scan));
        setAllowedModules(Array.isArray(b.allowed_modules) ? b.allowed_modules : null);
      }
      if (resPlans.data?.success) {
        setPlans(resPlans.data.data);
      }
      if (resCredits.data?.success && resCredits.data?.data) {
        setAiCredits(resCredits.data.data);
        setCreditTotalInput(String(resCredits.data.data.total_credits ?? 0));
      }
    } catch (err) {
      console.error('Failed to load business details:', err);
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || 'Failed to load business governance details.'
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (id) {
      fetchTenantDetail();
    }
  }, [id]);

  // Governance Actions
  const effectiveModules = allowedModules === null ? PLATFORM_MODULES.map(m => m.key) : allowedModules;

  const handleToggleModule = (modKey) => {
    const base = allowedModules === null ? PLATFORM_MODULES.map(m => m.key) : [...allowedModules];
    const next = base.includes(modKey) ? base.filter(k => k !== modKey) : [...base, modKey];
    setAllowedModules(next);
  };

  const handleSaveModules = async (overrideList = undefined) => {
    try {
      setSavingModules(true);
      const payloadList = overrideList !== undefined ? overrideList : allowedModules;
      const res = await api.patch(`/admin/businesses/${id}`, {
        allowed_modules: payloadList
      });
      if (res.data?.success) {
        setData(res.data.data);
        const savedMods = res.data.data?.business?.allowed_modules;
        setAllowedModules(Array.isArray(savedMods) ? savedMods : null);
        setFeedback({
          type: 'success',
          text: payloadList === null
            ? 'All platform modules enabled for this business!'
            : `Module allotment saved (${payloadList.length} module(s) active).`
        });
      }
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.message || 'Failed to save module allotment.' });
    } finally {
      setSavingModules(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!data?.business) return;
    const current = data.business.status;
    const target = current === 'active' ? 'suspended' : 'active';
    if (!window.confirm(`Are you sure you want to change status of "${data.business.name}" to "${target.toUpperCase()}"?`)) {
      return;
    }

    try {
      await api.patch(`/admin/businesses/${id}/status`, { status: target });
      setFeedback({
        type: 'success',
        text: `Business status successfully updated to ${target.toUpperCase()}`
      });
      await fetchTenantDetail();
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || 'Failed to update business status.'
      });
    }
  };

  const handleSaveGovernance = async (e) => {
    e.preventDefault();
    setUpdatingBiz(true);
    setFeedback({ type: '', text: '' });
    try {
      const allowedArr = editForm.allowedNumbersInput
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);

      await api.patch(`/admin/businesses/${id}`, {
        name: editForm.name,
        timezone: editForm.timezone,
        status: editForm.status,
        allowed_phone_numbers: allowedArr
      });

      setFeedback({
        type: 'success',
        text: 'Business governance profile updated successfully!'
      });
      setShowEditModal(false);
      await fetchTenantDetail();
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || 'Failed to update business profile.'
      });
    } finally {
      setUpdatingBiz(false);
    }
  };

  const handleAddAllowedNumber = async (e) => {
    if (e) e.preventDefault();
    const cleanNum = newAllowedNumber.trim();
    if (!cleanNum) return;

    try {
      setSavingAllowedNumbers(true);
      const currentList = Array.isArray(data?.business?.allowed_phone_numbers)
        ? [...data.business.allowed_phone_numbers]
        : [];
      if (!currentList.includes(cleanNum)) {
        currentList.push(cleanNum);
      }

      const res = await api.patch(`/admin/businesses/${id}/allowed-numbers`, {
        allowedNumbers: currentList
      });

      if (res.data?.success) {
        setFeedback({
          type: 'success',
          text: `Number ${cleanNum} added to Number Matrix for 1-Click Discovery!`
        });
        setNewAllowedNumber('');
        await fetchTenantDetail();
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || 'Failed to add number to Number Matrix.'
      });
    } finally {
      setSavingAllowedNumbers(false);
    }
  };

  const handleRemoveAllowedNumber = async (numToRemove) => {
    try {
      setSavingAllowedNumbers(true);
      const currentList = (data?.business?.allowed_phone_numbers || []).filter((n) => n !== numToRemove);
      const res = await api.patch(`/admin/businesses/${id}/allowed-numbers`, {
        allowedNumbers: currentList
      });

      if (res.data?.success) {
        setFeedback({
          type: 'success',
          text: `Removed ${numToRemove} from Number Matrix.`
        });
        await fetchTenantDetail();
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || 'Failed to remove number from Number Matrix.'
      });
    } finally {
      setSavingAllowedNumbers(false);
    }
  };

  const handleToggleNumberMatrix = async () => {
    const nextVal = !enforceMatrix;
    try {
      setSavingNumberPolicy(true);
      await api.patch(`/admin/businesses/${id}`, {
        enforce_number_matrix: nextVal
      });
      setEnforceMatrix(nextVal);
      setFeedback({
        type: 'success',
        text: nextVal
          ? 'Number Matrix ON: Only pre-approved numbers can be connected by this business.'
          : 'Number Matrix OFF: This business can connect any verified WhatsApp number up to its max limit.'
      });
      await fetchTenantDetail();
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || 'Failed to update Number Matrix setting.'
      });
    } finally {
      setSavingNumberPolicy(false);
    }
  };

  const handleToggleAllowConnect = async () => {
    const nextVal = !allowConnect;
    try {
      setSavingNumberPolicy(true);
      await api.patch(`/admin/businesses/${id}`, {
        allow_whatsapp_connect: nextVal
      });
      setAllowConnect(nextVal);
      setFeedback({
        type: 'success',
        text: nextVal
          ? 'Client Connect ON: Business Owner can now see WhatsApp connection options.'
          : 'Client Connect OFF: WhatsApp connection options hidden from Business Owner.'
      });
      await fetchTenantDetail();
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || 'Failed to update client connect permission.'
      });
    } finally {
      setSavingNumberPolicy(false);
    }
  };

  const handleToggleMultiAppScan = async () => {
    const nextVal = !allowMultiAppScan;
    try {
      setSavingNumberPolicy(true);
      await api.patch(`/admin/businesses/${id}`, {
        allow_multi_app_scan: nextVal
      });
      setAllowMultiAppScan(nextVal);
      setFeedback({
        type: 'success',
        text: nextVal
          ? '1-Click Multi-App Scan ON: Business Owner can see 1-Click Multi-App Scan.'
          : '1-Click Multi-App Scan OFF: Hidden from Business Owner.'
      });
      await fetchTenantDetail();
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || 'Failed to update 1-Click Multi-App Scan setting.'
      });
    } finally {
      setSavingNumberPolicy(false);
    }
  };

  const handleSaveMaxNumbers = async (e, resetToDefault = false) => {
    if (e) e.preventDefault();
    try {
      setSavingNumberPolicy(true);
      const val = resetToDefault || !String(maxNumbersInput).trim()
        ? null
        : Math.max(1, parseInt(maxNumbersInput, 10) || 1);
      await api.patch(`/admin/businesses/${id}`, {
        max_whatsapp_numbers: val
      });
      setFeedback({
        type: 'success',
        text: val === null
          ? 'WhatsApp number limit reset to Subscription Plan default.'
          : `Max WhatsApp numbers limit set to ${val} for this business.`
      });
      await fetchTenantDetail();
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || 'Failed to update max WhatsApp numbers limit.'
      });
    } finally {
      setSavingNumberPolicy(false);
    }
  };

  const handleChangePlan = async (e) => {
    e.preventDefault();
    if (!selectedPlanId) return;
    setUpdatingPlan(true);
    setFeedback({ type: '', text: '' });
    try {
      await api.patch(`/admin/billing/tenants/${id}/plan`, {
        planId: Number(selectedPlanId),
        plan_id: Number(selectedPlanId)
      });
      setFeedback({
        type: 'success',
        text: 'Subscription plan updated successfully for this tenant!'
      });
      setShowPlanModal(false);
      await fetchTenantDetail();
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || 'Failed to update tenant subscription plan.'
      });
    } finally {
      setUpdatingPlan(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 6) {
      setFeedback({ type: 'danger', text: 'Password must be at least 6 characters.' });
      return;
    }
    setResettingPass(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.post(`/admin/businesses/${id}/reset-owner-password`, {
        password: newPassword
      });
      setFeedback({
        type: 'success',
        text: res.data?.message || 'Owner password reset successfully!'
      });
      setShowPasswordModal(false);
      setNewPassword('');
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || 'Failed to reset owner password.'
      });
    } finally {
      setResettingPass(false);
    }
  };

  const handleToggleAccountAdminStatus = async (accId, currentStatus) => {
    const nextStatus = currentStatus === 'ACTIVE' ? 'DEACTIVE' : 'ACTIVE';
    try {
      await api.patch(`/admin/whatsapp-accounts/${accId}/admin-status`, {
        adminStatus: nextStatus
      });
      setFeedback({
        type: 'success',
        text: `WhatsApp number status changed to ${nextStatus}`
      });
      await fetchTenantDetail();
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: 'Failed to update WhatsApp account status'
      });
    }
  };

  if (loading) {
    return (
      <div className="tenant-detail-wrapper d-flex align-items-center justify-content-center">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Loading Tenant Governance...</span>
        </div>
      </div>
    );
  }

  if (!data?.business) {
    return (
      <div className="tenant-detail-wrapper">
        <div className="alert alert-danger shadow-sm">
          <h5>Business Tenant Not Found</h5>
          <p className="mb-0">The requested business tenant ID does not exist or has been removed.</p>
          <button className="btn btn-outline-danger btn-sm mt-3" onClick={() => navigate('/admin/tenants')}>
            ← Back to Businesses & Owners
          </button>
        </div>
      </div>
    );
  }

  const { business, owner, users, subscription, whatsappAccounts, metrics, auditLogs } = data;
  const isSuspended = business.status === 'suspended';

  // Quota Calculations
  const maxMsgs = Number(subscription?.max_messages_per_month || 10000);
  const sentMsgs = Number(metrics?.totalMessagesSent || 0);
  const msgPercent = maxMsgs > 0 ? Math.min(100, Math.round((sentMsgs / maxMsgs) * 100)) : 0;

  const maxContacts = Number(subscription?.max_contacts || 2500);
  const totalContacts = Number(metrics?.contactsCount || 0);
  const contactPercent = maxContacts > 0 ? Math.min(100, Math.round((totalContacts / maxContacts) * 100)) : 0;

  const maxMembers = Number(subscription?.max_team_members || 5);
  const totalMembers = Number(users?.length || 1);
  const memberPercent = maxMembers > 0 ? Math.min(100, Math.round((totalMembers / maxMembers) * 100)) : 0;

  return (
    <div className="tenant-detail-wrapper">
      {/* Sticky Header with Breadcrumb & Actions */}
      <header className="tenant-detail-header">
        <div className="tenant-breadcrumb-bar">
          <span className="tenant-breadcrumb-link" onClick={() => navigate('/admin/tenants')}>
            <i className="bi bi-chevron-left"></i>
            <span>Businesses & Owners</span>
          </span>
          <span>/</span>
          <span className="text-dark fw-semibold">{business.name}</span>
        </div>

        <div className="tenant-header-main">
          <div className="tenant-header-title-box">
            <h1 className="tenant-title">{business.name}</h1>
            <span className="tenant-slug-badge">ID #{business.id} • {business.slug}</span>
            <span className={`tenant-status-badge ${isSuspended ? 'tenant-status-badge-suspended' : 'tenant-status-badge-active'}`}>
              <i className={`bi ${isSuspended ? 'bi-x-circle-fill' : 'bi-check-circle-fill'}`}></i>
              {business.status}
            </span>
            <span className="tenant-plan-pill">
              <i className="bi bi-award-fill me-1"></i>
              {subscription?.plan_name || 'No Active Plan'}
            </span>
          </div>

          <div className="tenant-header-actions">
            <button
              className="tenant-btn tenant-btn-secondary"
              onClick={() => setShowEditModal(true)}
              title="Edit Profile & Allowed Numbers"
            >
              <i className="bi bi-pencil-square"></i>
              <span>Edit Profile</span>
            </button>

            <button
              className="tenant-btn tenant-btn-secondary"
              onClick={() => {
                setSelectedPlanId(subscription?.plan_id || '');
                setShowPlanModal(true);
              }}
              title="Change Plan Tier"
            >
              <i className="bi bi-arrow-left-right"></i>
              <span>Change Plan</span>
            </button>

            <button
              className="tenant-btn tenant-btn-secondary"
              onClick={() => setShowPasswordModal(true)}
              title="Reset Owner Password"
            >
              <i className="bi bi-key-fill text-warning"></i>
              <span>Reset Owner Pass</span>
            </button>

            <button
              className={`tenant-btn ${isSuspended ? 'tenant-btn-success' : 'tenant-btn-danger'}`}
              onClick={handleToggleStatus}
              title={isSuspended ? 'Activate Business Access' : 'Suspend All Business Operations'}
            >
              <i className={`bi ${isSuspended ? 'bi-play-circle-fill' : 'bi-pause-circle-fill'}`}></i>
              <span>{isSuspended ? 'Activate Business' : 'Suspend Business'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Alert Feedback */}
      {feedback.text && (
        <div className={`alert alert-${feedback.type} alert-dismissible fade show mb-4 shadow-sm admin-feedback-banner`} role="alert">
          {feedback.text}
          <button type="button" className="btn-close" onClick={() => setFeedback({ type: '', text: '' })}></button>
        </div>
      )}

      {/* Top 6 KPI Metric Summary Row (Strict Single Line) */}
      <section className="tenant-kpi-grid">
        {/* KPI 1: WhatsApp Channels */}
        <div className="tenant-kpi-card">
          <div className="tenant-kpi-icon admin-kpi-icon-blue">
            <i className="bi bi-telephone-fill"></i>
          </div>
          <div className="tenant-kpi-info">
            <span className="tenant-kpi-label">WhatsApp Numbers</span>
            <span className="tenant-kpi-value">{whatsappAccounts.length}</span>
            <span className="tenant-kpi-sub">
              {whatsappAccounts.filter(a => a.admin_status === 'ACTIVE').length} Active / {whatsappAccounts.length} Total
            </span>
          </div>
        </div>

        {/* KPI 2: Messages Quota */}
        <div className="tenant-kpi-card">
          <div className="tenant-kpi-icon admin-kpi-icon-purple">
            <i className="bi bi-send-fill"></i>
          </div>
          <div className="tenant-kpi-info">
            <span className="tenant-kpi-label">Monthly Messages</span>
            <span className="tenant-kpi-value">{sentMsgs.toLocaleString()}</span>
            <span className="tenant-kpi-sub">
              Limit: {maxMsgs.toLocaleString()} ({msgPercent}%)
            </span>
          </div>
        </div>

        {/* KPI 3: Audience Contacts */}
        <div className="tenant-kpi-card">
          <div className="tenant-kpi-icon admin-kpi-icon-green">
            <i className="bi bi-person-lines-fill"></i>
          </div>
          <div className="tenant-kpi-info">
            <span className="tenant-kpi-label">Audience Contacts</span>
            <span className="tenant-kpi-value">{totalContacts.toLocaleString()}</span>
            <span className="tenant-kpi-sub">
              Limit: {maxContacts.toLocaleString()} ({contactPercent}%)
            </span>
          </div>
        </div>

        {/* KPI 4: Team Members */}
        <div className="tenant-kpi-card">
          <div className="tenant-kpi-icon admin-kpi-icon-mint">
            <i className="bi bi-people-fill"></i>
          </div>
          <div className="tenant-kpi-info">
            <span className="tenant-kpi-label">Team Members</span>
            <span className="tenant-kpi-value">{totalMembers}</span>
            <span className="tenant-kpi-sub">
              Limit: {maxMembers} Seats ({memberPercent}%)
            </span>
          </div>
        </div>

        {/* KPI 5: Monthly Revenue */}
        <div className="tenant-kpi-card">
          <div className="tenant-kpi-icon admin-kpi-icon-amber">
            <i className="bi bi-coin"></i>
          </div>
          <div className="tenant-kpi-info">
            <span className="tenant-kpi-label">Monthly Billing</span>
            <span className="tenant-kpi-value">₹{Number(subscription?.monthly_price || 0).toLocaleString('en-IN')}</span>
            <span className="tenant-kpi-sub">
              Status: {subscription?.status || 'active'}
            </span>
          </div>
        </div>

        {/* KPI 6: Campaigns Launched */}
        <div className="tenant-kpi-card">
          <div className="tenant-kpi-icon admin-kpi-icon-violet">
            <i className="bi bi-megaphone-fill"></i>
          </div>
          <div className="tenant-kpi-info">
            <span className="tenant-kpi-label">Campaigns Total</span>
            <span className="tenant-kpi-value">{metrics.campaignsCount}</span>
            <span className="tenant-kpi-sub">
              Delivered: {metrics.totalMessagesDelivered} msgs
            </span>
          </div>
        </div>
      </section>

      {/* Governance Tabs Bar */}
      <nav className="tenant-tabs-bar">
        <button
          className={`tenant-tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
          onClick={() => setActiveTab('overview')}
        >
          <i className="bi bi-speedometer2"></i>
          <span>Overview & Quotas</span>
        </button>

        <button
          className={`tenant-tab-btn ${activeTab === 'numbers' ? 'active' : ''}`}
          onClick={() => setActiveTab('numbers')}
        >
          <i className="bi bi-whatsapp"></i>
          <span>WhatsApp Phone Numbers</span>
          <span className="tenant-tab-count">{whatsappAccounts.length}</span>
        </button>

        <button
          className={`tenant-tab-btn ${activeTab === 'billing' ? 'active' : ''}`}
          onClick={() => setActiveTab('billing')}
        >
          <i className="bi bi-credit-card-2-front"></i>
          <span>Subscription & Billing</span>
        </button>

        <button
          className={`tenant-tab-btn ${activeTab === 'team' ? 'active' : ''}`}
          onClick={() => setActiveTab('team')}
        >
          <i className="bi bi-people"></i>
          <span>Team & Users</span>
          <span className="tenant-tab-count">{users.length}</span>
        </button>

        <button
          className={`tenant-tab-btn ${activeTab === 'logs' ? 'active' : ''}`}
          onClick={() => setActiveTab('logs')}
        >
          <i className="bi bi-shield-check"></i>
          <span>Business Audit Logs</span>
          <span className="tenant-tab-count">{auditLogs.length}</span>
        </button>
      </nav>

      {/* Tab 1: Overview & Quotas */}
      {activeTab === 'overview' && (
        <div className="row g-4">
          {/* Left Column: Business Identity & Primary Owner */}
          <div className="col-12 col-lg-7">
            <div className="tenant-card">
              <div className="tenant-card-header">
                <h2 className="tenant-card-title">
                  <i className="bi bi-building-check admin-icon-purple"></i>
                  <span>Business Identity & Platform Information</span>
                </h2>
              </div>

              <div className="tenant-info-grid mb-4">
                <div className="tenant-info-item">
                  <span className="tenant-info-label">Business Name</span>
                  <span className="tenant-info-value">{business.name}</span>
                </div>
                <div className="tenant-info-item">
                  <span className="tenant-info-label">Business Slug / Identifier</span>
                  <span className="tenant-info-value font-monospace">{business.slug}</span>
                </div>
                <div className="tenant-info-item">
                  <span className="tenant-info-label">Database ID</span>
                  <span className="tenant-info-value">#{business.id}</span>
                </div>
                <div className="tenant-info-item">
                  <span className="tenant-info-label">Timezone</span>
                  <span className="tenant-info-value">{business.timezone || 'Asia/Kolkata'}</span>
                </div>
                <div className="tenant-info-item">
                  <span className="tenant-info-label">Business Status</span>
                  <span className="tenant-info-value">
                    <span className={`tenant-status-badge ${isSuspended ? 'tenant-status-badge-suspended' : 'tenant-status-badge-active'}`}>
                      {business.status}
                    </span>
                  </span>
                </div>
                <div className="tenant-info-item">
                  <span className="tenant-info-label">Registration Date</span>
                  <span className="tenant-info-value">{new Date(business.created_at).toLocaleString()}</span>
                </div>
              </div>

              {/* Owner Profile Box */}
              <div className="p-3 bg-light rounded-3 border">
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <div className="d-flex align-items-center gap-2">
                    <i className="bi bi-person-badge-fill text-primary fs-5"></i>
                    <div>
                      <div className="fw-semibold text-dark">Business Owner Account</div>
                      <small className="text-muted">Primary administrator with business management privileges</small>
                    </div>
                  </div>
                  <button
                    className="btn btn-outline-primary btn-sm"
                    onClick={() => setShowPasswordModal(true)}
                  >
                    Reset Password
                  </button>
                </div>
                <div className="row g-3 mt-1">
                  <div className="col-sm-6">
                    <span className="text-muted small d-block">Owner Full Name</span>
                    <span className="fw-medium text-dark">{owner?.name || 'N/A'}</span>
                  </div>
                  <div className="col-sm-6">
                    <span className="text-muted small d-block">Owner Login Email</span>
                    <span className="fw-medium text-dark">{owner?.email || 'N/A'}</span>
                  </div>
                </div>
              </div>

              {/* WhatsApp Number Limit & Number Matrix Governance */}
              <div className="mt-4 p-3 rounded-3 border bg-light">
                <div className="d-flex align-items-center justify-content-between gap-3 mb-3 pb-3 border-bottom">
                  <div>
                    <div className="fw-bold text-dark small">Allow Business Owner to Connect Numbers</div>
                    <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                      {allowConnect
                        ? 'ON — Business Owner sees 1-Click Scan / Connect buttons on WhatsApp Accounts page.'
                        : 'OFF — Connection buttons are hidden from Business Owner.'}
                    </div>
                  </div>
                  <div className="form-check form-switch m-0">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      role="switch"
                      id="overviewAllowConnectToggle"
                      style={{ width: '2.6rem', height: '1.35rem', cursor: 'pointer' }}
                      checked={allowConnect}
                      disabled={savingNumberPolicy}
                      onChange={handleToggleAllowConnect}
                    />
                  </div>
                </div>

                <div className="d-flex align-items-center justify-content-between gap-3 mb-3 pb-3 border-bottom">
                  <div>
                    <div className="fw-bold text-dark small">Show "1-Click Multi-App Scan" to Business Owner</div>
                    <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                      {allowMultiAppScan
                        ? 'ON — 1-Click Multi-App Scan button is visible to this Business Owner.'
                        : 'OFF — 1-Click Multi-App Scan button is hidden for this client.'}
                    </div>
                  </div>
                  <div className="form-check form-switch m-0">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      role="switch"
                      id="overviewMultiAppScanToggle"
                      style={{ width: '2.6rem', height: '1.35rem', cursor: 'pointer' }}
                      checked={allowMultiAppScan}
                      disabled={savingNumberPolicy}
                      onChange={handleToggleMultiAppScan}
                    />
                  </div>
                </div>

                <div className="d-flex align-items-center justify-content-between gap-3 mb-3 pb-3 border-bottom">
                  <div>
                    <div className="fw-bold text-dark small">Number Matrix Restriction</div>
                    <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                      {enforceMatrix
                        ? 'ON — Client can only connect pre-approved numbers listed below.'
                        : 'OFF — Client can connect any verified number up to their max limit.'}
                    </div>
                  </div>
                  <div className="form-check form-switch m-0">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      role="switch"
                      id="overviewMatrixToggle"
                      style={{ width: '2.6rem', height: '1.35rem', cursor: 'pointer' }}
                      checked={enforceMatrix}
                      disabled={savingNumberPolicy}
                      onChange={handleToggleNumberMatrix}
                    />
                  </div>
                </div>

                <form className="d-flex align-items-end gap-2 flex-wrap" onSubmit={(e) => handleSaveMaxNumbers(e, false)}>
                  <div className="flex-grow-1" style={{ minWidth: '180px' }}>
                    <label className="tenant-info-label d-block mb-1">
                      Max WhatsApp Numbers Allowed
                    </label>
                    <input
                      type="number"
                      min="1"
                      className="form-control form-control-sm"
                      placeholder={`Plan default (${subscription?.max_whatsapp_numbers || 1})`}
                      value={maxNumbersInput}
                      onChange={(e) => setMaxNumbersInput(e.target.value)}
                      disabled={savingNumberPolicy}
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm text-nowrap"
                    disabled={savingNumberPolicy}
                  >
                    {savingNumberPolicy ? 'Saving...' : 'Save Limit'}
                  </button>
                  {maxNumbersInput !== '' && (
                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-sm text-nowrap"
                      disabled={savingNumberPolicy}
                      onClick={() => handleSaveMaxNumbers(null, true)}
                    >
                      Plan Default
                    </button>
                  )}
                </form>
              </div>

              {/* Module Allotment Matrix */}
              <div className="p-3 bg-light rounded-3 border mt-3">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                  <div>
                    <div className="fw-bold text-dark small">Module Allotment Matrix</div>
                    <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                      Control which modules this business &amp; its users can access ({effectiveModules.length} / {PLATFORM_MODULES.length} active).
                    </div>
                  </div>
                  <div className="d-flex gap-2">
                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-sm"
                      disabled={savingModules}
                      onClick={() => {
                        setAllowedModules(null);
                        handleSaveModules(null);
                      }}
                    >
                      Enable All
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={savingModules}
                      onClick={() => handleSaveModules()}
                    >
                      {savingModules ? 'Saving...' : 'Save Modules'}
                    </button>
                  </div>
                </div>

                <div className="row g-2">
                  {PLATFORM_MODULES.map((mod) => {
                    const checked = effectiveModules.includes(mod.key);
                    return (
                      <div key={mod.key} className="col-md-6 col-xl-4">
                        <label
                          className="d-flex align-items-center justify-content-between gap-2 p-2 px-3 bg-white rounded-3 border m-0"
                          style={{ cursor: 'pointer', borderColor: checked ? '#93C5FD' : '#E2E8F0' }}
                        >
                          <div className="d-flex align-items-center gap-2 min-w-0">
                            <i className={`bi ${mod.icon} ${checked ? 'text-primary' : 'text-muted'}`}></i>
                            <span className="small fw-semibold text-dark text-truncate">{mod.label}</span>
                          </div>
                          <div className="form-check form-switch m-0">
                            <input
                              type="checkbox"
                              className="form-check-input m-0"
                              style={{ cursor: 'pointer' }}
                              checked={checked}
                              disabled={savingModules}
                              onChange={() => handleToggleModule(mod.key)}
                            />
                          </div>
                        </label>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* AI Credits Allocation */}
              <div className="mt-4 pt-3 border-top">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                  <div>
                    <span className="tenant-info-label d-block">AI Credits Allotment</span>
                    <small className="text-muted">Manage client AI credit balance used across AI Agent Builder, Copywriter &amp; Support Assistant.</small>
                  </div>
                  <div className="d-flex flex-wrap gap-2">
                    <span className="badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-1">
                      Total: {Number(aiCredits.total_credits || 0).toLocaleString()}
                    </span>
                    <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle px-2 py-1">
                      Used: {Number(aiCredits.used_credits || 0).toLocaleString()}
                    </span>
                    <span className="badge bg-success-subtle text-success border border-success-subtle px-2 py-1">
                      Remaining: {Number(aiCredits.remaining_credits || 0).toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="row g-2 align-items-end mb-2">
                  <div className="col-md-3">
                    <label className="form-label small mb-1 text-muted">Add Credits (+)</label>
                    <div className="input-group input-group-sm">
                      <input
                        type="number"
                        min="1"
                        className="form-control"
                        placeholder="e.g. 500"
                        value={creditAddInput}
                        onChange={(e) => setCreditAddInput(e.target.value)}
                        disabled={savingCredits}
                      />
                      <button
                        type="button"
                        className="btn btn-success"
                        disabled={savingCredits || !Number(creditAddInput)}
                        onClick={async () => {
                          try {
                            setSavingCredits(true);
                            const res = await api.post(`/admin/businesses/${id}/ai-credits`, {
                              addCredits: Number(creditAddInput),
                              note: creditNoteInput || 'Top-up by Super Admin'
                            });
                            if (res.data?.success && res.data?.data) {
                              setAiCredits(res.data.data);
                              setCreditTotalInput(String(res.data.data.total_credits ?? 0));
                              setCreditAddInput('');
                              setCreditNoteInput('');
                              setFeedback({ type: 'success', text: 'AI Credits added successfully.' });
                            }
                          } catch (err) {
                            setFeedback({ type: 'danger', text: err.response?.data?.message || 'Failed to add AI Credits.' });
                          } finally {
                            setSavingCredits(false);
                          }
                        }}
                      >
                        {savingCredits ? '...' : 'Add'}
                      </button>
                    </div>
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small mb-1 text-muted">Set Total Credits</label>
                    <div className="input-group input-group-sm">
                      <input
                        type="number"
                        min="0"
                        className="form-control"
                        placeholder="e.g. 1000"
                        value={creditTotalInput}
                        onChange={(e) => setCreditTotalInput(e.target.value)}
                        disabled={savingCredits}
                      />
                      <button
                        type="button"
                        className="btn btn-outline-primary"
                        disabled={savingCredits || creditTotalInput === ''}
                        onClick={async () => {
                          try {
                            setSavingCredits(true);
                            const res = await api.post(`/admin/businesses/${id}/ai-credits`, {
                              totalCredits: Number(creditTotalInput),
                              note: creditNoteInput || 'Total quota set by Super Admin'
                            });
                            if (res.data?.success && res.data?.data) {
                              setAiCredits(res.data.data);
                              setCreditTotalInput(String(res.data.data.total_credits ?? 0));
                              setCreditNoteInput('');
                              setFeedback({ type: 'success', text: 'AI Credits total updated.' });
                            }
                          } catch (err) {
                            setFeedback({ type: 'danger', text: err.response?.data?.message || 'Failed to update AI Credits.' });
                          } finally {
                            setSavingCredits(false);
                          }
                        }}
                      >
                        Set
                      </button>
                    </div>
                  </div>
                  <div className="col-md-6">
                    <label className="form-label small mb-1 text-muted">Note (optional)</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="e.g. Monthly Pro Plan AI Quota"
                      value={creditNoteInput}
                      onChange={(e) => setCreditNoteInput(e.target.value)}
                      disabled={savingCredits}
                    />
                  </div>
                </div>

                {Array.isArray(aiCredits.transactions) && aiCredits.transactions.length > 0 && (
                  <div className="mt-2">
                    <div className="small fw-semibold text-muted mb-1">Recent Credit Activity</div>
                    <div className="table-responsive" style={{ maxHeight: 160 }}>
                      <table className="table table-sm table-borderless mb-0 small">
                        <tbody>
                          {aiCredits.transactions.slice(0, 6).map((tx) => (
                            <tr key={tx.id} className="border-bottom">
                              <td className="text-muted text-nowrap">{new Date(tx.created_at).toLocaleString()}</td>
                              <td>{tx.note || tx.feature_key || tx.tx_type}</td>
                              <td className={`text-end fw-semibold ${Number(tx.credits_delta) >= 0 ? 'text-success' : 'text-danger'}`}>
                                {Number(tx.credits_delta) >= 0 ? `+${tx.credits_delta}` : tx.credits_delta}
                              </td>
                              <td className="text-end text-muted">Bal: {tx.balance_after}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* Pre-Approved / Allowed Numbers (Number Matrix) */}
              {enforceMatrix && (
                <div className="mt-4">
                  <span className="tenant-info-label d-block mb-2">Allowed / Pre-Approved Phone Numbers (Number Matrix)</span>
                  <form className="d-flex gap-2 mb-3" onSubmit={handleAddAllowedNumber}>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="Enter Phone Number or ID (e.g. +919876543210)"
                      value={newAllowedNumber}
                      onChange={(e) => setNewAllowedNumber(e.target.value)}
                      disabled={savingAllowedNumbers}
                    />
                    <button
                      type="submit"
                      className="btn btn-success btn-sm text-nowrap"
                      disabled={savingAllowedNumbers || !newAllowedNumber.trim()}
                    >
                      <i className="bi bi-plus-lg me-1"></i>
                      {savingAllowedNumbers ? 'Adding...' : 'Add Number'}
                    </button>
                  </form>
                  {(!business.allowed_phone_numbers || business.allowed_phone_numbers.length === 0) ? (
                    <span className="text-muted small">No numbers added yet. Add a number above or turn OFF Number Matrix to allow any number.</span>
                  ) : (
                    <div className="d-flex flex-wrap gap-2">
                      {business.allowed_phone_numbers.map((num, idx) => (
                        <span key={idx} className="tenant-number-pill d-inline-flex align-items-center gap-2">
                          <i className="bi bi-shield-lock-fill text-success"></i>
                          <span>{num}</span>
                          <button
                            type="button"
                            className="btn btn-link btn-sm p-0 text-danger lh-1"
                            title={`Remove ${num}`}
                            disabled={savingAllowedNumbers}
                            onClick={() => handleRemoveAllowedNumber(num)}
                          >
                            <i className="bi bi-x-circle-fill"></i>
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Quota Utilization & Governance Limits */}
          <div className="col-12 col-lg-5">
            <div className="tenant-card">
              <div className="tenant-card-header">
                <h2 className="tenant-card-title">
                  <i className="bi bi-pie-chart-fill admin-icon-purple"></i>
                  <span>Resource Quotas & Limits</span>
                </h2>
              </div>

              <div className="tenant-quota-list">
                {/* Quota 1: Monthly Messages */}
                <div className="tenant-quota-item">
                  <div className="tenant-quota-header">
                    <span className="tenant-quota-name">Monthly Outbound Messages</span>
                    <span className="tenant-quota-stat">{sentMsgs.toLocaleString()} / {maxMsgs.toLocaleString()}</span>
                  </div>
                  <div className="tenant-quota-track">
                    <div
                      className={`tenant-quota-fill ${msgPercent > 80 ? 'tenant-fill-amber' : 'tenant-fill-purple'}`}
                      style={{ width: `${msgPercent}%` }}
                    />
                  </div>
                  <small className="text-muted">{maxMsgs - sentMsgs} messages available this billing cycle</small>
                </div>

                {/* Quota 2: Audience Contacts */}
                <div className="tenant-quota-item">
                  <div className="tenant-quota-header">
                    <span className="tenant-quota-name">Contact Database Limit</span>
                    <span className="tenant-quota-stat">{totalContacts.toLocaleString()} / {maxContacts.toLocaleString()}</span>
                  </div>
                  <div className="tenant-quota-track">
                    <div
                      className={`tenant-quota-fill ${contactPercent > 80 ? 'tenant-fill-amber' : 'tenant-fill-green'}`}
                      style={{ width: `${contactPercent}%` }}
                    />
                  </div>
                  <small className="text-muted">{maxContacts - totalContacts} contacts remaining</small>
                </div>

                {/* Quota 3: Team Seats */}
                <div className="tenant-quota-item">
                  <div className="tenant-quota-header">
                    <span className="tenant-quota-name">Team Member Seats</span>
                    <span className="tenant-quota-stat">{totalMembers} / {maxMembers}</span>
                  </div>
                  <div className="tenant-quota-track">
                    <div
                      className={`tenant-quota-fill ${memberPercent > 80 ? 'tenant-fill-amber' : 'tenant-fill-blue'}`}
                      style={{ width: `${memberPercent}%` }}
                    />
                  </div>
                  <small className="text-muted">{maxMembers - totalMembers} available user seats</small>
                </div>

                {/* Quota 4: WhatsApp Number Slots */}
                <div className="tenant-quota-item">
                  <div className="tenant-quota-header">
                    <span className="tenant-quota-name">Allotted WhatsApp Channels</span>
                    <span className="tenant-quota-stat">{whatsappAccounts.length} Allotted</span>
                  </div>
                  <div className="tenant-quota-track">
                    <div className="tenant-quota-fill tenant-fill-green tenant-fill-full" />
                  </div>
                  <small className="text-muted">{whatsappAccounts.filter(a => a.admin_status === 'ACTIVE').length} currently active and ready</small>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: WhatsApp Phone Numbers */}
      {activeTab === 'numbers' && (
        <div className="d-flex flex-column gap-4">
          <div className="tenant-card">
            <div className="tenant-card-header">
              <h2 className="tenant-card-title">
                <i className="bi bi-diagram-3-fill text-primary"></i>
                <span>Number Matrix &amp; Max Limit ({whatsappAccounts.length} / {business.max_whatsapp_numbers || subscription?.max_whatsapp_numbers || 1} Used)</span>
              </h2>
              <div className="d-flex align-items-center gap-3 flex-wrap">
                <div className="d-flex align-items-center gap-2">
                  <span className="small fw-semibold text-secondary">Owner Connect:</span>
                  <div className="form-check form-switch m-0">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      role="switch"
                      id="tabAllowConnectToggle"
                      style={{ width: '2.5rem', height: '1.3rem', cursor: 'pointer' }}
                      checked={allowConnect}
                      disabled={savingNumberPolicy}
                      onChange={handleToggleAllowConnect}
                    />
                  </div>
                  <span className={`badge ${allowConnect ? 'bg-success-subtle text-success' : 'bg-secondary-subtle text-secondary'}`}>
                    {allowConnect ? 'ON' : 'OFF'}
                  </span>
                </div>
                <div className="d-flex align-items-center gap-2">
                  <span className="small fw-semibold text-secondary">Multi-App Scan:</span>
                  <div className="form-check form-switch m-0">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      role="switch"
                      id="tabMultiAppScanToggle"
                      style={{ width: '2.5rem', height: '1.3rem', cursor: 'pointer' }}
                      checked={allowMultiAppScan}
                      disabled={savingNumberPolicy}
                      onChange={handleToggleMultiAppScan}
                    />
                  </div>
                  <span className={`badge ${allowMultiAppScan ? 'bg-success-subtle text-success' : 'bg-secondary-subtle text-secondary'}`}>
                    {allowMultiAppScan ? 'ON' : 'OFF'}
                  </span>
                </div>
                <div className="d-flex align-items-center gap-2">
                  <span className="small fw-semibold text-secondary">Number Matrix:</span>
                <div className="form-check form-switch m-0">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    role="switch"
                    id="tabMatrixToggle"
                    style={{ width: '2.5rem', height: '1.3rem', cursor: 'pointer' }}
                    checked={enforceMatrix}
                    disabled={savingNumberPolicy}
                    onChange={handleToggleNumberMatrix}
                  />
                </div>
                <span className={`badge ${enforceMatrix ? 'bg-success-subtle text-success' : 'bg-secondary-subtle text-secondary'}`}>
                  {enforceMatrix ? 'ON' : 'OFF'}
                </span>
                </div>
              </div>
            </div>

            <form className="d-flex align-items-center gap-2 mb-3 flex-wrap" onSubmit={(e) => handleSaveMaxNumbers(e, false)}>
              <label className="small fw-semibold text-dark mb-0">Max Numbers Allowed:</label>
              <input
                type="number"
                min="1"
                className="form-control form-control-sm"
                style={{ maxWidth: '150px' }}
                placeholder={`Default (${subscription?.max_whatsapp_numbers || 1})`}
                value={maxNumbersInput}
                onChange={(e) => setMaxNumbersInput(e.target.value)}
                disabled={savingNumberPolicy}
              />
              <button type="submit" className="btn btn-primary btn-sm" disabled={savingNumberPolicy}>
                {savingNumberPolicy ? 'Saving...' : 'Save Limit'}
              </button>
            </form>

            {enforceMatrix ? (
              <>
                <form className="d-flex gap-2 mb-3" onSubmit={handleAddAllowedNumber}>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    style={{ maxWidth: '360px' }}
                    placeholder="Enter Phone Number or ID (e.g. +919876543210)"
                    value={newAllowedNumber}
                    onChange={(e) => setNewAllowedNumber(e.target.value)}
                    disabled={savingAllowedNumbers}
                  />
                  <button
                    type="submit"
                    className="btn btn-success btn-sm text-nowrap"
                    disabled={savingAllowedNumbers || !newAllowedNumber.trim()}
                  >
                    <i className="bi bi-plus-lg me-1"></i>
                    {savingAllowedNumbers ? 'Adding...' : 'Add Number'}
                  </button>
                </form>
                {(!business.allowed_phone_numbers || business.allowed_phone_numbers.length === 0) ? (
                  <span className="text-muted small">No numbers pre-approved in Number Matrix yet.</span>
                ) : (
                  <div className="d-flex flex-wrap gap-2">
                    {business.allowed_phone_numbers.map((num, idx) => (
                      <span key={idx} className="tenant-number-pill d-inline-flex align-items-center gap-2">
                        <i className="bi bi-shield-lock-fill text-success"></i>
                        <span>{num}</span>
                        <button
                          type="button"
                          className="btn btn-link btn-sm p-0 text-danger lh-1"
                          title={`Remove ${num}`}
                          disabled={savingAllowedNumbers}
                          onClick={() => handleRemoveAllowedNumber(num)}
                        >
                          <i className="bi bi-x-circle-fill"></i>
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="alert alert-info py-2 px-3 small mb-0">
                <i className="bi bi-info-circle me-1"></i>
                Number Matrix is currently <strong>OFF</strong> for this business — they can connect any verified WhatsApp number up to their max limit ({business.max_whatsapp_numbers || subscription?.max_whatsapp_numbers || 1}).
              </div>
            )}
          </div>

          <div className="tenant-card">
          <div className="tenant-card-header">
            <h2 className="tenant-card-title">
              <i className="bi bi-whatsapp text-success"></i>
              <span>Allotted WhatsApp Business Accounts ({whatsappAccounts.length})</span>
            </h2>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => navigate('/admin/numbers')}
            >
              <i className="bi bi-plus-circle-fill me-1"></i>
              Manage Numbers Matrix
            </button>
          </div>

          <div className="table-responsive">
            <table className="tenant-table">
              <thead>
                <tr>
                  <th>Phone Number</th>
                  <th>Display Name</th>
                  <th>Verified Name</th>
                  <th>Quality Rating</th>
                  <th>Limit Tier</th>
                  <th>Admin Status</th>
                  <th>Channel Status</th>
                  <th className="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {whatsappAccounts.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="text-center py-5 text-muted">
                      No WhatsApp phone numbers are currently allotted to this business tenant.
                    </td>
                  </tr>
                ) : (
                  whatsappAccounts.map(acc => (
                    <tr key={acc.id}>
                      <td>
                        <div className="fw-semibold text-dark">{acc.phone_number || 'N/A'}</div>
                        {acc.is_primary === 1 && (
                          <span className="badge bg-primary-subtle text-primary tenant-primary-badge">
                            PRIMARY CHANNEL
                          </span>
                        )}
                      </td>
                      <td className="fw-medium text-dark">{acc.display_name || 'N/A'}</td>
                      <td className="text-muted small">{acc.verified_name || 'N/A'}</td>
                      <td>
                        <span className="badge bg-success-subtle text-success">
                          {acc.quality_rating || 'GREEN'}
                        </span>
                      </td>
                      <td className="small text-muted">{formatMessagingTier(acc.messaging_limit_tier)}</td>
                      <td>
                        <span className={`badge ${acc.admin_status === 'ACTIVE' ? 'bg-success' : 'bg-secondary'}`}>
                          {acc.admin_status || 'ACTIVE'}
                        </span>
                      </td>
                      <td>
                        <span className={`badge-status badge-${acc.status === 'connected' ? 'active' : 'suspended'}`}>
                          {acc.status || 'connected'}
                        </span>
                      </td>
                      <td className="text-end">
                        <button
                          className={`btn btn-sm ${acc.admin_status === 'ACTIVE' ? 'btn-outline-danger' : 'btn-outline-success'}`}
                          onClick={() => handleToggleAccountAdminStatus(acc.id, acc.admin_status)}
                        >
                          {acc.admin_status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                        </button>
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

      {/* Tab 3: Subscription & Billing */}
      {activeTab === 'billing' && (
        <div className="row g-4">
          <div className="col-12 col-lg-6">
            <div className="tenant-card">
              <div className="tenant-card-header">
                <h2 className="tenant-card-title">
                  <i className="bi bi-award-fill admin-icon-purple"></i>
                  <span>Active Subscription Plan</span>
                </h2>
                <button
                  className="btn btn-outline-primary btn-sm"
                  onClick={() => {
                    setSelectedPlanId(subscription?.plan_id || '');
                    setShowPlanModal(true);
                  }}
                >
                  Change Plan
                </button>
              </div>

              <div className="tenant-info-grid mb-4">
                <div className="tenant-info-item">
                  <span className="tenant-info-label">Plan Name</span>
                  <span className="tenant-info-value fs-5 fw-semibold text-primary">
                    {subscription?.plan_name || 'No Active Plan'}
                  </span>
                </div>
                <div className="tenant-info-item">
                  <span className="tenant-info-label">Monthly Price</span>
                  <span className="tenant-info-value fs-5 fw-semibold text-dark">
                    ₹{Number(subscription?.monthly_price || 0).toLocaleString('en-IN')} / month
                  </span>
                </div>
                <div className="tenant-info-item">
                  <span className="tenant-info-label">Subscription Status</span>
                  <span className="tenant-info-value">
                    <span className="tenant-status-badge tenant-status-badge-active">
                      {subscription?.status || 'active'}
                    </span>
                  </span>
                </div>
                <div className="tenant-info-item">
                  <span className="tenant-info-label">Renewal Date</span>
                  <span className="tenant-info-value">
                    {subscription?.current_period_end ? new Date(subscription.current_period_end).toLocaleDateString() : 'Continuous'}
                  </span>
                </div>
              </div>

              <div className="p-3 bg-light rounded-3 border">
                <div className="fw-semibold text-dark mb-2">Entitled Tier Features:</div>
                <div className="row g-2 small text-muted">
                  <div className="col-sm-6">
                    <i className="bi bi-check-circle-fill text-success me-1"></i>
                    Max Outbound: {maxMsgs.toLocaleString()} msgs/mo
                  </div>
                  <div className="col-sm-6">
                    <i className="bi bi-check-circle-fill text-success me-1"></i>
                    Max Contacts: {maxContacts.toLocaleString()} contacts
                  </div>
                  <div className="col-sm-6">
                    <i className="bi bi-check-circle-fill text-success me-1"></i>
                    Max Team: {maxMembers} seats
                  </div>
                  <div className="col-sm-6">
                    <i className="bi bi-check-circle-fill text-success me-1"></i>
                    Multi-Agent Inbox & Automation
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="col-12 col-lg-6">
            <div className="tenant-card">
              <div className="tenant-card-header">
                <h2 className="tenant-card-title">
                  <i className="bi bi-receipt admin-icon-purple"></i>
                  <span>Platform Plan Matrix Quick Reference</span>
                </h2>
              </div>

              <div className="table-responsive">
                <table className="tenant-table">
                  <thead>
                    <tr>
                      <th>Plan</th>
                      <th>Price</th>
                      <th>Messages</th>
                      <th>Contacts</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plans.filter(p => p.slug !== 'free').map(p => (
                      <tr key={p.id}>
                        <td className="fw-semibold text-dark">{p.name}</td>
                        <td className="fw-bold">₹{Number(p.monthly_price).toLocaleString('en-IN')}</td>
                        <td className="small text-muted">{Number(p.max_messages_per_month).toLocaleString()}</td>
                        <td className="small text-muted">{Number(p.max_contacts).toLocaleString()}</td>
                        <td>
                          {subscription?.plan_id === p.id ? (
                            <span className="badge bg-success-subtle text-success">Current</span>
                          ) : (
                            <button
                              className="btn btn-outline-secondary btn-sm"
                              onClick={() => {
                                setSelectedPlanId(p.id);
                                setShowPlanModal(true);
                              }}
                            >
                              Select
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Team & Users */}
      {activeTab === 'team' && (
        <div className="tenant-card">
          <div className="tenant-card-header">
            <h2 className="tenant-card-title">
              <i className="bi bi-people-fill admin-icon-purple"></i>
              <span>Registered Business Users ({users.length})</span>
            </h2>
          </div>

          <div className="table-responsive">
            <table className="tenant-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Joined Date</th>
                </tr>
              </thead>
              <tbody>
                {users.map(u => (
                  <tr key={u.id}>
                    <td>
                      <div className="fw-semibold text-dark">{u.name}</div>
                    </td>
                    <td className="text-dark">{u.email}</td>
                    <td>
                      <span className={`badge ${u.role === 'owner' ? 'bg-primary' : u.role === 'admin' ? 'bg-info text-dark' : 'bg-light text-dark border'}`}>
                        {u.role ? u.role.toUpperCase() : 'USER'}
                      </span>
                    </td>
                    <td className="text-muted small">
                      {new Date(u.created_at).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 5: Business Audit Logs */}
      {activeTab === 'logs' && (
        <div className="tenant-card">
          <div className="tenant-card-header">
            <h2 className="tenant-card-title">
              <i className="bi bi-shield-check admin-icon-purple"></i>
              <span>Business Security & Audit Logs ({auditLogs.length})</span>
            </h2>
          </div>

          <div className="table-responsive">
            <table className="tenant-table">
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Actor / User</th>
                  <th>IP Address</th>
                  <th>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan="4" className="text-center py-5 text-muted">
                      No audit logs recorded for this business yet.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map(log => (
                    <tr key={log.id}>
                      <td>
                        <span className="badge bg-light text-primary border font-monospace">
                          {log.action}
                        </span>
                      </td>
                      <td>
                        <div className="small fw-medium text-dark">{log.user_name || 'System / Automated'}</div>
                        <div className="small text-muted">{log.user_email || 'internal'}</div>
                      </td>
                      <td className="small text-muted font-monospace">{log.ip_address || '—'}</td>
                      <td className="small text-muted">{new Date(log.created_at).toLocaleString()}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal 1: Edit Business Profile & Allowed Numbers */}
      {showEditModal && (
        <div className="tenant-modal-backdrop">
          <div className="tenant-modal-box">
            <div className="tenant-modal-header">
              <h5 className="tenant-modal-title">Edit Business Profile & Settings</h5>
              <button
                type="button"
                className="btn-close"
                disabled={updatingBiz}
                onClick={() => setShowEditModal(false)}
              ></button>
            </div>
            <form onSubmit={handleSaveGovernance}>
              <div className="tenant-modal-body">
                <div className="mb-3">
                  <label className="form-label small fw-semibold text-muted">Business / Company Name</label>
                  <input
                    type="text"
                    className="form-control"
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    required
                    disabled={updatingBiz}
                  />
                </div>

                <div className="mb-3">
                  <label className="form-label small fw-semibold text-muted">Timezone</label>
                  <select
                    className="form-select"
                    value={editForm.timezone}
                    onChange={(e) => setEditForm({ ...editForm, timezone: e.target.value })}
                    disabled={updatingBiz}
                  >
                    <option value="Asia/Kolkata">Asia/Kolkata (IST +5:30)</option>
                    <option value="Asia/Dubai">Asia/Dubai (GST +4:00)</option>
                    <option value="Europe/London">Europe/London (GMT/BST)</option>
                    <option value="America/New_York">America/New_York (EST/EDT)</option>
                    <option value="UTC">UTC</option>
                  </select>
                </div>

                <div className="mb-3">
                  <label className="form-label small fw-semibold text-muted">Business Status</label>
                  <select
                    className="form-select"
                    value={editForm.status}
                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                    disabled={updatingBiz}
                  >
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                    <option value="pending">Pending</option>
                  </select>
                </div>

                <div className="mb-3">
                  <label className="form-label small fw-semibold text-muted">
                    Allowed / Pre-Approved Phone Numbers (Comma Separated)
                  </label>
                  <input
                    type="text"
                    className="form-control font-monospace"
                    placeholder="e.g. +91 70814 99089, +91 86014 67210"
                    value={editForm.allowedNumbersInput}
                    onChange={(e) => setEditForm({ ...editForm, allowedNumbersInput: e.target.value })}
                    disabled={updatingBiz}
                  />
                  <small className="text-muted">Numbers authorized for this business</small>
                </div>
              </div>

              <div className="tenant-modal-footer">
                <button
                  type="button"
                  className="tenant-btn tenant-btn-secondary"
                  disabled={updatingBiz}
                  onClick={() => setShowEditModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="tenant-btn tenant-btn-primary"
                  disabled={updatingBiz}
                >
                  {updatingBiz ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Change Subscription Plan */}
      {showPlanModal && (
        <div className="tenant-modal-backdrop">
          <div className="tenant-modal-box">
            <div className="tenant-modal-header">
              <h5 className="tenant-modal-title">Change Business Subscription Plan</h5>
              <button
                type="button"
                className="btn-close"
                disabled={updatingPlan}
                onClick={() => setShowPlanModal(false)}
              ></button>
            </div>
            <form onSubmit={handleChangePlan}>
              <div className="tenant-modal-body">
                <p className="text-muted small mb-3">
                  Switch <strong>{business.name}</strong> to a different plan tier. Quotas and limits will be applied immediately.
                </p>

                <div className="mb-3">
                  <label className="form-label small fw-semibold text-muted">Select Plan</label>
                  <select
                    className="form-select"
                    value={selectedPlanId}
                    onChange={(e) => setSelectedPlanId(e.target.value)}
                    required
                    disabled={updatingPlan}
                  >
                    <option value="">-- Choose Subscription Plan --</option>
                    {plans.filter(p => p.slug !== 'free').map(p => (
                      <option key={p.id} value={p.id}>
                        {p.name} — ₹{Number(p.monthly_price).toLocaleString('en-IN')}/mo ({Number(p.max_messages_per_month).toLocaleString()} msgs)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="tenant-modal-footer">
                <button
                  type="button"
                  className="tenant-btn tenant-btn-secondary"
                  disabled={updatingPlan}
                  onClick={() => setShowPlanModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="tenant-btn tenant-btn-primary"
                  disabled={updatingPlan || !selectedPlanId}
                >
                  {updatingPlan ? 'Updating...' : 'Update Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Reset Owner Password */}
      {showPasswordModal && (
        <div className="tenant-modal-backdrop">
          <div className="tenant-modal-box">
            <div className="tenant-modal-header">
              <h5 className="tenant-modal-title">Reset Business Owner Password</h5>
              <button
                type="button"
                className="btn-close"
                disabled={resettingPass}
                onClick={() => setShowPasswordModal(false)}
              ></button>
            </div>
            <form onSubmit={handleResetPassword}>
              <div className="tenant-modal-body">
                <div className="p-3 bg-light rounded-3 mb-3 border">
                  <div className="small text-muted">Business: <strong>{business.name}</strong></div>
                  <div className="small text-muted">Owner Email: <strong>{owner?.email || 'N/A'}</strong></div>
                </div>

                <div className="mb-3">
                  <label className="form-label small fw-semibold text-muted">New Password</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Enter at least 6 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    disabled={resettingPass}
                  />
                  <div className="d-flex justify-content-end mt-1">
                    <button
                      type="button"
                      className="btn btn-link btn-sm p-0 text-decoration-none"
                      onClick={() => {
                        const gen = 'Pass@' + Math.random().toString(36).slice(-6) + '!';
                        setNewPassword(gen);
                      }}
                    >
                      Generate Strong Password
                    </button>
                  </div>
                </div>
              </div>

              <div className="tenant-modal-footer">
                <button
                  type="button"
                  className="tenant-btn tenant-btn-secondary"
                  disabled={resettingPass}
                  onClick={() => setShowPasswordModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="tenant-btn tenant-btn-primary"
                  disabled={resettingPass || !newPassword}
                >
                  {resettingPass ? 'Resetting...' : 'Set New Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
