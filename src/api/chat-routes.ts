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
}
ensureChatPrivacySchema();

function hashSessionSecret(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

function verifyChatSessionOwnership(req: Request, conv: { session_secret_hash?: string | null; website_id?: string | null }): boolean {
  const providedSecret = String(req.headers['x-chat-session-secret'] || '').trim();
  if (providedSecret && conv.session_secret_hash) {
    const providedHash = Buffer.from(hashSessionSecret(providedSecret), 'utf8');
    const storedHash = Buffer.from(String(conv.session_secret_hash), 'utf8');
    if (providedHash.length === storedHash.length && crypto.timingSafeEqual(providedHash, storedHash)) {
      return true;
    }
  }
  const authUser = extractAndVerifyToken(req);
  if (authUser) {
    if (authUser.role === 'SUPER_ADMIN') return true;
    if (authUser.tenantId && conv.website_id && authUser.tenantId === conv.website_id) return true;
  }
  return false;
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
      const existing = db.prepare('SELECT session_secret_hash, website_id FROM conversations WHERE session_id = ?').get(effectiveSessionId) as any;
      if (existing) {
        if (!verifyChatSessionOwnership(req, existing)) {
          res.status(403).json({ success: false, error: 'Forbidden: Valid X-Chat-Session-Secret or authorized staff token required.' });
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
    const finalSessionId = response?.sessionId || effectiveSessionId;
    if (isNewSession && finalSessionId) {
      issuedSecret = crypto.randomBytes(24).toString('hex');
      db.prepare('UPDATE conversations SET session_secret_hash = ? WHERE session_id = ?').run(
        hashSessionSecret(issuedSecret),
        finalSessionId
      );
    }

    res.json({ success: true, ...response, ...(issuedSecret ? { sessionSecret: issuedSecret } : {}) });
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
    if (!verifyChatSessionOwnership(req, conv)) {
      res.status(403).json({ success: false, error: 'Forbidden: Valid X-Chat-Session-Secret or authorized staff token required.' });
      return;
    }
    const { session_secret_hash: _redacted, ...safeConv } = conv;
    res.json({ success: true, conversation: safeConv, messages: JSON.parse(conv.messages || '[]') });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});
