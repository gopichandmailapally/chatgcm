import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import PDFDocument from 'pdfkit';
import puppeteer from 'puppeteer';
import type { BridgeEstimationResult, GenerateEstimationPayload } from './gcm-bridge-client.js';

export function getPrivateEstimationsDir(): string {
  const dir = process.env.PRIVATE_ESTIMATIONS_DIR || path.resolve(process.cwd(), 'data', 'private_estimations');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function sanitizeDocId(docId: string): string {
  return String(docId || `EST-${Date.now()}`).replace(/[^A-Za-z0-9_-]/g, '_');
}

export function getPrivateEstimationPdfPath(docId: string): string | null {
  const safeId = sanitizeDocId(docId);
  if (!safeId) return null;
  const dir = getPrivateEstimationsDir();
  const resolved = path.resolve(dir, `${safeId}.pdf`);
  if (!resolved.startsWith(path.resolve(dir) + path.sep)) return null;
  return resolved;
}

function getSigningSecret(): string {
  return (process.env.DOCUMENT_SIGNING_SECRET || process.env.ADMIN_API_KEY || '').trim();
}

export function createSignedDocumentUrl(
  docId: string,
  recipientPhone: string,
  baseUrl: string = process.env.PUBLIC_BASE_URL || 'https://chatgcm.in',
  ttlSeconds: number = 3600
): string {
  const secret = getSigningSecret();
  if (secret.length < 16) {
    throw new Error('DOCUMENT_SIGNING_SECRET or ADMIN_API_KEY (>=16 chars) is required for signed document URLs.');
  }
  const safeId = sanitizeDocId(docId);
  const recipientLast10 = String(recipientPhone || '').replace(/\D/g, '').slice(-10) || 'internal';
  const exp = Math.floor(Date.now() / 1000) + Math.max(60, ttlSeconds);
  const rHash = crypto.createHash('sha256').update(recipientLast10).digest('hex').slice(0, 16);
  const sig = crypto.createHmac('sha256', secret).update(`${safeId}:${rHash}:${exp}`).digest('hex');
  return `${baseUrl.replace(/\/$/, '')}/api/documents/signed/${encodeURIComponent(safeId)}?exp=${exp}&r=${rHash}&sig=${sig}`;
}

export function verifySignedDocumentToken(
  docId: string,
  exp: number,
  sig: string,
  recipientToken: string = ''
): boolean {
  const secret = getSigningSecret();
  if (secret.length < 16) return false;
  if (!Number.isFinite(exp) || Math.floor(Date.now() / 1000) > exp) return false;
  const safeId = sanitizeDocId(docId);
  const expectedSig = crypto.createHmac('sha256', secret).update(`${safeId}:${recipientToken}:${exp}`).digest('hex');
  const a = Buffer.from(String(sig || ''), 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function renderEstimationPdfFile(
  payload: GenerateEstimationPayload,
  est: BridgeEstimationResult
): Promise<string> {
  const safeId = sanitizeDocId(est.doc_id || `EST-${Date.now()}`);
  const filePath = getPrivateEstimationPdfPath(safeId)!;
  const baseUrl = process.env.PUBLIC_BASE_URL || 'https://chatgcm.in';

  // Primary: Render the EXACT original www.gcm.enterprises estimation page to binary A4 PDF
  const printUrl =
    est.pdf_url ||
    (est.doc_id ? `https://gcm.enterprises/admin/view.php?id=${encodeURIComponent(est.doc_id)}&mode=print` : '');

  if (printUrl) {
    let browser: any = null;
    try {
      browser = await puppeteer.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      });
      const page = await browser.newPage();
      await page.setViewport({ width: 1200, height: 1600, deviceScaleFactor: 2 });
      await page.goto(printUrl, { waitUntil: 'networkidle0', timeout: 25000 });
      await page.addStyleTag({
        content: `.admin-toolbar, .no-print, #adminToolbar { display: none !important; } body { background: #ffffff !important; margin: 0 !important; padding: 0 !important; }`,
      });
      await page.pdf({
        path: filePath,
        format: 'A4',
        printBackground: true,
        margin: { top: '6mm', right: '6mm', bottom: '6mm', left: '6mm' },
      });
      await browser.close();
      if (fs.existsSync(filePath) && fs.statSync(filePath).size > 5000) {
        return createSignedDocumentUrl(safeId, payload?.customer?.phone || '', baseUrl);
      }
    } catch (err: any) {
      console.error('[PDF Puppeteer] Fallback to PDFKit:', err?.message || err);
      try { if (browser) await browser.close(); } catch {}
    }
  }

  // Fallback only if headless browser unavailable
  await new Promise<void>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);
    doc.fontSize(20).fillColor('#1e3a8a').text(est.company_name || 'GCM ENTERPRISES');
    doc.fontSize(13).fillColor('#0f172a').text(`OFFICIAL ESTIMATION: ${est.doc_id}`);
    doc.fontSize(11).text(`Customer: ${payload.customer.name}`);
    doc.fontSize(13).fillColor('#166534').text(`Grand Total: ₹${Number(est.grand_total || 0).toLocaleString('en-IN')}`);
    doc.end();
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });

  return createSignedDocumentUrl(safeId, payload?.customer?.phone || '', baseUrl);
}
