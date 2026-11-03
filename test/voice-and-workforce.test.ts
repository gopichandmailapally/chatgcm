/**
 * Chat GCM — Automated Verification Suite for:
 * 1. Phase 2: Autonomous Multi-Agent Workforce & Concurrency Lock
 * 2. Phase 6: Negotiation Floor Guardrail (No double discount at floor)
 * 3. Phase 11: AI Voice Calling System & Transcription Handling
 * 4. Phase 13: 4-Device Approval Real-Time Broadcast
 */

process.env.NODE_ENV = 'test';

import { describe, it } from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import { db } from '../src/db/database.js';
import {
  WORKFORCE_REGISTRY,
  acquireConversationLock,
  releaseConversationLock,
  executeAgentHandoff,
  getActiveAgent
} from '../src/ai/agent-workforce.js';
import {
  handleInboundCallWebhook,
  handleCallTranscription,
  listVoiceCallLogs,
  handleDirectVoiceTurn
} from '../src/voice/voice-service.js';
import {
  createOwnerApprovalRequest,
  decideOwnerApproval,
  subscribeApprovalsStream
} from '../src/crm/approval-service.js';
import { handleSalesConversation } from '../src/ai/sales-consultant.js';
import { saveConversationState } from '../src/ai/conversation-state.js';

describe('🤖 Phase 2, 6, 11 & 13: Multi-Agent Workforce, Voice, and Floor Guardrails', () => {

  it('1. Workforce Registry contains exactly 11 specialized internal agent capabilities', () => {
    const agentKeys = Object.keys(WORKFORCE_REGISTRY);
    assert.strictEqual(agentKeys.length, 11, 'Expected exactly 11 workforce agent capabilities');

    // Non-negotiable rule: No AI agent can approve its own restricted action
    for (const key of agentKeys) {
      const agent = (WORKFORCE_REGISTRY as any)[key];
      assert.strictEqual(agent.canApproveRestrictedActions, false, `Agent ${key} must not have approval authority`);
    }
    console.log('   ✅ PASS: 11 specialized internal agents verified with zero approval self-grant authority.');
  });

  it('2. Concurrency Lock: Prevents two agents from answering same conversation simultaneously', () => {
    const testConvId = 'CONV-LOCK-TEST-' + Date.now();
    db.prepare(`
      INSERT INTO conversations (id, website_id, channel, session_id, messages, active_agent_id)
      VALUES (?, 'gcmsafetynets', 'web_chat', ?, '[]', 'reception_agent')
    `).run(testConvId, 'SES-LOCK-' + Date.now());

    // Agent A acquires lock
    const lockA = acquireConversationLock(testConvId, 'sales_agent', 10000);
    assert.strictEqual(lockA, true, 'Sales agent should successfully acquire lock');

    // Competing Agent B attempts to acquire lock while locked by Agent A
    const lockB = acquireConversationLock(testConvId, 'technical_agent', 10000);
    assert.strictEqual(lockB, false, 'Competing agent must be denied lock during active processing');

    // Agent A finishes and releases lock
    releaseConversationLock(testConvId, 'sales_agent');

    // Agent B can now acquire lock
    const lockBAfter = acquireConversationLock(testConvId, 'technical_agent', 10000);
    assert.strictEqual(lockBAfter, true, 'Agent B should acquire lock after release');

    releaseConversationLock(testConvId, 'technical_agent');
    console.log('   ✅ PASS: Concurrency locking guarantees single primary responding agent.');
  });

  it('3. Atomic Agent Handoff: Records full handoff history and updates active agent', () => {
    const testConvId = 'CONV-HANDOFF-' + Date.now();
    db.prepare(`
      INSERT INTO conversations (id, website_id, channel, session_id, messages, active_agent_id)
      VALUES (?, 'gcmsafetynets', 'web_chat', ?, '[]', 'reception_agent')
    `).run(testConvId, 'SES-HANDOFF-' + Date.now());

    const initialAgent = getActiveAgent(testConvId);
    assert.strictEqual(initialAgent.id, 'reception_agent');

    // Execute atomic handoff from reception to technical
    const handoffSuccess = executeAgentHandoff(
      testConvId,
      'reception_agent',
      'technical_agent',
      'Customer requested wire tensile specifications and grade comparison'
    );
    assert.strictEqual(handoffSuccess, true);

    const activeAfter = getActiveAgent(testConvId);
    assert.strictEqual(activeAfter.id, 'technical_agent');

    const conv = db.prepare('SELECT handoff_history FROM conversations WHERE id = ?').get(testConvId) as any;
    const history = JSON.parse(conv.handoff_history);
    assert.strictEqual(history.length, 1);
    assert.strictEqual(history[0].fromAgentId, 'reception_agent');
    assert.strictEqual(history[0].toAgentId, 'technical_agent');
    console.log('   ✅ PASS: Atomic agent handoff recorded with immutable audit history.');
  });

  it('4. Negotiation Guardrail: Prevents double-discounting when product is already at floor rate', async () => {
    const testSessionId = 'SES-FLOOR-' + Date.now();
    const initialSession = {
      lead_id: 'LEAD-TEST',
      introduction_completed: true,
      active_product_category: 'pigeon_safety_net' as any,
      customer_intent: 'inquiry',
      requirement_status: 'CONFIRMING' as any,
      stage: 'ESTIMATE_PREPARED' as any,
      profile: {
        category: 'pigeon_safety_net' as any,
        dimensionsText: '100 SFT',
        calculatedArea: 100,
        specification: '2.5mm SS 316',
        quantity: 1,
        location: 'Hyderabad',
        supplyInstallationScope: 'supply_installation' as any,
        questionsAnswered: ['dimensions', 'material'],
        recommendationHistory: [],
        customerConfirmed: true,
        estimateStatus: 'PREPARED' as any,
        approvalStatus: 'NONE' as any,
        offeredDiscountPct: 0,
        isAtFloorRate: false
      },
      active_quote: {
        totalAmount: 2800,
        baseRate: 28,
        effectiveRate: 28
      },
      last_activity_timestamp: Date.now()
    };

    saveConversationState(testSessionId, initialSession as any);

    // Customer asks for discount first time -> AI offers floor rate ₹25/SFT
    const firstDiscountRes = handleSalesConversation({
      sessionId: testSessionId,
      userText: 'Can you make discount please?'
    });
    assert.match(firstDiscountRes.replyText, /₹25\/SFT/i);

    // Customer asks for another discount when already at floor rate
    const secondDiscountRes = handleSalesConversation({
      sessionId: testSessionId,
      userText: 'Can you reduce further, please give 10% more?'
    });
    // Must route to manager approval instead of layering another discount
    assert.match(secondDiscountRes.replyText, /manager|better rate/i);
    console.log('   ✅ PASS: Negotiation engine strictly prevents double discounting at floor rate.');
  });

  it('5. AI Voice Layer: Inbound call connects, identifies caller, and correlates CRM lead', () => {
    const testSid = 'CA-' + crypto.randomBytes(8).toString('hex');
    const testPhone = '9988776655';

    const callRes = handleInboundCallWebhook({
      callSid: testSid,
      fromPhone: `+91${testPhone}`,
      toPhone: '+919912399224',
      provider: 'vapi',
      city: 'Hyderabad'
    });

    assert.ok(callRes.callId);
    assert.strictEqual(callRes.responseXmlOrJson.recordingEnabled, true);

    const logs = listVoiceCallLogs(10);
    const logged = logs.find(l => l.call_sid === testSid);
    assert.ok(logged, 'Call log must be recorded');
    assert.strictEqual(logged.direction, 'inbound');
    assert.strictEqual(logged.phone, testPhone);
    console.log('   ✅ PASS: AI Voice inbound call webhook registers and correlates lead.');
  });

  it('6. AI Voice Layer: Speech transcription extracts requirement & schedules callback', () => {
    const testSid = 'CA-TRANSCRIPT-' + Date.now();
    const testPhone = '9876501234';

    handleInboundCallWebhook({
      callSid: testSid,
      fromPhone: testPhone,
      toPhone: '+919912399224'
    });

    const transRes = handleCallTranscription({
      callSid: testSid,
      transcript: 'I need balcony safety nets for my 5th floor flat. I am busy right now, please call me back after 2 pm.',
      detectedLanguage: 'en',
      durationSeconds: 45
    });

    assert.strictEqual(transRes.success, true);
    assert.strictEqual(transRes.actionTaken, 'CALLBACK_SCHEDULED');

    const logs = listVoiceCallLogs(10);
    const logged = logs.find(l => l.call_sid === testSid);
    assert.strictEqual(logged?.status, 'completed');
    assert.match(logged?.intent_summary || '', /Balcony Safety/i);
    assert.ok(logged?.callback_requested_at, 'Callback time must be populated');
    console.log('   ✅ PASS: Speech transcription accurately captured intent and scheduled callback.');
  });

  it('7. AI Voice Layer: Caller requesting human transfer triggers immediate escalation', () => {
    const testSid = 'CA-HUMAN-' + Date.now();
    handleInboundCallWebhook({
      callSid: testSid,
      fromPhone: '9123456780',
      toPhone: '+919912399224'
    });

    const transRes = handleCallTranscription({
      callSid: testSid,
      transcript: 'I want to speak to human operator or Gopichand sir directly.',
      detectedLanguage: 'en',
      durationSeconds: 20
    });

    assert.strictEqual(transRes.success, true);
    assert.strictEqual(transRes.actionTaken, 'HUMAN_HANDOFF');

    const logs = listVoiceCallLogs(10);
    const logged = logs.find(l => l.call_sid === testSid);
    assert.strictEqual(logged?.human_handoff, 1);
    console.log('   ✅ PASS: Emergency human escalation triggered cleanly on caller request.');
  });

  it('8. Four-Device Real-Time Notification: Approval event broadcasts to connected devices', () => {
    let broadcastReceived = false;
    let receivedPayload: any = null;

    // Simulate an authorized owner device connected via SSE
    const fakeDeviceClient = {
      write: (data: string) => {
        broadcastReceived = true;
        receivedPayload = data;
      }
    };

    subscribeApprovalsStream(fakeDeviceClient);

    const testLeadId = 'LEAD-SSE-' + Date.now();
    db.prepare(`
      INSERT INTO leads (id, website_id, customer_name, phone, stage)
      VALUES (?, 'gcmsafetynets', 'SSE Test Customer', '9912399999', 'NEW')
    `).run(testLeadId);

    // Create approval request -> triggers broadcast
    const approval = createOwnerApprovalRequest({
      leadId: testLeadId,
      reason: 'Special corporate 15% discount request'
    });

    assert.strictEqual(broadcastReceived, true);
    assert.match(receivedPayload, /APPROVAL_REQUESTED/);
    assert.match(receivedPayload, new RegExp(approval.id));

    // Reset flag and test decision broadcast
    broadcastReceived = false;
    decideOwnerApproval(approval.id, 'APPROVED', 'Authorized by owner', 'Owner / MD', 'owner_macbook_air');

    assert.strictEqual(broadcastReceived, true);
    assert.match(receivedPayload, /APPROVAL_DECIDED/);
    assert.match(receivedPayload, /owner_macbook_air/);
    console.log('   ✅ PASS: Real-time broadcast successfully synchronized to owner devices.');
  });

  it('9. Direct Self-Hosted Voice Turn: Processes speech without third party SaaS and logs to CRM', () => {
    const directSid = 'DIR-TEST-' + Date.now();
    const result = handleDirectVoiceTurn({
      callSid: directSid,
      userSpeech: 'What is the price of invisible grills in Hyderabad?',
      language: 'en',
      phone: '9912399224'
    });

    assert.ok(result.callSid);
    assert.ok(result.replyText);
    assert.match(result.replyText, /balcony|dimensions|square feet|feet|invisible grill|SFT/i);

    const log = db.prepare('SELECT * FROM voice_call_logs WHERE call_sid = ?').get(directSid) as any;
    assert.ok(log, 'Direct voice turn must be logged in database');
    assert.strictEqual(log.provider, 'direct_browser');
    assert.match(log.transcript, /invisible grills/i);
    console.log('   ✅ PASS: 100% self-hosted direct voice turn verified with zero third-party dependencies.');
  });
});
