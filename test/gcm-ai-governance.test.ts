import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/database.js';
import {
  GCM_AI_MODELFILE_CONFIG,
  seedGcmAiGovernanceDefaults,
  disambiguateProductDescription,
  classifyCustomerTurn,
  createTeachingLesson,
  reviewTeachingLesson,
  publishKnowledgeBundle,
  rollbackKnowledgeBundle,
  runGcmAiRegressionSuite,
  approveDeploymentGate,
  setEmergencyStop,
  getActiveDeploymentGate,
} from '../src/ai/gcm-ai-governance.js';

initDatabase();
seedGcmAiGovernanceDefaults();

// 0. Approved Telugu Business Opening Greeting (Human-natural GCM Enterprises greeting, no AI disclosure)
assert.equal(
  GCM_AI_MODELFILE_CONFIG.openingGreetingTe,
  'నమస్కారం సార్, జీసీఎం ఎంటర్‌ప్రైజెస్ నుండి మాట్లాడుతున్నాను. మా ప్రొడక్ట్స్ లో మీకు ఏ ప్రొడక్ట్ రిక్వైర్మెంట్ ఉందో తెలుసుకోవచ్చా సార్?'
);
assert.equal(
  GCM_AI_MODELFILE_CONFIG.openingGreetingTe.includes('ఏఐ అసిస్టెంట్'),
  false
);

// 0b. Vague Product Description Disambiguation
const grass = disambiguateProductDescription('స్పోర్ట్స్ కోసం వాడే గ్రీన్ గ్రాస్ కావాలి.');
assert.equal(grass.matched, true);
assert.equal(grass.candidateProduct, 'Artificial Grass');
assert.ok(grass.clarificationTe?.includes('మీరు ఆర్టిఫిషియల్ గ్రాస్ గురించి అడుగుతున్నారా అండి?'));

// 0c. Listening Cue vs Correction vs Silence
const cue = classifyCustomerTurn('ఆహా');
assert.equal(cue.type, 'listening_cue');
assert.equal(cue.isConsent, false);
assert.equal(classifyCustomerTurn('అది కాదు అండి').type, 'correction');
assert.equal(classifyCustomerTurn('').type, 'unclear_or_silence');

// 1. Regression Suite 10/10
const reg = runGcmAiRegressionSuite('AutomatedTest');
assert.equal(reg.failed_cases, 0, `Expected 0 regression failures, got ${reg.failed_cases}`);
assert.equal(reg.passed_cases, 10, `Expected 10 passed cases, got ${reg.passed_cases}`);

// 2. Teaching Studio lesson creation, conflict detection & approval
const lesson: any = createTeachingLesson({
  title: 'Installation threshold override check',
  corrected_transcript: '15000 SFT installation కోసం కొత్త రూల్ పరిశీలించాలి.',
});
assert.ok(lesson.audio_sha256.length === 64);
assert.ok(Array.isArray(lesson.conflicts) && lesson.conflicts.some((c: any) => c.fact_id === 'FACT-0002'));
const approved: any = reviewTeachingLesson(lesson.id, 'approved', 'Owner');
assert.equal(approved.status, 'approved');

// 3. Bundle publish & rollback
const bNew: any = publishKnowledgeBundle('Owner', 'Test bundle');
const bBack: any = rollbackKnowledgeBundle('v1.0.0');
assert.equal(bBack.bundle_version, 'v1.0.0');
assert.equal(bBack.status, 'active');

// 4. Deployment Gate & Emergency Stop
approveDeploymentGate({ approved_by: 'Owner', regression_run_id: reg.run_id, live_calls_enabled: true });
assert.equal(getActiveDeploymentGate().allowed_live_calls, true);
setEmergencyStop(true, 'Owner');
assert.equal(getActiveDeploymentGate().allowed_live_calls, false);

console.log('✅ All GCM-AI Governance & 7-Milestone Verification Tests Passed (10/10 regression + lifecycle checks)!');
