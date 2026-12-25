import fs from 'node:fs';
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { Request, Response } from 'express';
import { db } from '../db/database.js';

const MAIL_CONFIG_PATH = '/var/www/gcm.enterprises/mail-config.php';

function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(plain: string, stored: string): boolean {
  const parts = String(stored || '').split(':');
  if (parts.length !== 2) return false;
  const [salt, expected] = parts;
  const derived = crypto.scryptSync(plain, salt, 64);
  const expectedBuf = Buffer.from(expected, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export function ensureOtpSessionTables() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_credentials (
      username TEXT PRIMARY KEY,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      user_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS auth_rate_limits (
      rate_key TEXT PRIMARY KEY,
      attempts INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER NOT NULL DEFAULT 0,
      window_start INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS admin_otp_challenges (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      role TEXT NOT NULL,
      user_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      code TEXT NOT NULL,
      purpose TEXT NOT NULL DEFAULT 'login',
      attempts INTEGER NOT NULL DEFAULT 0,
      platform TEXT NOT NULL DEFAULT 'web',
      device_id TEXT,
      device_label TEXT,
      expires_at INTEGER NOT NULL,
      verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS admin_sessions (
      token_hash TEXT PRIMARY KEY,
      token_preview TEXT NOT NULL,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      role TEXT NOT NULL,
      display_name TEXT NOT NULL,
      platform TEXT NOT NULL DEFAULT 'web',
      device_id TEXT,
      device_label TEXT,
      ip_address TEXT,
      expires_at INTEGER,
      last_active_at INTEGER NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_admin_sessions_user ON admin_sessions(username);
  `);

  // Safe migrations for existing admin_otp_challenges
  for (const col of [
    "ALTER TABLE admin_otp_challenges ADD COLUMN purpose TEXT NOT NULL DEFAULT 'login'",
    "ALTER TABLE admin_otp_challenges ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0"
  ]) {
    try { db.exec(col); } catch {}
  }

  // Provision initial owner ONLY when explicit INITIAL_OWNER_PASSWORD env var is set (fail closed, never seed hardcoded defaults)
  const cnt = (db.prepare("SELECT COUNT(*) as c FROM admin_credentials").get() as any)?.c || 0;
  if (cnt === 0) {
    const initPass = (process.env.INITIAL_OWNER_PASSWORD || '').trim();
    if (initPass.length >= 12) {
      const ins = db.prepare(`INSERT OR IGNORE INTO admin_credentials (username, password_hash, role, user_id, display_name) VALUES (?, ?, ?, ?, ?)`);
      ins.run('gopichand', hashPassword(initPass), 'SUPER_ADMIN', 'usr_owner_gopichand', 'Gopichand (Master Admin / Owner)');
    } else {
      console.warn('⚠️ [Auth] admin_credentials is empty and INITIAL_OWNER_PASSWORD (>=12 chars) is not set; password login fails closed until provisioned.');
    }
  }
}

function getClientIp(req: Request): string {
  return String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
}

function checkRateLimit(rateKey: string): { allowed: boolean; retryAfter?: number } {
  const now = Math.floor(Date.now() / 1000);
  const row = db.prepare(`SELECT * FROM auth_rate_limits WHERE rate_key = ?`).get(rateKey) as any;
  if (!row) return { allowed: true };
  if (row.locked_until > now) return { allowed: false, retryAfter: row.locked_until - now };
  if (now - row.window_start > 900) {
    db.prepare(`DELETE FROM auth_rate_limits WHERE rate_key = ?`).run(rateKey);
    return { allowed: true };
  }
  return { allowed: true };
}

function recordFailedAttempt(rateKey: string) {
  const now = Math.floor(Date.now() / 1000);
  const row = db.prepare(`SELECT * FROM auth_rate_limits WHERE rate_key = ?`).get(rateKey) as any;
  if (!row || now - row.window_start > 900) {
    db.prepare(`INSERT OR REPLACE INTO auth_rate_limits (rate_key, attempts, locked_until, window_start) VALUES (?, 1, 0, ?)`).run(rateKey, now);
    return;
  }
  const next = Number(row.attempts) + 1;
  const lockedUntil = next >= 6 ? now + 900 : 0; // Lock 15 mins after 6 failed attempts
  db.prepare(`UPDATE auth_rate_limits SET attempts = ?, locked_until = ? WHERE rate_key = ?`).run(next, lockedUntil, rateKey);
}

function clearRateLimit(rateKey: string) {
  db.prepare(`DELETE FROM auth_rate_limits WHERE rate_key = ?`).run(rateKey);
}

function parsePhpMailConfig() {
  const fallback = {
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    fromEmail: process.env.SMTP_FROM || '',
    fromName: 'ChatGCM Security',
    recipient: process.env.ADMIN_OTP_EMAIL || ''
  };
  try {
    if (!fs.existsSync(MAIL_CONFIG_PATH)) return fallback;
    const raw = fs.readFileSync(MAIL_CONFIG_PATH, 'utf8');
    const getDef = (name: string) => {
      const m = raw.match(new RegExp(`define\\(\\s*['"]${name}['"]\\s*,\\s*['"]([^'"]*)['"]|define\\(\\s*['"]${name}['"]\\s*,\\s*(\\d+)`));
      return m ? (m[1] ?? m[2] ?? '') : '';
    };
    return {
      host: getDef('MAIL_HOST') || fallback.host,
      port: Number(getDef('MAIL_PORT') || fallback.port),
      user: getDef('MAIL_USERNAME') || fallback.user,
      pass: getDef('MAIL_PASSWORD') || fallback.pass,
      fromEmail: getDef('MAIL_FROM_EMAIL') || fallback.user,
      fromName: getDef('MAIL_FROM_NAME') || 'ChatGCM Security',
      recipient: getDef('MAIL_RECIPIENT') || getDef('MAIL_USERNAME') || fallback.recipient
    };
  } catch {
    return fallback;
  }
}

export async function sendOtpEmail(code: string, username: string, deviceLabel: string, purpose: string = 'login', targetEmail?: string) {
  const cfg = parsePhpMailConfig();
  if (!cfg.user || !cfg.pass || !cfg.recipient) throw new Error('Email service not configured.');
  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465,
    auth: { user: cfg.user, pass: cfg.pass }
  });
  const titleMap: Record<string, string> = {
    login: 'Sign-In Verification Code',
    reset: 'Account Recovery & Password Reset Code',
    password_change: 'Password Update Confirmation Code'
  };
  const title = titleMap[purpose] || 'Security Verification Code';

  const html = `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#050a18;margin:0;padding:28px;">
  <div style="max-width:480px;margin:0 auto;background:#0b142c;border:1px solid rgba(0,229,255,0.28);border-radius:20px;padding:34px;text-align:center;color:#fff;">
    <h2 style="margin:0 0 6px;color:#00e5ff;">${title}</h2>
    <p style="color:#94a3b8;margin:0 0 22px;font-size:13.5px;">Account: <strong>${username}</strong> &bull; ${deviceLabel}</p>
    <div style="background:rgba(37,99,235,0.18);border:2px solid #00e5ff;border-radius:14px;padding:18px;margin-bottom:20px;">
      <div style="font-size:40px;font-weight:900;letter-spacing:10px;font-family:monospace;color:#ffffff;">${code}</div>
      <div style="color:#38bdf8;font-size:12.5px;margin-top:8px;font-weight:700;">Expires in 10 minutes</div>
    </div>
    <p style="color:#64748b;font-size:12px;margin:0;">If you did not initiate this request, ignore this email and revoke active sessions immediately.</p>
  </div></body></html>`;

  await transporter.sendMail({
    from: `"${cfg.fromName}" <${cfg.fromEmail || cfg.user}>`,
    to: targetEmail || cfg.recipient,
    subject: `ChatGCM Verification Code: ${code}`,
    html
  });
}

export function verifyAdminSessionToken(rawToken: string) {
  ensureOtpSessionTables();
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const row = db.prepare(`SELECT * FROM admin_sessions WHERE token_hash = ?`).get(tokenHash) as any;
  if (!row) return null;
  const now = Math.floor(Date.now() / 1000);
  if (row.expires_at && now > Number(row.expires_at)) {
    db.prepare(`DELETE FROM admin_sessions WHERE token_hash = ?`).run(tokenHash);
    return null;
  }
  db.prepare(`UPDATE admin_sessions SET last_active_at = ? WHERE token_hash = ?`).run(now, tokenHash);
  return {
    id: row.user_id,
    username: row.username,
    role: row.role,
    tenantId: null,
    displayName: row.display_name
  };
}

export function validateCredentials(username: string, password: string) {
  ensureOtpSessionTables();
  const masterKey = (process.env.ADMIN_API_KEY || '').trim();
  const cleanUser = String(username || '').trim().toLowerCase();
  const cleanPass = String(password || '').trim();

  if (masterKey.length >= 32) {
    const userBuf = Buffer.from(cleanUser, 'utf8');
    const passBuf = Buffer.from(cleanPass, 'utf8');
    const keyBuf = Buffer.from(masterKey, 'utf8');
    const userMatches = userBuf.length === keyBuf.length && crypto.timingSafeEqual(userBuf, keyBuf);
    const passMatches = passBuf.length === keyBuf.length && crypto.timingSafeEqual(passBuf, keyBuf);
    if (userMatches || passMatches) {
      return { id: 'usr_owner_gopichand', username: 'gopichand', role: 'SUPER_ADMIN', displayName: 'Gopichand (Master Admin / Owner)' };
    }
  }

  const mappedUser = (cleanUser === 'admin' || cleanUser === 'owner' || cleanUser === '9912399224') ? 'gopichand' : cleanUser;
  const cred = db.prepare(`SELECT * FROM admin_credentials WHERE username = ?`).get(mappedUser) as any;
  if (cred && verifyPasswordHash(cleanPass, cred.password_hash)) {
    return { id: cred.user_id, username: cred.username, role: cred.role, displayName: cred.display_name };
  }
  return null;
}

export async function handleAdminLoginWithOtp(req: Request, res: Response) {
  try {
    ensureOtpSessionTables();
    const ip = getClientIp(req);
    const rl = checkRateLimit(`login:${ip}`);
    if (!rl.allowed) {
      return res.status(429).json({ success: false, error: `Too many attempts. Try again in ${Math.ceil((rl.retryAfter || 60) / 60)} minutes.` });
    }

    const { username, password, pin, key, platform, device_id, device_label } = req.body || {};
    const user = validateCredentials(username || '', password || pin || key || '');
    if (!user) {
      recordFailedAttempt(`login:${ip}`);
      return res.status(401).json({ success: false, error: 'Invalid credentials.' });
    }

    clearRateLimit(`login:${ip}`);
    const plat = String(platform || 'web').toLowerCase() === 'mobile' ? 'mobile' : 'web';
    const devLabel = String(device_label || req.headers['user-agent'] || 'Browser').slice(0, 90);
    const devId = String(device_id || 'dev_' + crypto.randomBytes(6).toString('hex'));
    const code = String(crypto.randomInt(100000, 999999));
    const challengeId = 'OTP-' + crypto.randomBytes(12).toString('hex');
    const expiresAt = Math.floor(Date.now() / 1000) + 600;

    db.prepare(`
      INSERT INTO admin_otp_challenges (id, username, role, user_id, display_name, code, purpose, platform, device_id, device_label, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, 'login', ?, ?, ?, ?)
    `).run(challengeId, user.username, user.role, user.id, user.displayName, code, plat, devId, devLabel, expiresAt);

    await sendOtpEmail(code, user.username, devLabel, 'login');
    return res.json({
      success: true,
      otp_required: true,
      challenge_id: challengeId,
      expires_in_seconds: 600
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Authentication failed' });
  }
}

export function handleVerifyOtp(req: Request, res: Response) {
  try {
    ensureOtpSessionTables();
    const { challenge_id, code, platform, device_id, device_label } = req.body || {};
    const cleanCode = String(code || '').trim();
    const row = db.prepare(`SELECT * FROM admin_otp_challenges WHERE id = ? AND verified = 0 AND purpose = 'login'`).get(String(challenge_id || '')) as any;
    if (!row) {
      return res.status(400).json({ success: false, error: 'Verification session expired. Please sign in again.' });
    }
    const now = Math.floor(Date.now() / 1000);
    if (now > Number(row.expires_at)) {
      return res.status(400).json({ success: false, error: 'Verification code expired. Request a new code.' });
    }
    if (Number(row.attempts || 0) >= 5) {
      return res.status(429).json({ success: false, error: 'Too many invalid codes. Please sign in again.' });
    }
    if (row.code !== cleanCode) {
      db.prepare(`UPDATE admin_otp_challenges SET attempts = attempts + 1 WHERE id = ?`).run(row.id);
      return res.status(401).json({ success: false, error: 'Invalid 6-digit verification code.' });
    }

    db.prepare(`UPDATE admin_otp_challenges SET verified = 1 WHERE id = ?`).run(row.id);
    const plat = String(platform || row.platform || 'web').toLowerCase() === 'mobile' ? 'mobile' : 'web';
    const rawToken = 'gcm_sess_' + crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = plat === 'web' ? now + 7200 : null;
    const ip = getClientIp(req);

    db.prepare(`
      INSERT INTO admin_sessions (token_hash, token_preview, user_id, username, role, display_name, platform, device_id, device_label, ip_address, expires_at, last_active_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(tokenHash, rawToken.slice(0, 14) + '...', row.user_id, row.username, row.role, row.display_name, plat, device_id || row.device_id || '', device_label || row.device_label || plat, ip, expiresAt, now);

    return res.json({
      success: true,
      token: rawToken,
      role: row.role,
      platform: plat,
      expires_at: expiresAt,
      user: { id: row.user_id, username: row.username, displayName: row.display_name }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Verification failed' });
  }
}

export async function handleResendOtp(req: Request, res: Response) {
  try {
    ensureOtpSessionTables();
    const { challenge_id } = req.body || {};
    const row = db.prepare(`SELECT * FROM admin_otp_challenges WHERE id = ? AND verified = 0`).get(String(challenge_id || '')) as any;
    if (!row) return res.status(400).json({ success: false, error: 'Session expired. Please sign in again.' });
    const newCode = String(crypto.randomInt(100000, 999999));
    const newExp = Math.floor(Date.now() / 1000) + 600;
    db.prepare(`UPDATE admin_otp_challenges SET code = ?, expires_at = ?, attempts = 0 WHERE id = ?`).run(newCode, newExp, row.id);
    await sendOtpEmail(newCode, row.username, row.device_label || 'Device', row.purpose || 'login');
    return res.json({ success: true, expires_in_seconds: 600 });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to resend code' });
  }
}

// ── Forgot Username / Password (Email Confirmation + OTP Reset) ──────────
export async function handleForgotRequest(req: Request, res: Response) {
  try {
    ensureOtpSessionTables();
    const ip = getClientIp(req);
    const rl = checkRateLimit(`forgot:${ip}`);
    if (!rl.allowed) {
      return res.status(429).json({ success: false, error: 'Too many recovery attempts. Please wait 15 minutes.' });
    }
    recordFailedAttempt(`forgot:${ip}`);

    const emailInput = String(req.body?.email || '').trim().toLowerCase();
    const cfg = parsePhpMailConfig();
    const allowedEmails = new Set([
      String(cfg.recipient || '').trim().toLowerCase(),
      'gcmsafetynets@gmail.com',
      'gopichandmailapally@gmail.com'
    ].filter(Boolean));

    if (!emailInput || !allowedEmails.has(emailInput)) {
      return res.status(400).json({ success: false, error: 'Entered email does not match our authorized administrator email.' });
    }

    const code = String(crypto.randomInt(100000, 999999));
    const challengeId = 'RST-' + crypto.randomBytes(12).toString('hex');
    const expiresAt = Math.floor(Date.now() / 1000) + 600;
    db.prepare(`
      INSERT INTO admin_otp_challenges (id, username, role, user_id, display_name, code, purpose, platform, device_label, expires_at)
      VALUES (?, 'gopichand', 'SUPER_ADMIN', 'usr_owner_gopichand', 'Gopichand', ?, 'reset', 'web', ?, ?)
    `).run(challengeId, code, `Recovery (${ip})`, expiresAt);

    await sendOtpEmail(code, 'gopichand', `IP: ${ip}`, 'reset', emailInput);
    return res.json({ success: true, challenge_id: challengeId, expires_in_seconds: 600 });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Recovery failed' });
  }
}

export function handleForgotReset(req: Request, res: Response) {
  try {
    ensureOtpSessionTables();
    const { challenge_id, code, new_password } = req.body || {};
    const cleanCode = String(code || '').trim();
    const newPass = String(new_password || '').trim();

    const row = db.prepare(`SELECT * FROM admin_otp_challenges WHERE id = ? AND verified = 0 AND purpose = 'reset'`).get(String(challenge_id || '')) as any;
    if (!row) return res.status(400).json({ success: false, error: 'Recovery session expired.' });
    const now = Math.floor(Date.now() / 1000);
    if (now > Number(row.expires_at)) return res.status(400).json({ success: false, error: 'Verification code expired.' });
    if (Number(row.attempts || 0) >= 5) return res.status(429).json({ success: false, error: 'Too many invalid codes.' });
    if (row.code !== cleanCode) {
      db.prepare(`UPDATE admin_otp_challenges SET attempts = attempts + 1 WHERE id = ?`).run(row.id);
      return res.status(401).json({ success: false, error: 'Invalid 6-digit verification code.' });
    }
    if (newPass.length < 6) return res.status(400).json({ success: false, error: 'New password must be at least 6 characters.' });

    db.prepare(`UPDATE admin_otp_challenges SET verified = 1 WHERE id = ?`).run(row.id);
    db.prepare(`UPDATE admin_credentials SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE username = ?`).run(hashPassword(newPass), row.username);
    // Invalidate all existing sessions on password reset
    db.prepare(`DELETE FROM admin_sessions WHERE username = ?`).run(row.username);

    return res.json({ success: true, username: row.username, message: 'Password updated successfully. You can now sign in.' });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Reset failed' });
  }
}

// ── Authenticated Admin Profile Password Change (Requires Email OTP) ───────
export async function handleProfileRequestOtp(req: Request, res: Response) {
  try {
    ensureOtpSessionTables();
    const user = (req as any).user;
    const uname = String(user?.username || 'gopichand');
    const cfg = parsePhpMailConfig();
    const code = String(crypto.randomInt(100000, 999999));
    const challengeId = 'PWD-' + crypto.randomBytes(12).toString('hex');
    const expiresAt = Math.floor(Date.now() / 1000) + 600;
    db.prepare(`
      INSERT INTO admin_otp_challenges (id, username, role, user_id, display_name, code, purpose, platform, device_label, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, 'password_change', 'web', 'Admin Profile', ?)
    `).run(challengeId, uname, user?.role || 'SUPER_ADMIN', user?.id || 'usr_owner_gopichand', user?.displayName || uname, code, expiresAt);

    const targets = Array.from(new Set([cfg.recipient, 'gopichandmailapally@gmail.com'].filter(Boolean))).join(',');
    await sendOtpEmail(code, uname, 'Admin Profile Security', 'password_change', targets);
    return res.json({ success: true, challenge_id: challengeId, message: '6-digit verification code sent to your registered admin email.' });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to send confirmation code' });
  }
}

export function handleProfileUpdatePassword(req: Request, res: Response) {
  try {
    ensureOtpSessionTables();
    const user = (req as any).user;
    const uname = String(user?.username || 'gopichand');
    const { challenge_id, code, new_password, new_username } = req.body || {};
    const newPass = String(new_password || '').trim();
    const newUname = String(new_username || '').trim().toLowerCase();
    const row = db.prepare(`SELECT * FROM admin_otp_challenges WHERE id = ? AND verified = 0 AND purpose = 'password_change' AND username = ?`).get(String(challenge_id || ''), uname) as any;
    if (!row) return res.status(400).json({ success: false, error: 'Verification session expired.' });
    if (Math.floor(Date.now() / 1000) > Number(row.expires_at)) return res.status(400).json({ success: false, error: 'Code expired.' });
    if (row.code !== String(code || '').trim()) return res.status(401).json({ success: false, error: 'Invalid verification code.' });
    if (!newPass && !newUname) return res.status(400).json({ success: false, error: 'Enter a new username or new password.' });
    if (newPass && newPass.length < 6) return res.status(400).json({ success: false, error: 'Password must be at least 6 characters.' });

    db.prepare(`UPDATE admin_otp_challenges SET verified = 1 WHERE id = ?`).run(row.id);
    if (newPass) {
      db.prepare(`UPDATE admin_credentials SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE username = ?`).run(hashPassword(newPass), uname);
    }
    if (newUname && newUname !== uname) {
      db.prepare(`UPDATE admin_credentials SET username = ?, updated_at = CURRENT_TIMESTAMP WHERE username = ?`).run(newUname, uname);
      db.prepare(`UPDATE admin_sessions SET username = ? WHERE username = ?`).run(newUname, uname);
    }
    return res.json({ success: true, username: newUname || uname, message: 'Credentials updated securely!' });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Update failed' });
  }
}


export function handleProfileUpdateCredentials(req: Request, res: Response) {
  try {
    ensureOtpSessionTables();
    const user = (req as any).user;
    const uname = String(user?.username || 'gopichand');
    const { new_username, new_password } = req.body || {};
    const newPass = String(new_password || '').trim();
    const newUname = String(new_username || '').trim().toLowerCase();
    if (!newPass && !newUname) {
      return res.status(400).json({ success: false, error: 'Enter a new username or new password.' });
    }
    if (newPass && newPass.length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters.' });
    }
    if (newPass) {
      db.prepare(`UPDATE admin_credentials SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE username = ?`).run(hashPassword(newPass), uname);
    }
    if (newUname && newUname !== uname) {
      db.prepare(`UPDATE admin_credentials SET username = ?, updated_at = CURRENT_TIMESTAMP WHERE username = ?`).run(newUname, uname);
      db.prepare(`UPDATE admin_sessions SET username = ? WHERE username = ?`).run(newUname, uname);
    }
    return res.json({ success: true, username: newUname || uname, message: 'Profile & credentials updated successfully!' });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Update failed' });
  }
}
