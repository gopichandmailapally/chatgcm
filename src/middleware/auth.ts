/**
 * Chat GCM — Enterprise Authentication & Role-Based Access Control (RBAC) Middleware
 * Strictly adheres to Phase 1: Critical Security Hardening (P0)
 * 
 * Roles:
 * 1. SUPER_ADMIN: Full system control across all tenants, pricing, and administrative configs.
 * 2. TENANT_ADMIN: Full control within their assigned website/tenant. Cannot view other tenants or edit global rates.
 * 3. SALES_MANAGER: Lead management, quotation creation/editing, team oversight.
 * 4. SALES_AGENT: Assigned lead management and draft quotation creation.
 * 5. AUDITOR: Read-only access to stats, leads, price logs. No write/mutate permissions.
 */

import { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import { db } from '../db/database.js';
import { verifyAdminSessionToken } from '../api/auth-otp-service.js';

export type UserRole = 'SUPER_ADMIN' | 'TENANT_ADMIN' | 'SALES_MANAGER' | 'SALES_AGENT' | 'AUDITOR';

export interface AuthenticatedUser {
  id: string;
  username: string;
  role: UserRole;
  tenantId?: string | null;
  displayName: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Extracts and verifies bearer or API key tokens.
 * Fails closed when ADMIN_API_KEY is unset or weak, and rejects query-string tokens by default.
 */
export function extractAndVerifyToken(req: Request, opts?: { allowQueryToken?: boolean }): AuthenticatedUser | null {
  const authHeader = req.headers['authorization'];
  const apiKeyHeader = (req.headers['x-admin-key'] || req.headers['x-api-key']) as string | undefined;
  const queryToken = opts?.allowQueryToken ? (req.query?.token as string | undefined) : undefined;

  let rawToken: string | undefined;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.slice(7).trim();
  } else if (apiKeyHeader) {
    rawToken = apiKeyHeader.trim();
  } else if (queryToken) {
    rawToken = queryToken.trim();
  }

  if (!rawToken) {
    return null;
  }

  // 1. Environment Master Super Admin Key check (fail-closed: must be configured & >= 32 chars; never via query string)
  const envMasterKey = (process.env.ADMIN_API_KEY || '').trim();
  if (!queryToken && envMasterKey.length >= 32 && timingSafeEqualStr(rawToken, envMasterKey)) {
    return {
      id: 'SUPER_ADMIN_MASTER',
      username: 'master_admin',
      role: 'SUPER_ADMIN',
      tenantId: null,
      displayName: 'Managing Director / Owner (Gopichand)'
    };
  }

  // 1B. OTP-verified Session Token Lookup (2h Web / Permanent Mobile)
  const otpSess = verifyAdminSessionToken(rawToken);
  if (otpSess) return otpSess as any;

  // 2. Database API Token Lookup (SHA-256 hashed storage)
  try {
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const tokenRow = db.prepare(`
      SELECT t.*, u.username, u.display_name, u.role as user_role, u.tenant_id as user_tenant_id, u.is_active
      FROM admin_api_tokens t
      LEFT JOIN admin_users u ON t.user_id = u.id
      WHERE t.token_hash = ?
    `).get(tokenHash) as any;

    if (tokenRow) {
      // Check expiration
      if (tokenRow.expires_at && new Date(tokenRow.expires_at) < new Date()) {
        return null;
      }
      // Check user active status if tied to a user
      if (tokenRow.user_id && tokenRow.is_active === 0) {
        return null;
      }

      return {
        id: tokenRow.user_id || tokenRow.id,
        username: tokenRow.username || tokenRow.name,
        role: (tokenRow.user_role || tokenRow.role || 'SALES_AGENT') as UserRole,
        tenantId: tokenRow.user_tenant_id || tokenRow.tenant_id || null,
        displayName: tokenRow.display_name || tokenRow.name
      };
    }
  } catch (err) {
    console.error('[Auth Middleware] Database token lookup error:', err);
  }

  return null;
}

/**
 * Mandatory authentication gate: Default-deny
 */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const user = extractAndVerifyToken(req);
  if (!user) {
    res.status(401).json({
      success: false,
      error: 'Unauthorized: Valid authentication credential required for this administrative endpoint.'
    });
    return;
  }

  req.user = user;

  // Auditor write protection
  if (user.role === 'AUDITOR' && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    res.status(403).json({
      success: false,
      error: 'Forbidden: Auditor role has read-only privileges.'
    });
    return;
  }

  next();
}

/**
 * Enforce minimum role-based permissions
 */
export function requireRole(allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Unauthorized: Authentication required.' });
      return;
    }

    if (req.user.role === 'SUPER_ADMIN') {
      next();
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        error: `Forbidden: User role '${req.user.role}' lacks permission. Required: [${allowedRoles.join(', ')}]`
      });
      return;
    }

    next();
  };
}

/**
 * Enforces strict multi-tenant data isolation (fail-closed for non-SUPER_ADMIN without tenantId)
 */
export function requireTenantScope(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: 'Unauthorized: Authentication required.' });
    return;
  }

  // Super Admin can access all tenants
  if (req.user.role === 'SUPER_ADMIN') {
    next();
    return;
  }

  // Non-super-admin users must have a bound server-side tenantId
  if (!req.user.tenantId) {
    res.status(403).json({
      success: false,
      error: 'Forbidden: Account is not bound to an authorized tenant.'
    });
    return;
  }

  const headerWebsiteId = req.headers['x-website-id'] as string | undefined;
  const targetTenant = req.params.tenantId || req.params.websiteId || req.query.websiteId || req.query.tenantId || req.body?.websiteId || req.body?.tenantId || headerWebsiteId;
  if (targetTenant && String(targetTenant) !== req.user.tenantId) {
    res.status(403).json({
      success: false,
      error: `Forbidden: Cross-tenant access denied. User restricted to tenant '${req.user.tenantId}'.`
    });
    return;
  }

  next();
}

/**
 * Returns the authenticated server-side tenant scope for SQL filtering.
 * SUPER_ADMIN may optionally filter by a requested tenantId or see all (null).
 * Non-SUPER_ADMIN always receives their bound req.user.tenantId.
 */
export function getEffectiveTenantId(req: Request, requestedTenantId?: string | null): string | null {
  if (!req.user) return '__UNAUTHENTICATED__';
  if (req.user.role === 'SUPER_ADMIN') {
    return requestedTenantId ? String(requestedTenantId) : null;
  }
  return req.user.tenantId || '__UNBOUND_TENANT__';
}
