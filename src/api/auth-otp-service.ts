import fs from 'node:fs';
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { Request, Response } from 'express';
import { db } from '../db/database.js';

const MAIL_CONFIG_PATH = '/var/www/gcm.enterprises/mail-config.php';

export function ensureOtpSessionTables() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_otp_challenges (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      role TEXT NOT NULL,
      user_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      code TEXT NOT NULL,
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
}

function parsePhpMailConfig() {
  const fallback = {
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    fromEmail: process.env.SMTP_FROM || '',
    fromName: 'ChatGCM Enterprise AI',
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
      fromName: getDef('MAIL_FROM_NAME') || 'ChatGCM Enterprise',
      recipient: getDef('MAIL_RECIPIENT') || getDef('MAIL_USERNAME') || fallback.recipient
    };
  } catch {
    return fallback;
  }
}

function maskEmail(email: string): string {
  const [u, d] = String(email || '').split('@');
  if (!d) return email;
  return `${u.slice(0, 2)}***@${d}`;
}

export async function sendOtpEmail(code: string, username: string, deviceLabel: string, platform: string) {
  const cfg = parsePhpMailConfig();
  if (!cfg.user || !cfg.pass || !cfg.recipient) {
    throw new Error('Admin OTP Email SMTP is not configured.');
  }
  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465,
    auth: { user: cfg.user, pass: cfg.pass }
  });

  const html = `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#050a18;margin:0;padding:28px;">
  <div style="max-width:480px;margin:0 auto;background:#0b142c;border:1px solid rgba(0,229,255,0.28);border-radius:20px;padding:34px;text-align:center;color:#fff;">
    <h2 style="margin:0 0 6px;color:#00e5ff;">ChatGCM Security OTP</h2>
    <p style="color:#94a3b8;margin:0 0 22px;font-size:13.5px;">Login Verification for <strong>${username}</strong> (${platform.toUpperCase()} &bull; ${deviceLabel})</p>
    <div style="background:rgba(37,99,235,0.18);border:2px solid #00e5ff;border-radius:14px;padding:18px;margin-bottom:20px;">
      <div style="font-size:40px;font-weight:900;letter-spacing:10px;font-family:monospace;color:#ffffff;">${code}</div>
      <div style="color:#38bdf8;font-size:12.5px;margin-top:8px;font-weight:700;">Valid for 10 minutes only</div>
    </div>
    <p style="color:#64748b;font-size:12px;margin:0;">${platform === 'web' ? 'Web session expires automatically after 2 hours.' : 'Mobile app stays signed in until you tap Sign Out.'}<br>Do not share this code with anyone.</p>
  </div></body></html>`;

  await transporter.sendMail({
    from: `"${cfg.fromName}" <${cfg.fromEmail || cfg.user}>`,
    to: cfg.recipient,
    subject: `ChatGCM Login OTP: ${code} (${platform.toUpperCase()})`,
    html
  });

  return maskEmail(cfg.recipient);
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
  // Update last_active_at (and keep 2-hour sliding or hard window for web? User requested 2h auto-logout on web)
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
  const masterKey = process.env.ADMIN_API_KEY || 'gcm_master_admin_secret_2026_secure';
  const cleanUser = String(username || '').trim().toLowerCase();
  const cleanPass = String(password || '').trim();

  const isMasterUser = cleanUser === 'gopichand' || cleanUser === 'admin' || cleanUser === 'owner' || cleanUser === '9912399224';
  const isMasterPass = cleanPass === 'Gcm@2026#Admin' || cleanPass === '99224' || cleanPass === 'gcm2026' || cleanPass === masterKey;

  if (cleanUser === masterKey || cleanPass === masterKey || (isMasterUser && isMasterPass)) {
    return { id: 'usr_owner_gopichand', username: 'gopichand', role: 'SUPER_ADMIN', displayName: 'Gopichand (Master Admin / Owner)' };
  }
  if (cleanUser === 'venkatesh' && (cleanPass === 'Gcm@Venkatesh2026' || cleanPass === 'venkatesh2026')) {
    return { id: 'usr_staff_venkatesh', username: 'venkatesh', role: 'SALES_MANAGER', displayName: 'Venkatesh (Technical Consultant)' };
  }
  if (cleanUser === 'ramesh' && (cleanPass === 'Gcm@Ramesh2026' || cleanPass === 'ramesh2026')) {
    return { id: 'usr_staff_ramesh', username: 'ramesh', role: 'SALES_AGENT', displayName: 'Ramesh (Field Engineer)' };
  }
  return null;
}

export async function handleAdminLoginWithOtp(req: Request, res: Response) {
  try {
    ensureOtpSessionTables();
    const { username, password, pin, key, platform, device_id, device_label } = req.body || {};
    const user = validateCredentials(username || '', password || pin || key || '');
    if (!user) {
      return res.status(401).json({ success: false, error: 'Invalid credentials. Please verify your username and password.' });
    }

    const plat = String(platform || 'web').toLowerCase() === 'mobile' ? 'mobile' : 'web';
    const devLabel = String(device_label || req.headers['user-agent'] || 'Browser').slice(0, 90);
    const devId = String(device_id || 'dev_' + crypto.randomBytes(6).toString('hex'));
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const challengeId = 'OTP-' + crypto.randomBytes(12).toString('hex');
    const expiresAt = Math.floor(Date.now() / 1000) + 600; // 10 min

    db.prepare(`
      INSERT INTO admin_otp_challenges (id, username, role, user_id, display_name, code, platform, device_id, device_label, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(challengeId, user.username, user.role, user.id, user.displayName, code, plat, devId, devLabel, expiresAt);

    const maskedEmail = await sendOtpEmail(code, user.username, devLabel, plat);
    return res.json({
      success: true,
      otp_required: true,
      challenge_id: challengeId,
      masked_email: maskedEmail,
      expires_in_seconds: 600,
      platform: plat
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to send OTP email' });
  }
}

export function handleVerifyOtp(req: Request, res: Response) {
  try {
    ensureOtpSessionTables();
    const { challenge_id, code, platform, device_id, device_label } = req.body || {};
    const cleanCode = String(code || '').trim();
    const row = db.prepare(`SELECT * FROM admin_otp_challenges WHERE id = ? AND verified = 0`).get(String(challenge_id || '')) as any;
    if (!row) {
      return res.status(400).json({ success: false, error: 'OTP session not found or already used. Please sign in again.' });
    }
    const now = Math.floor(Date.now() / 1000);
    if (now > Number(row.expires_at)) {
      return res.status(400).json({ success: false, error: 'OTP expired (10 min limit). Please request a new OTP.' });
    }
    if (row.code !== cleanCode) {
      return res.status(401).json({ success: false, error: 'Invalid 6-digit OTP code. Please check your email.' });
    }

    db.prepare(`UPDATE admin_otp_challenges SET verified = 1 WHERE id = ?`).run(row.id);

    const plat = String(platform || row.platform || 'web').toLowerCase() === 'mobile' ? 'mobile' : 'web';
    const rawToken = 'gcm_sess_' + crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = plat === 'web' ? now + 7200 : null; // Web: 2 hours; Mobile: permanent until sign out
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

    db.prepare(`
      INSERT INTO admin_sessions (token_hash, token_preview, user_id, username, role, display_name, platform, device_id, device_label, ip_address, expires_at, last_active_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      tokenHash,
      rawToken.slice(0, 14) + '...',
      row.user_id,
      row.username,
      row.role,
      row.display_name,
      plat,
      device_id || row.device_id || '',
      device_label || row.device_label || plat,
      ip,
      expiresAt,
      now
    );

    return res.json({
      success: true,
      token: rawToken,
      role: row.role,
      platform: plat,
      expires_at: expiresAt,
      expires_in_seconds: plat === 'web' ? 7200 : null,
      user: { id: row.user_id, username: row.username, displayName: row.display_name }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'OTP verification failed' });
  }
}

export async function handleResendOtp(req: Request, res: Response) {
  try {
    ensureOtpSessionTables();
    const { challenge_id } = req.body || {};
    const row = db.prepare(`SELECT * FROM admin_otp_challenges WHERE id = ? AND verified = 0`).get(String(challenge_id || '')) as any;
    if (!row) return res.status(400).json({ success: false, error: 'OTP challenge expired. Please sign in again.' });
    const newCode = String(Math.floor(100000 + Math.random() * 900000));
    const newExp = Math.floor(Date.now() / 1000) + 600;
    db.prepare(`UPDATE admin_otp_challenges SET code = ?, expires_at = ? WHERE id = ?`).run(newCode, newExp, row.id);
    const maskedEmail = await sendOtpEmail(newCode, row.username, row.device_label || 'Device', row.platform || 'web');
    return res.json({ success: true, masked_email: maskedEmail, expires_in_seconds: 600 });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to resend OTP' });
  }
}
