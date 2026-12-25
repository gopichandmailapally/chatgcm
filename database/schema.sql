-- ChatGCM SQLite Schema-Only Export (Zero Customer Records)
CREATE TABLE admin_api_tokens (
      id TEXT PRIMARY KEY,
      token_hash TEXT UNIQUE NOT NULL,
      user_id TEXT,
      role TEXT NOT NULL DEFAULT 'SUPER_ADMIN',
      tenant_id TEXT,
      name TEXT NOT NULL,
      expires_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES admin_users(id) ON DELETE CASCADE
    );

CREATE TABLE admin_credentials (
      username TEXT PRIMARY KEY,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      user_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE admin_otp_challenges (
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
    , purpose TEXT NOT NULL DEFAULT 'login', attempts INTEGER NOT NULL DEFAULT 0);

CREATE TABLE admin_sessions (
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

CREATE TABLE admin_users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'SALES_AGENT', -- 'SUPER_ADMIN', 'TENANT_ADMIN', 'SALES_MANAGER', 'SALES_AGENT', 'AUDITOR'
      tenant_id TEXT, -- NULL for SUPER_ADMIN, otherwise restricted to specific website/tenant
      display_name TEXT NOT NULL,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE agent_call_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_name TEXT NOT NULL,
    note_taker_name TEXT DEFAULT '',
    language TEXT DEFAULT 'te',
    customer_phone TEXT DEFAULT '',
    customer_name TEXT DEFAULT '',
    specs_requested TEXT DEFAULT '',
    measurements_given TEXT DEFAULT '',
    measurements_adjusted TEXT DEFAULT '',
    important_points TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  , session_id TEXT DEFAULT NULL, provider TEXT DEFAULT NULL, provider_call_id TEXT DEFAULT NULL, customer_intent TEXT DEFAULT '', location TEXT DEFAULT '', quotation_status TEXT DEFAULT '', next_followup_at TEXT DEFAULT NULL, source_call_key TEXT);

CREATE TABLE agent_work_logs (
    id TEXT PRIMARY KEY,
    persona_name TEXT NOT NULL,
    lead_id TEXT,
    phone TEXT,
    website_id TEXT,
    channel TEXT,
    city TEXT,
    action_type TEXT NOT NULL,
    action_title TEXT NOT NULL,
    work_summary TEXT NOT NULL,
    details_json TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

CREATE TABLE ai_doubts_queue (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL DEFAULT 'proactive_audit',
      topic_id TEXT,
      topic_title TEXT,
      question_te TEXT NOT NULL,
      question_en TEXT,
      context_snippet TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      owner_answer TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    , source_call_id TEXT DEFAULT NULL, source_lesson_id TEXT DEFAULT NULL, originating_agent TEXT DEFAULT 'proactive_audit', business_category TEXT DEFAULT 'general', reason TEXT DEFAULT '', impact TEXT DEFAULT 'medium', priority TEXT DEFAULT 'normal', last_reminder_at TEXT DEFAULT NULL, escalation_level INTEGER DEFAULT 0, approval_status TEXT DEFAULT 'pending', published_lesson_id TEXT DEFAULT NULL, snoozed_until TEXT DEFAULT NULL, assigned_to TEXT DEFAULT 'owner', reopened_count INTEGER DEFAULT 0, verification_result TEXT DEFAULT 'pending', resolved_at TEXT DEFAULT NULL);

CREATE TABLE ai_knowledge_cache (
      id TEXT PRIMARY KEY,
      website_id TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      rates_json TEXT,
      specifications_json TEXT,
      source_file TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE ai_resource_requests (id TEXT PRIMARY KEY, category TEXT, priority TEXT DEFAULT 'high', title TEXT, missing_info TEXT, impact TEXT, triggering_session_id TEXT, requesting_agent TEXT, status TEXT DEFAULT 'pending', owner_response TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, source_doubt TEXT DEFAULT NULL, reason TEXT DEFAULT NULL, assigned_to TEXT DEFAULT 'owner', attachment_ref TEXT DEFAULT NULL, approval_status TEXT DEFAULT 'pending_review', knowledge_linkage TEXT DEFAULT NULL, rejection_reason TEXT DEFAULT NULL, submitted_at TEXT DEFAULT NULL, resolved_at TEXT DEFAULT NULL);

CREATE TABLE ai_system_configs (
      id TEXT PRIMARY KEY,
      business_name TEXT DEFAULT 'GCM Enterprises',
      system_instruction TEXT NOT NULL,
      persona_tone TEXT DEFAULT 'Professional, courteous, and authoritative',
      fallback_reply TEXT,
      enable_auto_quotes INTEGER DEFAULT 1,
      enable_human_escalation INTEGER DEFAULT 1,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE approved_pricing_catalog (
      sku TEXT PRIMARY KEY,
      product_name TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT 'sqft',
      region TEXT NOT NULL DEFAULT 'ALL',
      min_charge_paise INTEGER NOT NULL DEFAULT 0,
      unit_rate_paise INTEGER NOT NULL,
      installation_rate_paise INTEGER NOT NULL DEFAULT 0,
      gst_pct INTEGER NOT NULL DEFAULT 18,
      max_discount_pct INTEGER NOT NULL DEFAULT 4,
      valid_from DATE NOT NULL,
      valid_until DATE NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      approved_by TEXT NOT NULL DEFAULT 'Owner',
      catalog_version TEXT NOT NULL DEFAULT 'CAT-2026.1',
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE auth_rate_limits (
      rate_key TEXT PRIMARY KEY,
      attempts INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER NOT NULL DEFAULT 0,
      window_start INTEGER NOT NULL DEFAULT 0
    );

CREATE TABLE authorized_devices (
      device_id TEXT PRIMARY KEY,
      device_name TEXT NOT NULL,
      device_type TEXT NOT NULL, -- 'laptop', 'mobile', 'desktop'
      owner_name TEXT NOT NULL,
      fingerprint_hash TEXT,
      registered_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_active_at DATETIME,
      is_active INTEGER DEFAULT 1
    );

CREATE TABLE autonomous_agent_improvements (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      call_agent_name TEXT DEFAULT 'Lalitha (Aoede)',
      voice_name TEXT DEFAULT 'Aoede',
      reviewer_agents_json TEXT DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'self_fixed',
      mistakes_found_json TEXT DEFAULT '[]',
      peer_discussion TEXT DEFAULT '',
      self_learned_rule TEXT DEFAULT '',
      applied_to_all_24 INTEGER DEFAULT 1,
      resource_request TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE call_audit_sessions (
      session_id TEXT PRIMARY KEY,
      phone TEXT NOT NULL,
      lead_id TEXT,
      direction TEXT NOT NULL DEFAULT 'inbound',
      started_utc TEXT NOT NULL,
      model_version TEXT NOT NULL DEFAULT 'gcm-sales:latest',
      bundle_version TEXT NOT NULL DEFAULT 'v1.0.0',
      source_audio_sha256 TEXT DEFAULT '',
      consent_recorded INTEGER NOT NULL DEFAULT 1,
      retention_days INTEGER NOT NULL DEFAULT 90,
      status TEXT NOT NULL DEFAULT 'recorded',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    , assigned_agent_name TEXT DEFAULT 'Lalitha (Aoede)', voice_name TEXT DEFAULT 'Aoede');

CREATE TABLE call_audit_turns (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      channel TEXT NOT NULL,
      start_ms INTEGER NOT NULL,
      end_ms INTEGER NOT NULL,
      transcript TEXT NOT NULL,
      word_alignments_json TEXT DEFAULT '[]',
      issue_span_flag INTEGER NOT NULL DEFAULT 0,
      reviewer_note TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP, telugu_translation TEXT, english_translation TEXT,
      FOREIGN KEY (session_id) REFERENCES call_audit_sessions(session_id) ON DELETE CASCADE
    );

CREATE TABLE call_owner_feedback (session_id TEXT PRIMARY KEY, owner_note TEXT, followup_date TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE canonical_facts (
      fact_id TEXT PRIMARY KEY,
      source_lesson_id TEXT,
      category TEXT NOT NULL DEFAULT 'general',
      title TEXT NOT NULL,
      valid_from DATE NOT NULL,
      valid_until DATE,
      approved_version INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'active',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE coach_chat_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role TEXT NOT NULL,
    message TEXT NOT NULL,
    suggested_title TEXT DEFAULT '',
    suggested_rule TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now'))
  , status TEXT DEFAULT 'ACTIVE', topic_title TEXT DEFAULT '', topic_id TEXT DEFAULT 'ACTIVE_TOPIC');

CREATE TABLE conversation_bundle_pins (
      conversation_id TEXT PRIMARY KEY,
      bundle_version TEXT NOT NULL,
      pinned_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE conversations (
      id TEXT PRIMARY KEY,
      lead_id TEXT,
      website_id TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'web_chat', -- 'web_chat', 'whatsapp', 'phone_call'
      session_id TEXT NOT NULL,
      messages TEXT NOT NULL DEFAULT '[]', -- JSON array of {role, content, timestamp, tool_calls}
      summary TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP, human_takeover INTEGER DEFAULT 0, snooze_until DATETIME, scheduled_callback_at DATETIME, opt_out INTEGER DEFAULT 0, priority TEXT DEFAULT "P2", assigned_agent TEXT DEFAULT "AI Sales Brain", tags TEXT DEFAULT "[]", last_receipt_status TEXT DEFAULT "sent", internal_notes TEXT DEFAULT "[]", state TEXT DEFAULT '{}', active_agent_id TEXT DEFAULT "reception_agent", active_agent_name TEXT DEFAULT "Venkatesh", agent_lock_expires_at INTEGER DEFAULT 0, handoff_history TEXT DEFAULT "[]",
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL,
      FOREIGN KEY (website_id) REFERENCES websites(id)
    );

CREATE TABLE customer_negotiation_rates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL,
  product_name TEXT NOT NULL,
  thickness TEXT NOT NULL,
  mesh_gap TEXT NOT NULL,
  warranty_years INTEGER NOT NULL,
  unit TEXT NOT NULL,
  max_rate_inr REAL NOT NULL,
  min_rate_inr REAL NOT NULL,
  bulk_sft_threshold INTEGER NOT NULL DEFAULT 1000,
  bulk_rate_inr REAL NOT NULL,
  notes TEXT
);

CREATE TABLE dead_letter_jobs (id TEXT PRIMARY KEY, job_type TEXT, payload_json TEXT, error_message TEXT, retry_count INTEGER DEFAULT 0, status TEXT DEFAULT 'failed', created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE deployment_gates (
      gate_id TEXT PRIMARY KEY,
      bundle_version TEXT NOT NULL,
      model_name TEXT NOT NULL,
      config_hash TEXT NOT NULL,
      regression_run_id TEXT NOT NULL,
      approved_by TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'approved',
      emergency_stop INTEGER NOT NULL DEFAULT 0,
      live_calls_enabled INTEGER NOT NULL DEFAULT 0,
      expires_at DATETIME NOT NULL,
      notes TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE device_push_subscriptions (
      id TEXT PRIMARY KEY,
      device_id TEXT NOT NULL,
      endpoint TEXT NOT NULL,
      keys_json TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (device_id) REFERENCES authorized_devices(device_id) ON DELETE CASCADE
    );

CREATE TABLE doc_share_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, doc_id TEXT, phone TEXT, pdf_url TEXT, status TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE doubt_escalation_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doubt_id TEXT NOT NULL,
      reopened_cycle INTEGER NOT NULL DEFAULT 0,
      escalation_level INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      priority TEXT DEFAULT 'normal',
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

CREATE TABLE doubt_escalation_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      reminder_6h_minutes INTEGER NOT NULL DEFAULT 360,
      escalation_24h_minutes INTEGER NOT NULL DEFAULT 1440,
      critical_first INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE fact_renderings (
      id TEXT PRIMARY KEY,
      fact_id TEXT NOT NULL,
      language TEXT NOT NULL,
      rendered_text TEXT NOT NULL,
      reviewed_by TEXT DEFAULT 'Owner',
      version INTEGER NOT NULL DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(fact_id, language),
      FOREIGN KEY (fact_id) REFERENCES canonical_facts(fact_id) ON DELETE CASCADE
    );

CREATE TABLE follow_up_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_phone TEXT DEFAULT '',
    customer_name TEXT DEFAULT '',
    task_type TEXT DEFAULT 'FOLLOW_UP',
    notes TEXT NOT NULL,
    due_at TEXT DEFAULT '',
    status TEXT DEFAULT 'PENDING',
    created_at TEXT DEFAULT (datetime('now'))
  );

CREATE TABLE indiamart_leads_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    query_id TEXT UNIQUE,
    sender_name TEXT DEFAULT '',
    sender_mobile TEXT DEFAULT '',
    sender_city TEXT DEFAULT '',
    product_name TEXT DEFAULT '',
    subject TEXT DEFAULT '',
    message TEXT DEFAULT '',
    whatsapp_status TEXT DEFAULT 'STANDBY',
    call_status TEXT DEFAULT 'STANDBY',
    created_at TEXT DEFAULT (datetime('now'))
  );

CREATE TABLE indiamart_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    crm_key TEXT DEFAULT '',
    auto_sync_enabled INTEGER DEFAULT 0,
    auto_whatsapp INTEGER DEFAULT 0,
    auto_call INTEGER DEFAULT 0,
    last_sync_at TEXT DEFAULT '',
    last_status TEXT DEFAULT 'Standby (Not Linked)'
  );

CREATE TABLE inventory (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      available_units REAL NOT NULL DEFAULT 0,
      unit_type TEXT NOT NULL DEFAULT 'BAG', -- 'BAG', 'ROLL', 'SFT'
      warehouse_location TEXT NOT NULL DEFAULT 'Hyderabad Central Warehouse',
      last_updated DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

CREATE TABLE knowledge_bundles (
      bundle_version TEXT PRIMARY KEY,
      notes TEXT DEFAULT '',
      snapshot_json TEXT NOT NULL,
      snapshot_sha256 TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      published_by TEXT NOT NULL DEFAULT 'Owner',
      published_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE knowledge_chunks (
      id TEXT PRIMARY KEY,
      document_id TEXT,
      title TEXT,
      content TEXT NOT NULL,
      category TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (document_id) REFERENCES knowledge_documents(id) ON DELETE CASCADE
    );

CREATE TABLE knowledge_documents (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      file_type TEXT NOT NULL, -- 'pdf', 'csv', 'txt', 'catalog', 'price_list'
      file_size INTEGER NOT NULL,
      file_path TEXT NOT NULL,
      summary TEXT,
      chunks_count INTEGER DEFAULT 0,
      status TEXT DEFAULT 'INDEXED', -- 'INDEXED', 'PROCESSING', 'FAILED'
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE lead_activities (
      id TEXT PRIMARY KEY,
      lead_id TEXT NOT NULL,
      activity_type TEXT NOT NULL, -- 'STAGE_CHANGE', 'VAN_ASSIGNED', 'PAYMENT_LOGGED', 'WHATSAPP_SENT', 'NOTE_ADDED'
      description TEXT NOT NULL,
      performed_by TEXT DEFAULT 'SYSTEM',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE
    );

CREATE TABLE leads (
      id TEXT PRIMARY KEY,
      website_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      city TEXT DEFAULT 'Hyderabad',
      locality TEXT,
      requirement_summary TEXT,
      stage TEXT NOT NULL DEFAULT 'NEW', -- 'NEW', 'QUALIFIED', 'QUOTATION_SENT', 'NEGOTIATION', 'APPROVED', 'ORDER_CONFIRMED'
      estimated_value REAL DEFAULT 0,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP, pillar TEXT DEFAULT "doorstep_service", pipeline_stage TEXT DEFAULT "NEW_INQUIRY", technician_id TEXT, technician_name TEXT, technician_phone TEXT, visit_date TEXT, visit_slot TEXT, area_zone TEXT, payment_status TEXT DEFAULT "UNPAID", advance_amount REAL DEFAULT 0, balance_amount REAL DEFAULT 0, payment_mode TEXT, payment_ref TEXT, dispatch_transporter TEXT, lr_number TEXT, dispatch_date TEXT, human_takeover INTEGER DEFAULT 0, channel TEXT DEFAULT 'web_form', source_url TEXT, ip_address TEXT, whatsapp_status TEXT DEFAULT 'PENDING', whatsapp_number TEXT, expected_delivery_date TEXT, delivery_status TEXT DEFAULT 'PENDING', parcels_count INTEGER DEFAULT 1, snooze_until DATETIME, scheduled_callback_at DATETIME, preferred_contact_time TEXT, opt_out INTEGER DEFAULT 0, last_customer_message_at DATETIME, priority TEXT DEFAULT "P2", assigned_agent TEXT DEFAULT "AI Sales Brain", auto_follow_up_paused INTEGER DEFAULT 0, payment_verification_status TEXT DEFAULT "NONE", voice_call_count INTEGER DEFAULT 0, last_voice_call_at DATETIME, is_blacklisted INTEGER DEFAULT 0, blacklist_reason TEXT DEFAULT '',
      FOREIGN KEY (website_id) REFERENCES websites(id)
    );

CREATE TABLE lesson_language_status (lesson_id TEXT, lang TEXT, status TEXT DEFAULT 'published', updated_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (lesson_id, lang));

CREATE TABLE message_receipts (
      id TEXT PRIMARY KEY,
      wamid TEXT NOT NULL,
      recipient_phone TEXT NOT NULL,
      status TEXT NOT NULL, -- 'sent', 'delivered', 'read', 'failed'
      error_code TEXT,
      error_message TEXT,
      timestamp TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE owner_approvals (
      id TEXT PRIMARY KEY,
      lead_id TEXT NOT NULL,
      quotation_id TEXT,
      requested_by TEXT DEFAULT 'AI_ORCHESTRATOR',
      reason TEXT NOT NULL, -- e.g. 'Customer requested 12% discount exceeding 5% autonomous limit'
      requested_discount_pct REAL,
      proposed_rate REAL,
      status TEXT DEFAULT 'PENDING', -- 'PENDING', 'APPROVED', 'REJECTED'
      owner_comments TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      decided_at DATETIME, decided_by_device_id TEXT, decided_by_user TEXT,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE,
      FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE SET NULL
    );

CREATE TABLE payment_credits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_app TEXT NOT NULL,
    package_name TEXT DEFAULT '',
    amount_inr REAL DEFAULT 0,
    utr TEXT DEFAULT '',
    sender_info TEXT DEFAULT '',
    raw_text TEXT NOT NULL,
    device_id TEXT DEFAULT 'android_owner',
    received_at TEXT DEFAULT (datetime('now'))
  );

CREATE TABLE payment_verifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_phone TEXT DEFAULT '',
    customer_name TEXT DEFAULT '',
    extracted_amount REAL DEFAULT 0,
    extracted_utr TEXT DEFAULT '',
    payment_app TEXT DEFAULT '',
    screenshot_status TEXT DEFAULT '',
    match_status TEXT DEFAULT 'PENDING_CREDIT',
    matched_credit_id INTEGER DEFAULT NULL,
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now'))
  );

CREATE TABLE portfolio_media (
          id TEXT PRIMARY KEY,
          product_category TEXT NOT NULL,
          media_type TEXT NOT NULL DEFAULT 'image',
          title TEXT,
          url TEXT NOT NULL,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

CREATE TABLE price_history (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL,
    tenant_id TEXT DEFAULT 'ALL',
    field_changed TEXT NOT NULL,
    old_value TEXT,
    new_value TEXT,
    changed_by TEXT NOT NULL,
    effective_from DATE DEFAULT CURRENT_DATE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

CREATE TABLE pricing_overrides (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    override_rate REAL NOT NULL,
    gst_pct REAL DEFAULT NULL,
    effective_from DATE DEFAULT CURRENT_DATE,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

CREATE TABLE pricing_rules (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      customer_type TEXT NOT NULL DEFAULT 'retail', -- 'retail', 'contractor', 'wholesale'
      min_quantity REAL NOT NULL DEFAULT 1,
      rate_per_unit REAL NOT NULL,
      max_ai_discount_pct REAL NOT NULL DEFAULT 5.0, -- Max % discount AI can grant autonomously
      effective_from DATE DEFAULT CURRENT_DATE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

CREATE TABLE products (
      id TEXT PRIMARY KEY,
      brand TEXT NOT NULL, -- 'RUSSEA', 'GARWARE', 'GCM'
      category TEXT NOT NULL, -- 'Cricket Nets', 'Pigeon Nets', 'Invisible Grills', etc.
      product_name TEXT NOT NULL,
      material TEXT NOT NULL, -- 'HDPE Braided', 'High-Tenacity Nylon', 'SS 316 Marine Grade'
      thickness TEXT NOT NULL, -- '2.5mm', '2.0mm', '1.5mm'
      mesh_size TEXT NOT NULL, -- '40mm', '30mm', '50mm'
      color TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT 'SFT', -- 'SFT', 'BAG', 'ROLL'
      specification TEXT,
      warranty_years INTEGER DEFAULT 5,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    , requires_site_visit INTEGER DEFAULT 0, supply_only INTEGER DEFAULT 0, turnkey_project INTEGER DEFAULT 0, sku TEXT, price REAL DEFAULT 0, gst_pct REAL DEFAULT 18, stock_status TEXT DEFAULT "IN_STOCK", image_url TEXT, payment_link TEXT);

CREATE TABLE quotations (
      id TEXT PRIMARY KEY,
      quote_number TEXT NOT NULL UNIQUE, -- 'GCM-QT-2026-XXXX'
      lead_id TEXT NOT NULL,
      website_id TEXT NOT NULL,
      project_name TEXT NOT NULL,
      dimensions_text TEXT,
      subtotal REAL NOT NULL,
      discount_pct REAL DEFAULT 0,
      discount_amount REAL DEFAULT 0,
      taxable_amount REAL NOT NULL,
      gst_pct REAL DEFAULT 18.0,
      gst_amount REAL NOT NULL,
      transport_charges REAL DEFAULT 0,
      installation_charges REAL DEFAULT 0,
      grand_total REAL NOT NULL,
      status TEXT DEFAULT 'DRAFT', -- 'DRAFT', 'SENT', 'ACCEPTED', 'EXPIRED', 'REJECTED'
      pdf_filename TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP, doc_id TEXT, view_url TEXT, pdf_url TEXT, convert_invoice_url TEXT, company_name TEXT,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE,
      FOREIGN KEY (website_id) REFERENCES websites(id)
    );

CREATE TABLE quote_items (
      id TEXT PRIMARY KEY,
      quotation_id TEXT NOT NULL,
      product_id TEXT,
      item_name TEXT NOT NULL,
      specification TEXT,
      quantity REAL NOT NULL,
      unit TEXT NOT NULL,
      unit_rate REAL NOT NULL,
      amount REAL NOT NULL,
      FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
    );

CREATE TABLE quote_provenance (
      quote_id TEXT PRIMARY KEY,
      sku TEXT NOT NULL,
      region TEXT NOT NULL,
      length_ft REAL NOT NULL,
      width_ft REAL NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      area_sqft REAL NOT NULL,
      subtotal_paise INTEGER NOT NULL,
      installation_paise INTEGER NOT NULL,
      gst_paise INTEGER NOT NULL,
      total_paise INTEGER NOT NULL,
      discount_pct INTEGER NOT NULL DEFAULT 0,
      catalog_version TEXT NOT NULL,
      bundle_version TEXT NOT NULL,
      approval_id TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'te',
      rendered_quote TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE regional_agents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    language TEXT NOT NULL,
    gender TEXT NOT NULL,
    role_mode TEXT DEFAULT 'Note-Taker',
    is_lead INTEGER DEFAULT 0,
    calls_handled INTEGER DEFAULT 0,
    last_lead_note TEXT DEFAULT '',
    updated_at TEXT DEFAULT (datetime('now'))
  );

CREATE TABLE regression_runs (
      run_id TEXT PRIMARY KEY,
      total_cases INTEGER NOT NULL,
      passed_cases INTEGER NOT NULL,
      failed_cases INTEGER NOT NULL,
      bundle_version TEXT NOT NULL,
      model_name TEXT NOT NULL DEFAULT 'gcm-sales:latest',
      results_json TEXT NOT NULL,
      triggered_by TEXT NOT NULL DEFAULT 'Admin',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE system_notifications (id TEXT PRIMARY KEY, category TEXT, title TEXT, body TEXT, severity TEXT DEFAULT 'medium', state TEXT DEFAULT 'unread', assigned_to TEXT, snooze_until TEXT, source_ref TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE teaching_lessons (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      author TEXT NOT NULL DEFAULT 'Owner',
      language TEXT NOT NULL DEFAULT 'te',
      audio_filename TEXT,
      audio_sha256 TEXT NOT NULL,
      audio_bytes INTEGER DEFAULT 0,
      asr_transcript TEXT DEFAULT '',
      corrected_transcript TEXT NOT NULL,
      extracted_rules_json TEXT DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'pending_review',
      version INTEGER NOT NULL DEFAULT 1,
      reviewed_by TEXT,
      reviewed_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE team_agents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT,
      role TEXT DEFAULT 'SALES_AGENT', -- 'ADMIN', 'SALES_AGENT', 'SUPPORT', 'FIELD_MANAGER'
      phone TEXT,
      avatar TEXT,
      status TEXT DEFAULT 'ONLINE', -- 'ONLINE', 'AWAY', 'OFFLINE'
      active_chats_count INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE technicians (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      vehicle_no TEXT,
      zone TEXT NOT NULL,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE translated_review_clips (
      clip_id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      start_ms INTEGER NOT NULL,
      end_ms INTEGER NOT NULL,
      source_language TEXT NOT NULL DEFAULT 'ta',
      source_audio_sha256 TEXT NOT NULL,
      original_transcript TEXT NOT NULL,
      telugu_translation TEXT NOT NULL,
      english_translation TEXT NOT NULL,
      synthesized_audio_label TEXT NOT NULL DEFAULT 'Lalitha Synthesized Translation (Non-Original)',
      is_synthesized INTEGER NOT NULL DEFAULT 1,
      uncertain_flag INTEGER NOT NULL DEFAULT 0,
      linked_lesson_id TEXT,
      review_status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE voice_call_logs (
      id TEXT PRIMARY KEY,
      call_sid TEXT UNIQUE,
      provider TEXT NOT NULL DEFAULT 'vapi', -- 'vapi', 'exotel', 'twilio', 'plivo'
      lead_id TEXT,
      phone TEXT NOT NULL,
      direction TEXT NOT NULL DEFAULT 'inbound', -- 'inbound', 'outbound'
      status TEXT NOT NULL DEFAULT 'initiated', -- 'initiated', 'ringing', 'in_progress', 'completed', 'failed', 'busy', 'no_answer'
      duration_seconds INTEGER DEFAULT 0,
      recording_url TEXT,
      transcript TEXT,
      detected_language TEXT DEFAULT 'en', -- 'te', 'hi', 'en'
      intent_summary TEXT,
      qualification_data TEXT, -- JSON
      callback_requested_at DATETIME,
      human_handoff INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL
    );

CREATE TABLE voice_latency_metrics (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, provider TEXT, vad_ms REAL DEFAULT 0, stt_ms REAL DEFAULT 0, rag_ms REAL DEFAULT 0, llm_ms REAL DEFAULT 0, tts_ms REAL DEFAULT 0, ttfa_ms REAL DEFAULT 0, total_ms REAL DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE webhook_idempotency (
      wamid TEXT PRIMARY KEY,
      sender_phone TEXT,
      msg_hash TEXT,
      status TEXT DEFAULT 'PROCESSED', -- 'RECEIVED', 'PROCESSING', 'PROCESSED', 'FAILED'
      received_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE websites (
      id TEXT PRIMARY KEY,
      domain TEXT NOT NULL,
      brand_name TEXT NOT NULL,
      tagline TEXT,
      primary_phone TEXT NOT NULL,
      primary_email TEXT NOT NULL,
      allowed_categories TEXT NOT NULL, -- JSON array
      primary_color TEXT DEFAULT '#2563eb',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    , business_model TEXT DEFAULT "doorstep_service");

CREATE TABLE whatsapp_connections (
      id TEXT PRIMARY KEY,
      phone_number TEXT NOT NULL,
      display_name TEXT NOT NULL,
      phone_number_id TEXT NOT NULL,
      waba_id TEXT NOT NULL,
      access_token TEXT,
      webhook_verify_token TEXT DEFAULT 'gcm_whatsapp_verify_2026',
      quality_rating TEXT DEFAULT 'GREEN',
      status TEXT DEFAULT 'CONNECTED', -- 'CONNECTED', 'PENDING', 'DISCONNECTED'
      is_default INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE worker_execution_history (id INTEGER PRIMARY KEY AUTOINCREMENT, worker_name TEXT, execution_type TEXT, started_at TEXT, finished_at TEXT, audited_count INTEGER DEFAULT 0, doubts_added INTEGER DEFAULT 0, status TEXT, error_message TEXT, pid INTEGER, duration_ms INTEGER);

CREATE TABLE worker_heartbeats (worker_name TEXT PRIMARY KEY, payload_json TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);

CREATE INDEX idx_admin_api_tokens_hash ON admin_api_tokens(token_hash);

CREATE INDEX idx_admin_sessions_user ON admin_sessions(username);

CREATE INDEX idx_admin_users_username ON admin_users(username);

CREATE UNIQUE INDEX idx_agent_call_notes_provider_call ON agent_call_notes(provider, provider_call_id) WHERE provider IS NOT NULL AND provider_call_id IS NOT NULL;

CREATE UNIQUE INDEX idx_agent_note_call ON agent_call_notes(source_call_key);

CREATE INDEX idx_agent_work_logs_created ON agent_work_logs(created_at DESC);

CREATE INDEX idx_agent_work_logs_persona ON agent_work_logs(persona_name);

CREATE INDEX idx_ai_doubts_status ON ai_doubts_queue(status);

CREATE INDEX idx_chunks_doc ON knowledge_chunks(document_id);

CREATE UNIQUE INDEX idx_conversations_session_id ON conversations(session_id);

CREATE UNIQUE INDEX idx_doubt_esc_dedupe
      ON doubt_escalation_history(doubt_id, reopened_cycle, escalation_level);

CREATE INDEX idx_price_history_created ON price_history(created_at DESC);

CREATE INDEX idx_price_history_prod ON price_history(product_id);

CREATE INDEX idx_pricing_overrides_tenant ON pricing_overrides(tenant_id);

CREATE INDEX idx_receipts_phone ON message_receipts(recipient_phone);

CREATE INDEX idx_receipts_wamid ON message_receipts(wamid);

CREATE INDEX idx_webhook_idempotency_time ON webhook_idempotency(received_at DESC);

