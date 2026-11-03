/**
 * Chat GCM — 24x7 Autonomous Multi-Agent Workforce & Concurrency Engine (Phase 2)
 *
 * Implements the 11 Specialized Internal Agent Capabilities:
 * 1. Customer Reception and Qualification Agent
 * 2. Product Knowledge and Technical Advisory Agent
 * 3. Sales and Negotiation Agent
 * 4. Estimation and Quotation Coordination Agent
 * 5. CRM and Follow-Up Agent
 * 6. WhatsApp Communication Agent
 * 7. Voice Calling Agent
 * 8. Order and Delivery Coordination Agent
 * 9. Payment Verification Coordinator
 * 10. Owner Approval and Escalation Coordinator
 * 11. Quality Monitoring and Learning Agent
 *
 * CRITICAL CONVERSATION OWNERSHIP RULE:
 * Each customer conversation must have EXACTLY ONE active primary responding agent at a time.
 * Specialist agents provide background recommendations or take over through controlled, atomic handoff.
 */

import { db } from '../db/database.js';
import crypto from 'node:crypto';
import { logAgentWork } from './agent-audit-service.js';

export type AgentCapabilityId =
  | 'reception_agent'
  | 'technical_agent'
  | 'sales_agent'
  | 'quotation_agent'
  | 'crm_followup_agent'
  | 'whatsapp_agent'
  | 'voice_agent'
  | 'order_delivery_agent'
  | 'payment_agent'
  | 'approval_agent'
  | 'quality_agent';

export interface AgentDefinition {
  id: AgentCapabilityId;
  title: string;
  defaultName: string;
  scope: string;
  responsibilities: string[];
  canApproveRestrictedActions: false; // Non-negotiable: No agent can approve its own restricted action
}

export const WORKFORCE_REGISTRY: Record<AgentCapabilityId, AgentDefinition> = {
  reception_agent: {
    id: 'reception_agent',
    title: 'Customer Reception and Qualification Agent',
    defaultName: 'Venkatesh',
    scope: 'Inbound greetings, language detection, intent discovery, location identification',
    responsibilities: ['Acknowledge customer', 'Identify inquiry category', 'Route to technical or sales advisor'],
    canApproveRestrictedActions: false
  },
  technical_agent: {
    id: 'technical_agent',
    title: 'Product Knowledge and Technical Advisory Agent',
    defaultName: 'Venkatesh (Technical)',
    scope: 'Material specifications, wire grades (SS304 vs SS316), mesh sizes, 2-inch vs 3-inch spacing, warranties',
    responsibilities: ['Explain technical specs', 'Recommend suitable material', 'Provide installation guidance'],
    canApproveRestrictedActions: false
  },
  sales_agent: {
    id: 'sales_agent',
    title: 'Sales and Negotiation Agent',
    defaultName: 'Venkatesh (Commercial)',
    scope: 'Requirement collection, price negotiation within authorized bounds, floor rate protection',
    responsibilities: ['Gather dimensions', 'Apply authorized courtesy discount up to floor', 'Protect floor rates'],
    canApproveRestrictedActions: false
  },
  quotation_agent: {
    id: 'quotation_agent',
    title: 'Estimation and Quotation Coordination Agent',
    defaultName: 'Estimation Coordinator',
    scope: 'Deterministic price computation, BOQ generation, GCM Enterprises bridge estimation request',
    responsibilities: ['Calculate area and roll counts', 'Compile itemized estimates', 'Coordinate with ERP bridge'],
    canApproveRestrictedActions: false
  },
  crm_followup_agent: {
    id: 'crm_followup_agent',
    title: 'CRM and Follow-Up Agent',
    defaultName: 'Client Relations Officer',
    scope: 'Lifecycle stage tracking, respecting scheduled callbacks, customer snooze and opt-out rules',
    responsibilities: ['Check scheduled callbacks', 'Update pipeline stages', 'Execute respectful follow-ups'],
    canApproveRestrictedActions: false
  },
  whatsapp_agent: {
    id: 'whatsapp_agent',
    title: 'WhatsApp Communication Agent',
    defaultName: 'WhatsApp Dispatcher',
    scope: 'Inbound webhook parsing, outbound message dispatch, delivery status tracking, media handling',
    responsibilities: ['Deduplicate inbound webhooks', 'Deliver formatted messages', 'Track read receipts'],
    canApproveRestrictedActions: false
  },
  voice_agent: {
    id: 'voice_agent',
    title: 'Voice Calling Agent',
    defaultName: 'Voice Assistant',
    scope: 'Inbound/outbound call handling, speech transcription, language detection, appointment capture',
    responsibilities: ['Greet callers in preferred language', 'Transcribe call audio', 'Sync summary to CRM'],
    canApproveRestrictedActions: false
  },
  order_delivery_agent: {
    id: 'order_delivery_agent',
    title: 'Order and Delivery Coordination Agent',
    defaultName: 'Logistics Coordinator',
    scope: 'Doorstep technician route assignment, courier/transport LR number updates, dispatch tracking',
    responsibilities: ['Assign van technician slot', 'Track LR / transporter status', 'Confirm delivery'],
    canApproveRestrictedActions: false
  },
  payment_agent: {
    id: 'payment_agent',
    title: 'Payment Verification Coordinator',
    defaultName: 'Billing Desk Coordinator',
    scope: 'Corporate bank details dispatch (SBI/ICICI), UTR collection, manual verification escalation',
    responsibilities: ['Provide official bank details', 'Record payment claims', 'Route unverified UTRs to owner'],
    canApproveRestrictedActions: false
  },
  approval_agent: {
    id: 'approval_agent',
    title: 'Owner Approval and Escalation Coordinator',
    defaultName: 'Executive Escalation Desk',
    scope: 'Below-floor price escalation, special discount requests, 4-device broadcast notification',
    responsibilities: ['Create immutable approval requests', 'Broadcast to 4 owner devices', 'Apply approved exceptions'],
    canApproveRestrictedActions: false
  },
  quality_agent: {
    id: 'quality_agent',
    title: 'Quality Monitoring and Learning Agent',
    defaultName: 'Compliance Auditor',
    scope: 'Conversation audit trails, policy contamination checks, failure detection, learning reviews',
    responsibilities: ['Audit agent transcripts', 'Ensure zero cross-brand contamination', 'Log work metrics'],
    canApproveRestrictedActions: false
  }
};

export interface AgentHandoffRecord {
  fromAgentId: AgentCapabilityId;
  toAgentId: AgentCapabilityId;
  reason: string;
  timestamp: string;
  contextSummary?: string;
}

/**
 * Concurrency Protection: Atomically acquires an exclusive processing lock
 * on a conversation for a specific agent.
 * Prevents race conditions, webhook duplicate replays, and conflicting agent replies.
 */
export function acquireConversationLock(
  conversationId: string,
  agentId: AgentCapabilityId,
  ttlMs: number = 15000
): boolean {
  const now = Date.now();
  const lockExpiresAt = now + ttlMs;

  try {
    // Atomic lock acquisition: succeeds only if lock is expired or belongs to this agent
    const result = db.prepare(`
      UPDATE conversations
      SET agent_lock_expires_at = ?,
          active_agent_id = ?
      WHERE id = ? AND (agent_lock_expires_at IS NULL OR agent_lock_expires_at < ? OR active_agent_id = ?)
    `).run(lockExpiresAt, agentId, conversationId, now, agentId);

    return result.changes > 0;
  } catch (err: any) {
    console.warn(`[Workforce Lock Warning] Failed to acquire lock for ${conversationId}:`, err.message);
    return false;
  }
}

/**
 * Releases the conversation concurrency lock once an agent completes processing.
 */
export function releaseConversationLock(conversationId: string, agentId: AgentCapabilityId): void {
  try {
    db.prepare(`
      UPDATE conversations
      SET agent_lock_expires_at = 0
      WHERE id = ? AND active_agent_id = ?
    `).run(conversationId, agentId);
  } catch (err: any) {
    console.warn(`[Workforce Lock Warning] Failed to release lock for ${conversationId}:`, err.message);
  }
}

/**
 * Atomically transfers conversation ownership from one specialized agent to another.
 * Preserves full handoff history, shared customer memory, and prevents orphaned state.
 */
export function executeAgentHandoff(
  conversationId: string,
  fromAgentId: AgentCapabilityId,
  toAgentId: AgentCapabilityId,
  reason: string,
  contextSummary?: string
): boolean {
  const targetAgent = WORKFORCE_REGISTRY[toAgentId];
  if (!targetAgent) {
    throw new Error(`Invalid target agent capability: ${toAgentId}`);
  }

  const nowIso = new Date().toISOString();

  try {
    // Fetch existing conversation record
    const conv = db.prepare('SELECT handoff_history FROM conversations WHERE id = ?').get(conversationId) as any;
    let history: AgentHandoffRecord[] = [];
    if (conv && conv.handoff_history) {
      try {
        history = JSON.parse(conv.handoff_history);
      } catch {
        history = [];
      }
    }

    const handoffEntry: AgentHandoffRecord = {
      fromAgentId,
      toAgentId,
      reason,
      timestamp: nowIso,
      contextSummary: contextSummary || 'Controlled handoff between internal capabilities'
    };
    history.push(handoffEntry);

    // Atomically update active agent and handoff log
    db.prepare(`
      UPDATE conversations
      SET active_agent_id = ?,
          active_agent_name = ?,
          handoff_history = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(toAgentId, targetAgent.defaultName, JSON.stringify(history), conversationId);

    // Audit log
    logAgentWork({
      persona_name: targetAgent.defaultName,
      channel: 'internal_handoff',
      action_type: 'AGENT_HANDOFF',
      action_title: `Handoff: ${fromAgentId} ➔ ${toAgentId}`,
      work_summary: `Handoff executed: ${reason}`,
      details: handoffEntry
    });

    return true;
  } catch (err: any) {
    console.error(`[Workforce Handoff Error] Failed to execute handoff for ${conversationId}:`, err.message);
    return false;
  }
}

/**
 * Retrieves the currently assigned primary responding agent for a conversation.
 */
export function getActiveAgent(conversationId: string): AgentDefinition {
  try {
    const conv = db.prepare('SELECT active_agent_id FROM conversations WHERE id = ?').get(conversationId) as any;
    const agentId = (conv?.active_agent_id as AgentCapabilityId) || 'reception_agent';
    return WORKFORCE_REGISTRY[agentId] || WORKFORCE_REGISTRY.reception_agent;
  } catch {
    return WORKFORCE_REGISTRY.reception_agent;
  }
}

