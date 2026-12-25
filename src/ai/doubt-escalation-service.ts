
export interface DoubtEscalationSettings {
  reminder6hMinutes: number;
  escalation24hMinutes: number;
  criticalFirst: boolean;
}

export const DEFAULT_DOUBT_SETTINGS: DoubtEscalationSettings = {
  reminder6hMinutes: 360,
  escalation24hMinutes: 1440,
  criticalFirst: true,
};

export function ensureDoubtEscalationSchema(db: any): void {
  const cols: Array<[string, string]> = [
    ["source_call_id", "TEXT DEFAULT NULL"],
    ["source_lesson_id", "TEXT DEFAULT NULL"],
    ["originating_agent", "TEXT DEFAULT \x27proactive_audit\x27"],
    ["business_category", "TEXT DEFAULT \x27general\x27"],
    ["reason", "TEXT DEFAULT \x27\x27"],
    ["impact", "TEXT DEFAULT \x27medium\x27"],
    ["priority", "TEXT DEFAULT \x27normal\x27"],
    ["last_reminder_at", "TEXT DEFAULT NULL"],
    ["escalation_level", "INTEGER DEFAULT 0"],
    ["approval_status", "TEXT DEFAULT \x27pending\x27"],
    ["published_lesson_id", "TEXT DEFAULT NULL"],
    ["snoozed_until", "TEXT DEFAULT NULL"],
    ["assigned_to", "TEXT DEFAULT \x27owner\x27"],
    ["reopened_count", "INTEGER DEFAULT 0"],
    ["verification_result", "TEXT DEFAULT \x27pending\x27"],
    ["resolved_at", "TEXT DEFAULT NULL"],
  ];
  for (const [col, def] of cols) {
    try {
      db.exec(`ALTER TABLE ai_doubts_queue ADD COLUMN ${col} ${def}`);
    } catch {}
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS doubt_escalation_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doubt_id TEXT NOT NULL,
      reopened_cycle INTEGER NOT NULL DEFAULT 0,
      escalation_level INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      priority TEXT DEFAULT \x27normal\x27,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_doubt_esc_dedupe
      ON doubt_escalation_history(doubt_id, reopened_cycle, escalation_level);
    CREATE TABLE IF NOT EXISTS doubt_escalation_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      reminder_6h_minutes INTEGER NOT NULL DEFAULT 360,
      escalation_24h_minutes INTEGER NOT NULL DEFAULT 1440,
      critical_first INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    INSERT OR IGNORE INTO doubt_escalation_settings (id, reminder_6h_minutes, escalation_24h_minutes, critical_first)
    VALUES (1, 360, 1440, 1);
  `);
}

export function getDoubtEscalationSettings(db: any): DoubtEscalationSettings {
  ensureDoubtEscalationSchema(db);
  const row = db.prepare(`SELECT reminder_6h_minutes, escalation_24h_minutes, critical_first FROM doubt_escalation_settings WHERE id = 1`).get() as any;
  if (!row) return DEFAULT_DOUBT_SETTINGS;
  return {
    reminder6hMinutes: Number(row.reminder_6h_minutes) || 360,
    escalation24hMinutes: Number(row.escalation_24h_minutes) || 1440,
    criticalFirst: Number(row.critical_first) === 1,
  };
}

export interface EscalationEvalSummary {
  evaluated: number;
  immediate_sent: number;
  reminders_6h_sent: number;
  escalations_24h_sent: number;
  skipped_snoozed: number;
  skipped_resolved: number;
  deduped: number;
}

export function evaluateDoubtEscalations(
  db: any,
  nowMs: number = Date.now(),
  overrideSettings?: Partial<DoubtEscalationSettings>
): EscalationEvalSummary {
  ensureDoubtEscalationSchema(db);
  const cfg = { ...getDoubtEscalationSettings(db), ...(overrideSettings || {}) };
  const nowIso = new Date(nowMs).toISOString();

  const orderBy = cfg.criticalFirst
    ? "CASE priority WHEN \x27critical\x27 THEN 0 WHEN \x27high\x27 THEN 1 ELSE 2 END, created_at ASC"
    : "created_at ASC";

  const doubts = db.prepare(`SELECT * FROM ai_doubts_queue ORDER BY ${orderBy}`).all() as any[];
  const summary: EscalationEvalSummary = {
    evaluated: doubts.length,
    immediate_sent: 0,
    reminders_6h_sent: 0,
    escalations_24h_sent: 0,
    skipped_snoozed: 0,
    skipped_resolved: 0,
    deduped: 0,
  };

  const insertHist = db.prepare(`
    INSERT OR IGNORE INTO doubt_escalation_history
    (doubt_id, reopened_cycle, escalation_level, event_type, priority, message, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const updateDoubt = db.prepare(`
    UPDATE ai_doubts_queue SET escalation_level = ?, last_reminder_at = ?, updated_at = ? WHERE id = ?
  `);

  for (const d of doubts) {
    const st = String(d.status || "pending").toLowerCase();
    if (st !== "pending" && st !== "open" && st !== "reopened") {
      summary.skipped_resolved++;
      continue;
    }
    if (d.snoozed_until) {
      const snoozeMs = Date.parse(d.snoozed_until);
      if (!Number.isNaN(snoozeMs) && snoozeMs > nowMs) {
        summary.skipped_snoozed++;
        continue;
      }
    }

    const createdMs = Date.parse(String(d.created_at || nowIso).replace(" ", "T") + (String(d.created_at || "").includes("Z") || String(d.created_at || "").includes("+") ? "" : "Z"));
    const ageMin = Math.max(0, (nowMs - (Number.isNaN(createdMs) ? nowMs : createdMs)) / 60000);
    const cycle = Number(d.reopened_count || 0);
    const curLevel = Number(d.escalation_level || 0);
    const prio = String(d.priority || "normal");

    let targetLevel = curLevel;
    let eventType = "";
    if (ageMin >= cfg.escalation24hMinutes && curLevel < 3) {
      targetLevel = 3;
      eventType = "escalation_24h";
    } else if (ageMin >= cfg.reminder6hMinutes && curLevel < 2) {
      targetLevel = 2;
      eventType = "reminder_6h";
    } else if (curLevel < 1) {
      targetLevel = 1;
      eventType = "immediate_new";
    }

    if (targetLevel > curLevel && eventType) {
      const res = insertHist.run(
        d.id,
        cycle,
        targetLevel,
        eventType,
        prio,
        `[${prio.toUpperCase()}] ${eventType}: ${d.topic_title || d.topic_id || d.id}`,
        nowIso
      );
      if (res.changes > 0) {
        updateDoubt.run(targetLevel, nowIso, nowIso, d.id);
        if (targetLevel === 1) summary.immediate_sent++;
        else if (targetLevel === 2) summary.reminders_6h_sent++;
        else if (targetLevel === 3) summary.escalations_24h_sent++;
      } else {
        summary.deduped++;
      }
    }
  }
  return summary;
}

export function resolveDoubtWithKnowledge(db: any, doubtId: string, answer: string, publishedLessonId?: string, verificationResult = "verified"): void {
  ensureDoubtEscalationSchema(db);
  const nowIso = new Date().toISOString();
  db.prepare(`
    UPDATE ai_doubts_queue
    SET status = \x27answered\x27, owner_answer = ?, approval_status = \x27approved\x27,
        published_lesson_id = COALESCE(?, published_lesson_id),
        verification_result = ?, resolved_at = ?, updated_at = ?
    WHERE id = ?
  `).run(answer, publishedLessonId || null, verificationResult, nowIso, nowIso, doubtId);
}

export function reopenDoubt(db: any, doubtId: string, reason = "reopened_by_owner"): void {
  ensureDoubtEscalationSchema(db);
  const nowIso = new Date().toISOString();
  db.prepare(`
    UPDATE ai_doubts_queue
    SET status = \x27pending\x27, approval_status = \x27pending\x27, escalation_level = 0,
        last_reminder_at = NULL, snoozed_until = NULL,
        reopened_count = COALESCE(reopened_count, 0) + 1,
        reason = ?, resolved_at = NULL, updated_at = ?
    WHERE id = ?
  `).run(reason, nowIso, doubtId);
}
