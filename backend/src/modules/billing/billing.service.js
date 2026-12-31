import axios from 'axios';
import { executeQuery, isUsingFallback, getMemoryStore } from '../../database/db.js';
import { getAccountWithCredentials } from '../whatsapp/whatsapp.service.js';

export async function listPlans() {
  if (isUsingFallback()) {
    const store = getMemoryStore();
    return (store.subscription_plans || []).filter((p) => p.slug !== 'free' && p.id !== 1);
  }
  const plans = await executeQuery("SELECT * FROM subscription_plans WHERE is_active = TRUE AND slug <> 'free' ORDER BY monthly_price ASC");
  return plans.map(p => ({
    ...p,
    features: typeof p.features === 'string' ? JSON.parse(p.features) : p.features
  }));
}

export async function getSubscription(businessId) {
  if (isUsingFallback()) {
    const store = getMemoryStore();
    const sub = store.subscriptions?.find(s => s.business_id === Number(businessId));
    const plan = sub 
      ? store.subscription_plans?.find(p => p.id === sub.plan_id) 
      : (store.subscription_plans?.[0] || null);

    if (!sub) {
      return {
        id: 0,
        business_id: Number(businessId),
        plan_id: plan ? plan.id : 1,
        plan_name: plan ? plan.name : 'Free Trial',
        plan_slug: plan ? plan.slug : 'free',
        monthly_price: plan ? plan.monthly_price : 0,
        max_contacts: plan ? plan.max_contacts : 250,
        max_campaigns_per_month: plan ? plan.max_campaigns_per_month : 2,
        max_messages_per_month: plan ? plan.max_messages_per_month : 500,
        max_team_members: plan ? plan.max_team_members : 1,
        features: plan ? (typeof plan.features === 'string' ? JSON.parse(plan.features) : plan.features) : {},
        status: 'active',
        plan
      };
    }

    const parsedFeatures = plan?.features 
      ? (typeof plan.features === 'string' ? JSON.parse(plan.features) : plan.features)
      : {};

    return {
      ...sub,
      plan_name: plan?.name || 'Pro Automation',
      plan_slug: plan?.slug || 'pro',
      monthly_price: plan?.monthly_price || 0,
      max_contacts: plan?.max_contacts || 15000,
      max_campaigns_per_month: plan?.max_campaigns_per_month || 50,
      max_messages_per_month: plan?.max_messages_per_month || 75000,
      max_team_members: plan?.max_team_members || 10,
      features: parsedFeatures,
      plan
    };
  }

  const rows = await executeQuery(
    `SELECT s.*, p.name as plan_name, p.slug as plan_slug, p.monthly_price, p.max_contacts, p.max_campaigns_per_month, p.max_messages_per_month, p.max_team_members, p.features
     FROM subscriptions s
     JOIN subscription_plans p ON s.plan_id = p.id
     WHERE s.business_id = ?
     ORDER BY (s.status = 'active') DESC, s.id DESC
     LIMIT 1`,
    [businessId]
  );

  if (rows.length === 0) return null;
  const sub = rows[0];
  return {
    ...sub,
    features: typeof sub.features === 'string' ? JSON.parse(sub.features) : sub.features
  };
}

export async function getTenantPlanFeatures(businessId) {
  const sub = await getSubscription(businessId);
  return {
    planId: sub?.plan_id || 1,
    planName: sub?.plan_name || 'Free Trial',
    planSlug: sub?.plan_slug || 'free',
    features: sub?.features || {},
    limits: {
      maxContacts: sub?.max_contacts || 250,
      maxCampaigns: sub?.max_campaigns_per_month || 2,
      maxMessages: sub?.max_messages_per_month || 500,
      maxTeamMembers: sub?.max_team_members || 1
    }
  };
}

export async function getUsage(businessId) {
  const currentMonth = new Date().toISOString().substring(0, 7); // 'YYYY-MM'

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const contactsCount = store.contacts.filter(c => c.business_id === Number(businessId)).length;
    const campaignsCount = store.campaigns.filter(c => c.business_id === Number(businessId)).length;
    const messagesCount = store.campaigns
      .filter(c => c.business_id === Number(businessId))
      .reduce((sum, c) => sum + (c.sent_count || 0), 0);

    return {
      periodMonth: currentMonth,
      metrics: {
        contacts: { current: contactsCount, limit: 15000, percentage: Math.round((contactsCount / 15000) * 100) },
        campaigns: { current: campaignsCount, limit: 50, percentage: Math.round((campaignsCount / 50) * 100) },
        messages: { current: messagesCount, limit: 75000, percentage: Math.round((messagesCount / 75000) * 100) }
      }
    };
  }

  const [contactRow] = await executeQuery('SELECT COUNT(*) as total FROM contacts WHERE business_id = ?', [businessId]);
  const [campaignRow] = await executeQuery('SELECT COUNT(*) as total FROM campaigns WHERE business_id = ?', [businessId]);
  const [ledgerRow] = await executeQuery(
    `SELECT COALESCE(SUM(quantity), 0) as total FROM usage_ledger WHERE business_id = ? AND metric_type = 'messages_sent' AND period_month = ?`,
    [businessId, currentMonth]
  );

  const sub = await getSubscription(businessId);
  const maxContacts = sub?.max_contacts || 2500;
  const maxCampaigns = sub?.max_campaigns_per_month || 15;
  const maxMessages = sub?.max_messages_per_month || 10000;

  const currentContacts = contactRow?.total || 0;
  const currentCampaigns = campaignRow?.total || 0;
  const currentMessages = Number(ledgerRow?.total || 0);

  return {
    periodMonth: currentMonth,
    metrics: {
      contacts: { current: currentContacts, limit: maxContacts, percentage: Math.round((currentContacts / maxContacts) * 100) },
      campaigns: { current: currentCampaigns, limit: maxCampaigns, percentage: Math.round((currentCampaigns / maxCampaigns) * 100) },
      messages: { current: currentMessages, limit: maxMessages, percentage: Math.round((currentMessages / maxMessages) * 100) }
    }
  };
}

export async function changePlan(businessId, planId) {
  if (isUsingFallback()) {
    const store = getMemoryStore();
    let sub = store.subscriptions.find(s => s.business_id === Number(businessId));
    if (sub) {
      sub.plan_id = Number(planId);
    } else {
      sub = { id: store.subscriptions.length + 1, business_id: Number(businessId), plan_id: Number(planId), status: 'active', current_period_start: new Date() };
      store.subscriptions.push(sub);
    }
    return { success: true, planId };
  }

  await executeQuery(
    `UPDATE subscriptions SET plan_id = ?, updated_at = NOW() WHERE business_id = ?`,
    [planId, businessId]
  );
  return { success: true, planId };
}

export async function getMetaAccountBalance(businessId, requestedAccountId = null) {
  const numBiz = Number(businessId);
  const defaultBillingUrl = 'https://business.facebook.com/billing_hub/accounts';

  if (isUsingFallback()) {
    return {
      connected: false,
      accounts: [],
      addBalanceUrl: defaultBillingUrl
    };
  }

  const accounts = await executeQuery(
    `SELECT id, display_name, phone_number, waba_id, status, is_primary
     FROM whatsapp_accounts
     WHERE business_id = ? AND status = 'connected'
     ORDER BY is_primary DESC, id ASC`,
    [numBiz]
  );

  if (!accounts || accounts.length === 0) {
    return {
      connected: false,
      accounts: [],
      addBalanceUrl: defaultBillingUrl
    };
  }

  const targetAcc = requestedAccountId
    ? accounts.find((a) => Number(a.id) === Number(requestedAccountId)) || accounts[0]
    : accounts[0];

  let authAccount = null;
  try {
    authAccount = await getAccountWithCredentials(numBiz, targetAcc.id);
  } catch {
    authAccount = null;
  }

  const wabaId = targetAcc.waba_id;
  const apiVer = process.env.WHATSAPP_API_VERSION || 'v21.0';
  let wabaInfo = null;
  let creditLines = [];
  let metaError = null;

  if (authAccount?.decryptedToken && wabaId) {
    try {
      const wabaRes = await axios.get(`https://graph.facebook.com/${apiVer}/${wabaId}`, {
        params: {
          fields: 'id,name,currency,account_review_status,owner_business_info',
          access_token: authAccount.decryptedToken
        },
        timeout: 8000
      });
      wabaInfo = wabaRes.data || null;
    } catch (err) {
      const errCode = err.response?.data?.error?.code;
      const errMsg = err.response?.data?.error?.message || err.message || '';
      const isBspOnly = /Business Solution Provider/i.test(errMsg) || err.response?.status === 403;
      if (isBspOnly) {
        try {
          const basicRes = await axios.get(`https://graph.facebook.com/${apiVer}/${wabaId}`, {
            params: {
              fields: 'id,name,currency,account_review_status',
              access_token: authAccount.decryptedToken
            },
            timeout: 8000
          });
          wabaInfo = basicRes.data || null;
        } catch {
          // Ignore non-fatal metadata error
        }
      } else if (err.response?.status === 401 || errCode === 190) {
        metaError = errMsg || 'Meta Access Token expired or invalid';
      }
    }

    try {
      const crRes = await axios.get(`https://graph.facebook.com/${apiVer}/${wabaId}/extendedcredits`, {
        params: {
          fields: 'id,legal_entity_name,max_balance,credit_available,balance',
          access_token: authAccount.decryptedToken
        },
        timeout: 8000
      });
      if (Array.isArray(crRes.data?.data)) {
        creditLines = crRes.data.data;
      }
    } catch {
      // Prepaid / non-BSP WABAs do not expose extendedcredits; safe to ignore
    }
  }

  const metaBusinessId = wabaInfo?.owner_business_info?.id || null;
  const metaBusinessName = wabaInfo?.owner_business_info?.name || null;
  const currency = wabaInfo?.currency || 'INR';

  if (authAccount?.decryptedToken && metaBusinessId && creditLines.length === 0) {
    try {
      const bizCrRes = await axios.get(`https://graph.facebook.com/${apiVer}/${metaBusinessId}/extendedcredits`, {
        params: {
          fields: 'id,legal_entity_name,max_balance,credit_available,balance',
          access_token: authAccount.decryptedToken
        },
        timeout: 8000
      });
      if (Array.isArray(bizCrRes.data?.data)) {
        creditLines = bizCrRes.data.data;
      }
    } catch {
      // Ignore if not a credit-line account
    }
  }

  let recentSpend = null;
  if (authAccount?.decryptedToken && wabaId) {
    try {
      const nowSec = Math.floor(Date.now() / 1000);
      const startSec = nowSec - 30 * 86400;
      const caRes = await axios.get(`https://graph.facebook.com/${apiVer}/${wabaId}`, {
        params: {
          fields: `conversation_analytics.start(${startSec}).end(${nowSec}).granularity(MONTHLY)`,
          access_token: authAccount.decryptedToken
        },
        timeout: 8000
      });
      const pts = caRes.data?.conversation_analytics?.data_points || [];
      if (Array.isArray(pts) && pts.length > 0) {
        recentSpend = Math.round(pts.reduce((sum, p) => sum + Number(p.cost || 0), 0) * 100) / 100;
      } else {
        recentSpend = 0;
      }
    } catch {
      // Ignore if analytics permission not enabled
    }
  }

  const primaryCredit = creditLines[0] || null;
  const hasCreditLine = Boolean(primaryCredit);

  const availableBalance = primaryCredit?.credit_available?.amount ?? primaryCredit?.balance?.amount ?? null;
  const maxBalance = primaryCredit?.max_balance?.amount ?? null;

  const addBalanceUrl = metaBusinessId
    ? `https://business.facebook.com/latest/billing_hub/accounts/?asset_id=${encodeURIComponent(wabaId || '')}&business_id=${encodeURIComponent(metaBusinessId)}`
    : defaultBillingUrl;

  return {
    connected: true,
    accounts: accounts.map((a) => ({
      id: a.id,
      display_name: a.display_name,
      phone_number: a.phone_number,
      waba_id: a.waba_id
    })),
    selectedAccount: {
      id: targetAcc.id,
      display_name: targetAcc.display_name,
      phone_number: targetAcc.phone_number,
      waba_id: wabaId
    },
    wabaName: wabaInfo?.name || targetAcc.display_name || 'WhatsApp Business Account',
    metaBusinessId,
    metaBusinessName,
    currency,
    accountReviewStatus: wabaInfo?.account_review_status || 'APPROVED',
    hasCreditLine,
    availableBalance,
    maxBalance,
    recentSpend,
    billingMode: hasCreditLine ? 'Meta Credit Line' : 'Prepaid / Direct Meta Billing',
    addBalanceUrl,
    metaError
  };
}

export default {
  listPlans,
  getSubscription,
  getTenantPlanFeatures,
  getUsage,
  changePlan,
  getMetaAccountBalance
};
