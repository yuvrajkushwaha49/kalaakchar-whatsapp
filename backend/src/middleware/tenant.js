/**
 * Multi-Tenant and RBAC Authorization Middleware
 */

export function requireTenant(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      error: { message: 'Authentication required.', code: 'UNAUTHORIZED' }
    });
  }

  // Only superadmin may explicitly switch tenant context via x-tenant-id header
  const targetBusinessHeader = req.headers['x-tenant-id'];
  if (targetBusinessHeader) {
    if (req.user.role !== 'superadmin') {
      return res.status(403).json({
        success: false,
        error: {
          message: 'Forbidden: Cross-tenant header override is not permitted for your role.',
          code: 'FORBIDDEN_TENANT_OVERRIDE'
        }
      });
    }
    const parsedHeader = Number(targetBusinessHeader);
    if (!Number.isInteger(parsedHeader) || parsedHeader <= 0) {
      return res.status(400).json({
        success: false,
        error: { message: 'Invalid x-tenant-id header.', code: 'INVALID_TENANT_ID' }
      });
    }
    req.businessId = parsedHeader;
    return next();
  }

  // Superadmin has global access across tenants: default to Business #1 if no tenant assigned
  if (req.user.role === 'superadmin' && !req.businessId) {
    req.businessId = 1;
    return next();
  }

  // Non-superadmin users MUST have an authenticated business_id from the database
  if (!req.businessId) {
    return res.status(403).json({
      success: false,
      error: {
        message: 'Forbidden: No tenant workspace is associated with your account.',
        code: 'NO_TENANT_ASSIGNED'
      }
    });
  }

  next();
}

export function requireSuperAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'superadmin') {
    return res.status(403).json({
      success: false,
      error: { message: 'Access denied. Super Administrator privileges required.', code: 'FORBIDDEN_SUPERADMIN' }
    });
  }
  next();
}

/**
 * Role-Based Access Control matrix
 * Roles: owner, admin, marketer, agent, superadmin
 */
const ROLE_HIERARCHY = {
  superadmin: ['superadmin', 'owner', 'admin', 'marketer', 'agent'],
  owner: ['owner', 'admin', 'marketer', 'agent'],
  admin: ['admin', 'marketer', 'agent'],
  marketer: ['marketer', 'agent'],
  agent: ['agent']
};

export function requireRole(allowedRoles = []) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: { message: 'Authentication required.', code: 'UNAUTHORIZED' }
      });
    }

    if (req.user.role === 'superadmin') {
      return next();
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: {
          message: `Permission denied. Your role (${req.user.role}) does not have permission to perform this action.`,
          code: 'FORBIDDEN_ROLE',
          requiredRoles: allowedRoles
        }
      });
    }

    next();
  };
}

export default {
  requireTenant,
  requireSuperAdmin,
  requireRole
};
