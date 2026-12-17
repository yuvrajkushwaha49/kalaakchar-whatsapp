import logger from '../../utils/logger.js';

/**
 * LAYER 5A: RBAC + RESOURCE-LEVEL AUTHORIZATION
 * - Reuses Workians roles: superadmin, owner, admin, marketer, agent
 * - Adds public_widget / whatsapp_customer service role for external channels
 *   (never pretends anonymous visitors possess employee OAuth permissions)
 * - Logs permission decisions without logging secrets
 */

export const TOOL_PERMISSIONS = {
  capture_lead: ['superadmin', 'owner', 'admin', 'marketer', 'agent', 'public_widget', 'whatsapp_customer'],
  qualify_lead: ['superadmin', 'owner', 'admin', 'marketer', 'agent', 'public_widget', 'whatsapp_customer'],
  create_crm_lead: ['superadmin', 'owner', 'admin', 'marketer'],
  check_availability: ['superadmin', 'owner', 'admin', 'marketer', 'agent', 'public_widget', 'whatsapp_customer'],
  book_callback: ['superadmin', 'owner', 'admin', 'marketer', 'agent', 'public_widget', 'whatsapp_customer'],
  handoff_to_human: ['superadmin', 'owner', 'admin', 'marketer', 'agent', 'public_widget', 'whatsapp_customer'],
  send_information: ['superadmin', 'owner', 'admin', 'marketer', 'agent', 'public_widget', 'whatsapp_customer'],
  delete_crm_record: ['superadmin', 'owner', 'admin'],
  view_payroll_records: ['superadmin', 'owner']
};

export function authorizeToolCall({ user, tenantId, channel = 'dashboard', toolName, agentAllowedTools = [] }) {
  // Public channels use strictly scoped tenant service role, never employee OAuth
  const effectiveRole =
    channel === 'web_widget' ? 'public_widget'
      : channel === 'whatsapp' ? 'whatsapp_customer'
        : (user?.role || 'guest');

  // 1. Agent allowlist check
  if (Array.isArray(agentAllowedTools) && agentAllowedTools.length > 0 && !agentAllowedTools.includes(toolName)) {
    logger.warn('[Authz] Tool denied by agent allowlist', { tenantId, role: effectiveRole, toolName });
    return { allowed: false, statusCode: 403, reason: `Tool '${toolName}' is not enabled for this agent.` };
  }

  // 2. Role permission check
  const allowedRoles = TOOL_PERMISSIONS[toolName];
  if (!allowedRoles) {
    logger.warn('[Authz] Unknown or unregistered tool denied', { tenantId, role: effectiveRole, toolName });
    return { allowed: false, statusCode: 403, reason: `Tool '${toolName}' is not registered.` };
  }

  if (!allowedRoles.includes(effectiveRole)) {
    logger.warn('[Authz] Tool denied by RBAC', { tenantId, userId: user?.id, role: effectiveRole, toolName });
    return {
      allowed: false,
      statusCode: 403,
      reason: `Forbidden: Role '${effectiveRole}' is not authorized to execute '${toolName}'.`
    };
  }

  logger.info('[Authz] Tool authorized', { tenantId, userId: user?.id || null, role: effectiveRole, toolName });
  return { allowed: true, effectiveRole };
}

/**
 * Resource-level ownership check (e.g., Sales/Marketer can only modify their own assigned leads unless admin/owner)
 */
export function authorizeResourceAccess({ user, tenantId, resourceTenantId, resourceOwnerId }) {
  if (!user) {
    return { allowed: false, statusCode: 401, reason: 'Authentication required.' };
  }
  if (Number(tenantId) !== Number(resourceTenantId) && user.role !== 'superadmin') {
    return { allowed: false, statusCode: 403, reason: 'Forbidden: Cross-tenant resource access denied.' };
  }
  if (['superadmin', 'owner', 'admin'].includes(user.role)) {
    return { allowed: true };
  }
  if (resourceOwnerId && Number(resourceOwnerId) !== Number(user.id)) {
    return { allowed: false, statusCode: 403, reason: 'Forbidden: You can only access records assigned to you.' };
  }
  return { allowed: true };
}

export default {
  TOOL_PERMISSIONS,
  authorizeToolCall,
  authorizeResourceAccess
};
