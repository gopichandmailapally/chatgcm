/**
 * Owner Approval Queue Service (Enterprise 2026)
 * Guards against unauthorized discounts, credit approvals, or custom pricing.
 * Strictly adheres to Phase 5.3:
 * State Workflow: DRAFT -> VALIDATED -> PENDING_OWNER_APPROVAL -> APPROVED -> DOCUMENT_GENERATED -> SENT
 * If rejected: PENDING_OWNER_APPROVAL -> REJECTED
 */

import { db } from '../db/database.js';
import crypto from 'node:crypto';
import { updateLeadStage, logLeadActivity } from './lead-service.js';

// Connected SSE clients across the 4 authorized owner devices
const approvalSseClients = new Set<any>();

export function subscribeApprovalsStream(res: any) {
  approvalSseClients.add(res);
  if (typeof res.on === 'function') {
    res.on('close', () => {
      approvalSseClients.delete(res);
    });
  }
}

export function broadcastApprovalEvent(event: {
  type: 'APPROVAL_REQUESTED' | 'APPROVAL_DECIDED' | 'DEVICE_SYNC';
  approvalId: string;
  decision?: string;
  decidedByDeviceId?: string;
  decidedByUser?: string;
  data?: any;
}) {
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  for (const client of approvalSseClients) {
    try {
      client.write(payload);
    } catch {
      approvalSseClients.delete(client);
    }
  }
}

export interface CreateApprovalInput {
  leadId: string;
  quotationId?: string;
  reason: string;
  requestedDiscountPct?: number;
  proposedRate?: number;
}

export function createOwnerApprovalRequest(input: CreateApprovalInput) {
  const id = 'APV-' + crypto.randomBytes(4).toString('hex').toUpperCase();

  db.prepare(`
    INSERT INTO owner_approvals (id, lead_id, quotation_id, reason, requested_discount_pct, proposed_rate, status)
    VALUES (?, ?, ?, ?, ?, ?, 'PENDING')
  `).run(
    id,
    input.leadId,
    input.quotationId || null,
    input.reason,
    input.requestedDiscountPct || null,
    input.proposedRate || null
  );

  logLeadActivity(
    input.leadId,
    'APPROVAL_REQUESTED',
    `Commercial approval requested: ${input.reason}`,
    'AI Sales Brain'
  );

  const created = db.prepare('SELECT * FROM owner_approvals WHERE id = ?').get(id) as any;

  // Broadcast to all 4 enrolled owner devices
  broadcastApprovalEvent({
    type: 'APPROVAL_REQUESTED',
    approvalId: id,
    data: created
  });

  return created;
}

export function decideOwnerApproval(
  approvalId: string,
  decision: 'APPROVED' | 'REJECTED',
  comments?: string,
  approverUser = 'Owner / Managing Director',
  deviceId?: string
) {
  // Phase 9: Check authorized device enrollment if deviceId is provided
  if (deviceId) {
    const device = db.prepare('SELECT * FROM authorized_devices WHERE device_id = ? AND is_active = 1').get(deviceId) as any;
    if (!device) {
      throw new Error(`Security Exception: Device '${deviceId}' is not an enrolled authorized owner device.`);
    }
  }

  const approval = db.prepare('SELECT * FROM owner_approvals WHERE id = ?').get(approvalId) as any;
  if (!approval) {
    throw new Error(`Approval request not found: ${approvalId}`);
  }

  // Phase 9: Atomic Exactly-Once Execution across all enrolled devices
  const updateResult = db.prepare(`
    UPDATE owner_approvals 
    SET status = ?, 
        owner_comments = ?, 
        decided_at = CURRENT_TIMESTAMP,
        decided_by_device_id = ?,
        decided_by_user = ?
    WHERE id = ? AND status = 'PENDING'
  `).run(decision, comments || null, deviceId || 'PRIMARY_PORTAL', approverUser, approvalId);

  if (updateResult.changes === 0) {
    const current = db.prepare('SELECT status, decided_at, decided_by_device_id FROM owner_approvals WHERE id = ?').get(approvalId) as any;
    if (current && current.status !== 'PENDING') {
      throw new Error(`Approval request already processed: Decision '${current.status}' was already recorded by device '${current.decided_by_device_id || 'Portal'}' at ${current.decided_at}.`);
    }
  }

  // If attached to a quotation, update quotation status strictly according to state machine
  if (approval.quotation_id) {
    const newQuotationStatus = decision === 'APPROVED' ? 'APPROVED' : 'REJECTED';
    db.prepare(`
      UPDATE quotations 
      SET status = ? 
      WHERE id = ?
    `).run(newQuotationStatus, approval.quotation_id);

    // Update lead stage & activity
    if (decision === 'APPROVED') {
      updateLeadStage(
        approval.lead_id,
        'QUOTATION_APPROVED',
        `Quotation approved by ${approverUser}. Comments: ${comments || 'No comments'}`
      );
      logLeadActivity(
        approval.lead_id,
        'APPROVAL_GRANTED',
        `Commercial approval GRANTED by ${approverUser}. Comments: ${comments || 'Approved'}`,
        approverUser
      );
    } else {
      updateLeadStage(
        approval.lead_id,
        'QUOTATION_REJECTED',
        `Quotation rejected by ${approverUser}. Reason: ${comments || 'Commercial terms declined'}`
      );
      logLeadActivity(
        approval.lead_id,
        'APPROVAL_REJECTED',
        `Commercial approval REJECTED by ${approverUser}. Reason: ${comments || 'Commercial terms declined'}`,
        approverUser
      );
    }
  }

  const updatedApproval = db.prepare('SELECT * FROM owner_approvals WHERE id = ?').get(approvalId);

  // Broadcast decision atomically to all 4 enrolled owner devices in real-time
  broadcastApprovalEvent({
    type: 'APPROVAL_DECIDED',
    approvalId,
    decision,
    decidedByDeviceId: deviceId || 'PRIMARY_PORTAL',
    decidedByUser: approverUser,
    data: updatedApproval
  });

  return updatedApproval;
}

export function listPendingApprovals() {
  return db.prepare(`
    SELECT a.*, l.customer_name, l.phone, l.city, q.quote_number, q.grand_total, w.brand_name
    FROM owner_approvals a
    JOIN leads l ON a.lead_id = l.id
    LEFT JOIN quotations q ON a.quotation_id = q.id
    LEFT JOIN websites w ON l.website_id = w.id
    WHERE a.status = 'PENDING'
    ORDER BY a.created_at DESC
  `).all();
}
