import { Router, Request } from 'express';
import crypto from 'node:crypto';
import { processChatConversation } from '../ai/orchestrator.js';
import { db } from '../db/database.js';
import { extractAndVerifyToken } from '../middleware/auth.js';

export const chatRouter = Router();

function ensureChatPrivacySchema() {
  try {
    db.exec('ALTER TABLE conversations ADD COLUMN session_secret_hash TEXT DEFAULT NULL');
  } catch {}
  try {
    db.exec('ALTER TABLE conversations ADD COLUMN session_expires_at INTEGER DEFAULT NULL');
  } catch {}
}
ensureChatPrivacySchema();

function getChatSessionTtlSec(): number {
  const n = Number(process.env.CHAT_SESSION_TTL_SEC || 604800);
  return Number.isFinite(n) && n >= 60 ? n : 604800;
}

function hashSessionSecret(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

function verifyChatSessionOwnership(
  req: Request,
  conv: { session_secret_hash?: string | null; session_expires_at?: number | null; website_id?: string | null }
): { ok: boolean; expired?: boolean; code?: string } {
  const authUser = extractAndVerifyToken(req);
  if (authUser) {
    if (authUser.role === 'SUPER_ADMIN') return { ok: true };
    if (authUser.tenantId && conv.website_id && authUser.tenantId === conv.website_id) return { ok: true };
  }
  const providedSecret = String(req.headers['x-chat-session-secret'] || '').trim();
  if (providedSecret && conv.session_secret_hash) {
    const providedHash = Buffer.from(hashSessionSecret(providedSecret), 'utf8');
    const storedHash = Buffer.from(String(conv.session_secret_hash), 'utf8');
    if (providedHash.length === storedHash.length && crypto.timingSafeEqual(providedHash, storedHash)) {
      const now = Math.floor(Date.now() / 1000);
      if (conv.session_expires_at && now > Number(conv.session_expires_at)) {
        return { ok: false, expired: true, code: 'SESSION_EXPIRED' };
      }
      return { ok: true };
    }
  }
  return { ok: false, code: 'SESSION_SECRET_REQUIRED' };
}

// Main Multi-Tenant Chat Endpoint
chatRouter.post('/', async (req, res) => {
  try {
    ensureChatPrivacySchema();
    const { websiteId, sessionId, customerName, phone, message } = req.body;
    if (!message || typeof message !== 'string') {
      res.status(400).json({ success: false, error: 'Message is required.' });
      return;
    }

    let isNewSession = false;
    let effectiveSessionId = sessionId ? String(sessionId).trim() : '';

    if (effectiveSessionId) {
      const existing = db.prepare('SELECT session_secret_hash, session_expires_at, website_id FROM conversations WHERE session_id = ?').get(effectiveSessionId) as any;
      if (existing) {
        const ownership = verifyChatSessionOwnership(req, existing);
        if (!ownership.ok) {
          res.status(ownership.expired ? 401 : 403).json({
            success: false,
            code: ownership.code,
            error: ownership.expired
              ? 'Chat session expired. Please start a new session.'
              : 'Forbidden: Valid X-Chat-Session-Secret or authorized staff token required.'
          });
          return;
        }
      } else {
        isNewSession = true;
      }
    } else {
      effectiveSessionId = 'CHAT-' + crypto.randomUUID();
      isNewSession = true;
    }

    const response = await processChatConversation({
      websiteId: websiteId || (req.body as any).website || 'gcm-enterprises',
      sessionId: effectiveSessionId,
      customerName,
      phone,
      message
    });

    let issuedSecret: string | undefined;
    let sessionExpiresAt: number | undefined;
    const finalSessionId = response?.sessionId || effectiveSessionId;
    if (isNewSession && finalSessionId) {
      issuedSecret = crypto.randomBytes(24).toString('hex');
      sessionExpiresAt = Math.floor(Date.now() / 1000) + getChatSessionTtlSec();
      db.prepare('UPDATE conversations SET session_secret_hash = ?, session_expires_at = ? WHERE session_id = ?').run(
        hashSessionSecret(issuedSecret),
        sessionExpiresAt,
        finalSessionId
      );
    }

    res.json({
      success: true,
      ...response,
      ...(issuedSecret ? { sessionSecret: issuedSecret, sessionExpiresAt } : {})
    });
  } catch (error: any) {
    console.error('Chat error:', error);
    res.status(500).json({ success: false, error: error.message || 'Internal AI engine error' });
  }
});

// Fetch conversation history (Enforces customer session secret or tenant-scoped staff auth)
chatRouter.get('/history/:sessionId', (req, res) => {
  try {
    ensureChatPrivacySchema();
    const conv = db.prepare('SELECT * FROM conversations WHERE session_id = ?').get(req.params.sessionId) as any;
    if (!conv) {
      res.status(404).json({ success: false, error: 'Conversation not found' });
      return;
    }
    const ownership = verifyChatSessionOwnership(req, conv);
    if (!ownership.ok) {
      res.status(ownership.expired ? 401 : 403).json({
        success: false,
        code: ownership.code,
        error: ownership.expired
          ? 'Chat session expired. Please start a new session.'
          : 'Forbidden: Valid X-Chat-Session-Secret or authorized staff token required.'
      });
      return;
    }
    const { session_secret_hash: _redacted, ...safeConv } = conv;
    res.json({ success: true, conversation: safeConv, messages: JSON.parse(conv.messages || '[]') });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});
