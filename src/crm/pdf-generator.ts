import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import puppeteer from 'puppeteer';
import type { BridgeEstimationResult, GenerateEstimationPayload } from './gcm-bridge-client.js';

export async function renderEstimationPdfFile(
  payload: GenerateEstimationPayload,
  est: BridgeEstimationResult
): Promise<string> {
  const outDir = path.resolve(process.cwd(), 'public', 'estimations');
  fs.mkdirSync(outDir, { recursive: true });
  const safeId = String(est.doc_id || `EST-${Date.now()}`).replace(/[^A-Za-z0-9_-]/g, '_');
  const filePath = path.join(outDir, `${safeId}.pdf`);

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
        const baseUrl = process.env.PUBLIC_BASE_URL || 'https://chatgcm.in';
        return `${baseUrl.replace(/\/$/, '')}/estimations/${safeId}.pdf`;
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

  const baseUrl = process.env.PUBLIC_BASE_URL || 'https://chatgcm.in';
  return `${baseUrl.replace(/\/$/, '')}/estimations/${safeId}.pdf`;
}
