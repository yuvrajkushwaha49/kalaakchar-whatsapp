import React, { useState, useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';
import { getSocket, initSocket } from '../services/socket';
import iconImg from '../assets/icon.webp';
import logoImg from '../assets/logo.webp';

export default function Sidebar({ isOpen, onClose, onToggle }) {
  const { user, business, isSuperAdmin } = useAuth();
  const location = useLocation();
  const isImpersonating = typeof window !== 'undefined' && localStorage.getItem('cf_impersonating') === 'true';
  const allottedModules = Array.isArray(business?.allowed_modules) ? business.allowed_modules : null;

  const userRole = user?.role || 'owner';
  const isMarketer = userRole === 'marketer';
  const isAgent = userRole === 'agent';

  const [subscription, setSubscription] = useState(null);
  const [usage, setUsage] = useState(null);
  const [aiCredits, setAiCredits] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const fetchUnreadCount = async () => {
    try {
      const res = await api.get('/whatsapp/inbox/stats?accountId=all');
      if (res.data?.success && res.data?.data) {
        const stats = res.data.data;
        const count = Number(stats.unread ?? 0);
        setUnreadCount(count);
      }
    } catch (_) { }
  };

  useEffect(() => {
    const isSuper = isSuperAdmin ? isSuperAdmin() : false;
    if (!isSuper) {
      fetchSidebarBilling();
    }
    fetchUnreadCount();
  }, [location.pathname]);

  useEffect(() => {
    const handleUnreadChange = () => {
      fetchUnreadCount();
    };

    window.addEventListener('inbox:unread_count_changed', handleUnreadChange);

    let socket = getSocket();
    if (!socket) {
      socket = initSocket();
    }
    if (socket) {
      socket.on('inbox:new_message', handleUnreadChange);
      socket.on('inbox:conversation_updated', handleUnreadChange);
    }

    return () => {
      window.removeEventListener('inbox:unread_count_changed', handleUnreadChange);
      if (socket) {
        socket.off('inbox:new_message', handleUnreadChange);
        socket.off('inbox:conversation_updated', handleUnreadChange);
      }
    };
  }, []);

  const fetchSidebarBilling = async () => {
    try {
      const [subRes, usageRes, creditsRes] = await Promise.all([
        api.get('/billing/subscription').catch(() => ({ data: { success: false } })),
        api.get('/billing/usage').catch(() => ({ data: { success: false } })),
        api.get('/ai/credits').catch(() => ({ data: { success: false } }))
      ]);
      if (subRes.data?.success && subRes.data.data) {
        setSubscription(subRes.data.data);
      }
      if (usageRes.data?.success && usageRes.data.data) {
        setUsage(usageRes.data.data);
      }
      if (creditsRes.data?.success && creditsRes.data.data) {
        setAiCredits(creditsRes.data.data);
      }
    } catch (_) { }
  };

  const menuGroups = [
    {
      heading: 'HOME',
      items: [
        { to: '/dashboard', icon: 'bi-house-door', name: 'Dashboard', shortName: 'Home' }
      ]
    },
    {
      heading: 'WHATSAPP',
      items: [
        { to: '/whatsapp', icon: 'bi-telephone', name: 'Connected Numbers', shortName: 'Numbers', moduleKey: 'whatsapp', roles: ['owner', 'admin', 'marketer'] },
        { to: '/settings', icon: 'bi-person-vcard', name: 'Business Profile', shortName: 'Profile', moduleKey: 'whatsapp', roles: ['owner', 'admin'] },
        { to: '/templates', icon: 'bi-file-earmark-text', name: 'Templates', shortName: 'Templates', moduleKey: 'templates', roles: ['owner', 'admin', 'marketer'] },
        { to: '/media-library', icon: 'bi-images', name: 'Media Library', shortName: 'Media', moduleKey: 'templates', roles: ['owner', 'admin', 'marketer'] }
      ]
    },
    {
      heading: 'INBOX',
      items: [
        {
          to: '/inbox',
          icon: 'bi-chat-dots',
          name: 'Inbox',
          shortName: 'Inbox',
          moduleKey: 'inbox',
          badge: unreadCount > 0 ? (unreadCount > 99 ? '99+' : String(unreadCount)) : null
        }
      ]
    },
    {
      heading: 'AUTOMATION',
      items: [
        { to: '/automations', icon: 'bi-diagram-3', name: 'Automations', shortName: 'Flows', moduleKey: 'automations', roles: ['owner', 'admin', 'marketer'], exact: true },
        { to: '/interactive-buttons', icon: 'bi-ui-radios', name: 'Interactive Buttons', shortName: 'Buttons', moduleKey: 'automations', roles: ['owner', 'admin', 'marketer'] },
        { to: '/automations/products', icon: 'bi-box-seam', name: 'Product Library', shortName: 'Products', moduleKey: 'automations', roles: ['owner', 'admin', 'marketer'] },
        { to: '/auto-replies', icon: 'bi-robot', name: 'Auto-Replies & Bot', shortName: 'Bots', moduleKey: 'auto_replies', roles: ['owner', 'admin', 'marketer'] },
        { to: '/ai-assistant', icon: 'bi-stars', name: 'AI Copywriter', shortName: 'AI', moduleKey: 'ai_assistant', roles: ['owner', 'admin', 'marketer'] },
        { to: '/ai-agents', icon: 'bi-shield-lock', name: 'AI Agent Builder', shortName: 'Agents', moduleKey: 'ai_agents', roles: ['owner', 'admin', 'marketer'] }
      ]
    },
    {
      heading: 'CONTACTS',
      items: [
        { to: '/leads', icon: 'bi-person-lines-fill', name: 'Lead Manager', shortName: 'Leads', moduleKey: 'leads' },
        { to: '/contacts', icon: 'bi-person', name: 'All Contacts', shortName: 'Contacts', moduleKey: 'contacts', exact: true },
        { to: '/imports', icon: 'bi-upload', name: 'Import CSV', shortName: 'Import', moduleKey: 'contacts', roles: ['owner', 'admin', 'marketer'] },
        { to: '/contacts/groups', icon: 'bi-people', name: 'Contact Groups', shortName: 'Groups', moduleKey: 'contacts', roles: ['owner', 'admin', 'marketer'] }
      ]
    },
    {
      heading: 'ENGAGEMENT',
      items: [
        { to: '/campaigns', icon: 'bi-send', name: 'Campaigns', shortName: 'Campaigns', moduleKey: 'campaigns', roles: ['owner', 'admin', 'marketer'], exact: true },
        { to: '/campaigns/create', icon: 'bi-megaphone', name: 'Broadcast', shortName: 'Broadcast', moduleKey: 'campaigns', roles: ['owner', 'admin', 'marketer'] }
      ]
    },
    {
      heading: 'ANALYTICS & REPORTING',
      items: [
        { to: '/analytics', icon: 'bi-bar-chart-line', name: 'Analytics Overview', shortName: 'Overview', moduleKey: 'analytics', roles: ['owner', 'admin', 'marketer'], exact: true },
        { to: '/analytics?tab=campaigns', icon: 'bi-graph-up-arrow', name: 'Campaign Reports', shortName: 'Camp. Rpt', moduleKey: 'analytics', roles: ['owner', 'admin', 'marketer'] },
        { to: '/analytics?tab=leads', icon: 'bi-funnel', name: 'Leads & Funnel', shortName: 'Funnel', moduleKey: 'analytics', roles: ['owner', 'admin', 'marketer'] },
        { to: '/analytics?tab=automations', icon: 'bi-diagram-3', name: 'Automation Reports', shortName: 'Auto Rpt', moduleKey: 'analytics', roles: ['owner', 'admin', 'marketer'] },
        { to: '/analytics?tab=ai', icon: 'bi-stars', name: 'AI & Credits Usage', shortName: 'AI Usage', moduleKey: 'analytics', roles: ['owner', 'admin', 'marketer'] },
        { to: '/activity-logs', icon: 'bi-clock-history', name: 'Activity Logs', shortName: 'Logs', moduleKey: 'analytics', roles: ['owner', 'admin'] }
      ]
    },
    {
      heading: 'TEAM & BILLING',
      items: [
        { to: '/team', icon: 'bi-person-badge', name: 'Team & Users', shortName: 'Team', moduleKey: 'team', roles: ['owner', 'admin'] },
        { to: '/billing', icon: 'bi-credit-card', name: 'Billing & Plans', shortName: 'Billing', moduleKey: 'team', roles: ['owner', 'admin'] },
        { to: '/meta-balance', icon: 'bi-wallet2', name: 'Meta Balance', shortName: 'Meta Bal', moduleKey: 'team', roles: ['owner', 'admin'] }
      ]
    }
  ];

  // RBAC + Module Allotment Menu Filtering per group
  const visibleGroups = menuGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        // Module allotment check (unless SuperAdmin is not impersonating)
        if (allottedModules && item.moduleKey && (!(isSuperAdmin && isSuperAdmin()) || isImpersonating)) {
          if (!allottedModules.includes(item.moduleKey)) return false;
        }
        if (isSuperAdmin && isSuperAdmin()) return true;
        if (!item.roles) {
          if (isAgent) {
            return ['/dashboard', '/inbox', '/contacts'].includes(item.to);
          }
          return true;
        }
        return item.roles.includes(userRole);
      })
    }))
    .filter((group) => group.items.length > 0);

  const handleLinkClick = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 992 && onClose) {
      onClose();
    }
  };

  return (
    <aside className={`sidebar ${isOpen ? 'show' : 'collapsed'}`}>
      {/* Brand Header (Sticky at top of sidebar) */}
      <div className="sidebar-brand">
        <div
          className="sidebar-brand-inner d-flex align-items-center"
          onClick={!isOpen ? onToggle : undefined}
          title={!isOpen ? 'Click to expand sidebar' : undefined}
          style={{ cursor: !isOpen ? 'pointer' : 'default' }}
        >
          {isOpen ? (
            <img
              src={logoImg}
              alt="Pragati AI — Automate • Engage • Grow"
              className="sidebar-brand-logo-full"
              style={{ height: '38px', width: 'auto', maxWidth: '175px', objectFit: 'contain' }}
            />
          ) : (
            <img
              src={iconImg}
              alt="Pragati AI"
              className="sidebar-brand-icon-img"
            />
          )}
        </div>

        {/* Close / Collapse Toggle Button */}
        <button
          type="button"
          className="sidebar-close-btn"
          onClick={onToggle || onClose}
          aria-label={isOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          title={isOpen ? 'Collapse sidebar' : 'Expand sidebar'}
        >
          <i className={`bi ${isOpen ? 'bi-chevron-left' : 'bi-chevron-right'}`}></i>
        </button>
      </div>

      {/* Scrollable Body: Categorized Menu items */}
      <div className="sidebar-body">
        <div className="sidebar-menu">
          {visibleGroups.map((group) => (
            <div key={group.heading} className="sidebar-group">
              {isOpen && <div className="sidebar-section-heading">{group.heading}</div>}
              <ul className="sidebar-group-list">
                {group.items.map((item) => (
                  <li key={item.to} className="sidebar-item">
                    <NavLink
                      to={item.to}
                      end={Boolean(item.exact)}
                      className={({ isActive }) => {
                        const [itemPath, itemQuery] = item.to.split('?');
                        const isAnalyticsTab = itemPath === '/analytics';
                        let active = isActive;
                        if (isAnalyticsTab) {
                          if (itemQuery) {
                            active = location.pathname === '/analytics' && location.search === `?${itemQuery}`;
                          } else {
                            active = location.pathname === '/analytics' && !location.search;
                          }
                        } else {
                          active =
                            isActive ||
                            (item.to === '/billing' && location.pathname.startsWith('/billing')) ||
                            (item.to === '/automations' && location.pathname.startsWith('/automations/') && location.pathname !== '/automations/products');
                        }
                        return `sidebar-link ${active ? 'active' : ''}`;
                      }}
                      onClick={handleLinkClick}
                      title={!isOpen ? item.name : undefined}
                    >
                      <div className="sidebar-link-icon-wrap">
                        <i className={`bi ${item.icon}`}></i>
                        {item.badge ? (
                          <span className="badge aiwavo-mini-badge">
                            {item.badge}
                          </span>
                        ) : null}
                      </div>
                      <span className="sidebar-link-full-text">{item.name}</span>
                      <span className="sidebar-link-mini-text">{item.shortName}</span>

                      {item.badge ? (
                        <span className="badge ms-auto aiwavo-queue-badge sidebar-link-full-badge">
                          {item.badge}
                        </span>
                      ) : null}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          {isSuperAdmin && isSuperAdmin() && (
            <div className="sidebar-group">
              {isOpen && <div className="sidebar-section-heading">ADMINISTRATION</div>}
              <ul className="sidebar-group-list">
                <li className="sidebar-item">
                  <NavLink
                    to="/admin"
                    className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
                    onClick={handleLinkClick}
                    title={!isOpen ? 'Super Admin' : undefined}
                  >
                    <div className="sidebar-link-icon-wrap">
                      <i className="bi bi-shield-lock text-warning"></i>
                    </div>
                    <span className="sidebar-link-full-text text-warning">Super Admin</span>
                    <span className="sidebar-link-mini-text text-warning">Admin</span>
                  </NavLink>
                </li>
              </ul>
            </div>
          )}
        </div>

        {/* Dynamic Workspace Plan Card (Synchronized with Database) */}
        {(!isSuperAdmin || !isSuperAdmin()) && (() => {
          const planName = subscription?.plan_name || 'Pro Automation';
          const planShort = planName.includes('Pro') ? 'PRO' : planName.substring(0, 3).toUpperCase();
          const currentEnd = subscription?.current_period_end
            ? new Date(subscription.current_period_end).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })
            : '30 Nov 2026';

          const currentMsgs = usage?.metrics?.messages?.current ?? 0;

          return (
            <div className="sidebar-pro-card">
              {/* Full View when Expanded */}
              <div className="sidebar-pro-full">
                <div className="sidebar-pro-header">
                  <i className="bi bi-crown-fill sidebar-pro-crown"></i>
                  <span>{planName}</span>
                </div>
                <div className="sidebar-pro-valid">Valid till: {currentEnd}</div>
                <div className="sidebar-pro-text">{currentMsgs.toLocaleString()} Messages Sent · Unlimited</div>
                {aiCredits && (
                  <div className="sidebar-pro-text mt-1 d-flex justify-content-between align-items-center" style={{ fontSize: '11px', opacity: 0.92 }}>
                    <span><i className="bi bi-stars me-1 text-warning"></i>AI Credits</span>
                    <span className="fw-semibold">{Number(aiCredits.remaining_credits || 0).toLocaleString()} / {Number(aiCredits.total_credits || 0).toLocaleString()}</span>
                  </div>
                )}
                {!isMarketer && !isAgent ? (
                  <NavLink to="/billing" className="sidebar-pro-btn" onClick={handleLinkClick}>
                    <span>Upgrade Plan</span>
                    <i className="bi bi-arrow-right"></i>
                  </NavLink>
                ) : (
                  <div className="sidebar-pro-role-tag">
                    <i className="bi bi-person-badge-fill me-1"></i>
                    <span>{isMarketer ? 'Marketing Panel' : 'Support Agent'}</span>
                  </div>
                )}
              </div>

              {/* Mini View when Collapsed */}
              <div className="sidebar-pro-mini" title={`${planName} (${currentMsgs.toLocaleString()} Messages Sent · Unlimited)`}>
                {!isMarketer && !isAgent ? (
                  <NavLink to="/billing" className="sidebar-pro-mini-btn" onClick={handleLinkClick}>
                    <i className="bi bi-crown-fill sidebar-pro-crown"></i>
                    <span className="sidebar-pro-mini-label">{planShort}</span>
                  </NavLink>
                ) : (
                  <div className="sidebar-pro-mini-btn" style={{ cursor: 'default' }}>
                    <i className="bi bi-crown-fill sidebar-pro-crown"></i>
                    <span className="sidebar-pro-mini-label">{planShort}</span>
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Sticky Legal Footer */}
      {isOpen && (
        <div className="sidebar-legal-footer">
          <div className="sidebar-legal-links">
            <NavLink to="/privacy" onClick={handleLinkClick}>Privacy Policy</NavLink>
            <span>•</span>
            <NavLink to="/terms" onClick={handleLinkClick}>Terms &amp; Conditions</NavLink>
          </div>
          <div className="sidebar-legal-copy">© 2026 Pragati AI</div>
        </div>
      )}
    </aside>
  );
}
