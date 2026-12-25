
// ── Ultra-Decorative Toast Notification System (Replaces Plain Browser Alerts) ──
function showGcmToast(msg, type = 'info') {
  const text = String(msg || '').trim();
  if (!text) return;
  let container = document.getElementById('gcm-toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'gcm-toast-container';
    document.body.appendChild(container);
  }
  const lower = text.toLowerCase();
  const resolvedType = type !== 'info' ? type : (
    /(fail|error|invalid|unable|expired|please |required|not found|denied)/.test(lower) ? 'error' :
    /(success|saved|updated|sent|approved|ready|verified|created)/.test(lower) ? 'success' : 'info'
  );
  const iconCls = resolvedType === 'success' ? 'fa-circle-check' : (resolvedType === 'error' ? 'fa-triangle-exclamation' : 'fa-sparkles');
  const title = resolvedType === 'success' ? 'Success' : (resolvedType === 'error' ? 'Attention' : 'ChatGCM Notice');
  const el = document.createElement('div');
  el.className = `gcm-toast ${resolvedType}`;
  el.innerHTML = `
    <div class="gcm-toast-icon"><i class="fas ${iconCls}"></i></div>
    <div style="flex:1;min-width:0;">
      <div style="font-size:12px;font-weight:800;letter-spacing:0.4px;text-transform:uppercase;color:#94a3b8;margin-bottom:2px;">${title}</div>
      <div style="font-size:13.5px;font-weight:600;line-height:1.4;color:#f8fafc;word-break:break-word;">${escapeHtml(text)}</div>
    </div>
    <button onclick="this.parentElement.remove()" style="background:none;border:none;color:#94a3b8;cursor:pointer;font-size:14px;padding:2px;">&times;</button>
    <div class="gcm-toast-bar"></div>
  `;
  container.appendChild(el);
  setTimeout(() => { if (el.parentElement) el.remove(); }, 4300);
}
window.alert = (m) => showGcmToast(m);

/**
 * ChatGCM — Executive AI Command Center
 * Modern Omnichannel Engine & Live WhatsApp Web Controller
 * Official Meta Cloud API: +91 99123 99334
 */

// ── Global Authenticated Fetch Interceptor & Session Security ───────────────
const _nativeFetch = window.fetch;
window.fetch = async function(resource, init = {}) {
  const token = localStorage.getItem('chatgcm_token') || localStorage.getItem('gcm_admin_token') || localStorage.getItem('adminKey') || '';
  init.headers = init.headers || {};
  if (init.headers instanceof Headers) {
    if (token && !init.headers.has('Authorization')) {
      init.headers.set('Authorization', `Bearer ${token}`);
    }
    if (token && !init.headers.has('X-Admin-Key')) {
      init.headers.set('X-Admin-Key', token);
    }
  } else if (Array.isArray(init.headers)) {
    if (token) {
      init.headers.push(['Authorization', `Bearer ${token}`]);
      init.headers.push(['X-Admin-Key', token]);
    }
  } else {
    if (token && !init.headers['Authorization']) {
      init.headers['Authorization'] = `Bearer ${token}`;
    }
    if (token && !init.headers['X-Admin-Key']) {
      init.headers['X-Admin-Key'] = token;
    }
  }

  const response = await _nativeFetch(resource, init);
  if (response.status === 401 && !String(resource).includes('/api/admin/login')) {
    localStorage.removeItem('chatgcm_token');
    localStorage.removeItem('gcm_admin_token');
    localStorage.removeItem('adminKey');
    localStorage.removeItem('gcm_admin_user');
    localStorage.removeItem('gcm_admin_expires_at');
    window.location.replace('/login.html');
  }
  return response;
};

window.adminSignOut = function() {
  localStorage.removeItem('chatgcm_token');
  localStorage.removeItem('gcm_admin_token');
  localStorage.removeItem('adminKey');
  localStorage.removeItem('gcm_admin_user');
  localStorage.removeItem('gcm_admin_expires_at');
  localStorage.removeItem('userRole');
  window.location.replace('/login.html');
};

// Global State
let currentTab = 'whatsapp-hub';
let selectedWebsite = 'all';
let allLeads = [];
let allConversations = [];
let activeChatPhone = null;
let activeChatLead = null;
let pollingInterval = null;
let noWaLeads = [];
let sseSource = null;

// Website metadata dictionary (9 Official GCM Portals)
const GCM_WEBSITES = {
  'gcmsafetynets': {
    name: 'GCM Safety Nets',
    domain: 'gcmsafetynets.in',
    color: '#059669',
    badgeClass: 'badge-green',
    city: 'Hyderabad & Regional',
    primaryProduct: 'Balcony & Pigeon Safety Nets'
  },
  'netsocean': {
    name: 'NetsOcean Wholesale',
    domain: 'netsocean.com',
    color: '#14b8a6',
    badgeClass: 'badge-cyan',
    city: 'Pan-India B2B Supply',
    primaryProduct: 'Sports Turf Nets & HDPE Bundles'
  },
  'gcm-enterprises': {
    name: 'GCM Enterprises',
    domain: 'gcm.enterprises',
    color: '#f59e0b',
    badgeClass: 'badge-amber',
    city: 'Pan-India Corporate',
    primaryProduct: 'Turnkey Sports & Construction'
  },
  'ushaleads': {
    name: 'Usha Leads',
    domain: 'ushaleads.in',
    color: '#8b5cf6',
    badgeClass: 'badge-indigo',
    city: 'Verified Portal Inquiries',
    primaryProduct: 'Residential Netting Direct Inquiries'
  },
  'netsdial': {
    name: 'NetsDial Directory',
    domain: 'netsdial.com',
    color: '#ec4899',
    badgeClass: 'badge-pink',
    city: 'Telangana & AP Network',
    primaryProduct: 'Local Safety Net Network'
  },
  'gcminvisiblegrills': {
    name: 'GCM Invisible Grills',
    domain: 'gcminvisiblegrills.com',
    color: '#6366f1',
    badgeClass: 'badge-indigo',
    city: 'Premium Residential',
    primaryProduct: 'AISI 316 Marine Invisible Grills'
  },
  'gcmnetting': {
    name: 'GCM Netting Bangalore',
    domain: 'gcmnetting.com',
    color: '#2563eb',
    badgeClass: 'badge-blue',
    city: 'Bangalore & Karnataka',
    primaryProduct: 'Apartment & Balcony Nets'
  },
  'russea': {
    name: 'RUSSEA™ Branded Nets',
    domain: 'russea.in',
    color: '#10b981',
    badgeClass: 'badge-green',
    city: 'Commercial & Export',
    primaryProduct: 'High-Tenacity ISO Branded Nets'
  },
  'gcmnettingsolutions': {
    name: 'GCM Netting Solutions',
    domain: 'gcmnettingsolutions.com',
    color: '#0284c7',
    badgeClass: 'badge-blue',
    city: 'Chennai & Tamil Nadu',
    primaryProduct: 'Balcony & Industrial Safety Nets'
  }
};

// ── Initialization ─────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initTabNavigation();
  loadAllData();
  startAutoRefresh();
  initSSEStream();

  // Initial tab setup: ensure global stats are appropriately hidden for full-screen operational tools
  const globalStats = document.getElementById('global-stats-grid');
  const contentWrapper = document.querySelector('.content-wrapper');
  if (currentTab === 'whatsapp-hub') {
    if (globalStats) globalStats.style.display = 'none';
    if (contentWrapper) contentWrapper.classList.add('hub-mode');
  } else if (globalStats && (currentTab === 'meta-connection' || currentTab === 'catalog-syncer')) {
    globalStats.style.display = 'none';
  }

  // Smart Chat Scroll Listener: show floating scroll button when scrolled up
  const waStream = document.getElementById('wa-messages-stream');
  if (waStream) {
    waStream.addEventListener('scroll', () => {
      const scrollBtn = document.getElementById('wa-scroll-bottom-btn');
      if (!scrollBtn) return;
      const distanceFromBottom = waStream.scrollHeight - waStream.scrollTop - waStream.clientHeight;
      if (distanceFromBottom > 140) {
        scrollBtn.style.display = 'inline-flex';
      } else {
        scrollBtn.style.display = 'none';
      }
    });
  }

  // Listen for ESC key to close any modal or mobile drawer
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-overlay').forEach(m => m.classList.add('hidden'));
      closeMobileSidebar();
    }
  });
});

function initTabNavigation() {
  document.querySelectorAll('.nav-item[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-tab');
      switchTab(tab);
    });
  });
}

function switchTab(tabId) {
  currentTab = tabId;

  // Update nav buttons
  document.querySelectorAll('.nav-item[data-tab]').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-tab') === tabId);
  });

  // Update panels
  document.querySelectorAll('.tab-panel').forEach(p => {
    p.classList.toggle('active', p.id === `tab-${tabId}`);
  });

  // Hide repetitive 167/13/100/0 KPI strip on non-CRM tabs so each page stays clean
  const kpiStrip = document.querySelector('.kpi-grid');
  if (kpiStrip) {
    const showKpiTabs = new Set(['leads', 'quotations', 'kanban', 'logistics', 'websites']);
    kpiStrip.style.display = showKpiTabs.has(tabId) ? '' : 'none';
  }

  // Update Header Titles
  const headers = {
    'whatsapp-hub': [
      'Multi-Agent Shared Inbox (Live WhatsApp Hub)',
      'Real-time team collaboration on +91 99123 99334 • AI auto-pilot & human manual takeover'
    ],
    'kanban': [
      'Sales Pipeline Kanban (5 Standardized States)',
      'Real-time drag-and-drop lead state tracking • Synchronized from incoming WhatsApp messages'
    ],
    'meta-connection': [
      'Meta Cloud API Connection & Webhooks',
      'Official WhatsApp Business Platform (WABA) connection, developer webhooks & telemetry'
    ],
    'knowledge-rag': [
      'Business Knowledge Base & RAG Engine',
      'Parse PDFs, catalogs, and pricing sheets to power automated WhatsApp replies'
    ],
    'catalog-syncer': [
      'E-Commerce Catalog Syncer',
      'Manage inventory, stock status, and dispatch product cards with 0% fee UPI QR links'
    ],
    'leads': [
      'Hot Leads Master CRM',
      'Dense customer roster across all channels (Web, Phone Call, WhatsApp, UshaLeads)'
    ],
    'quotations': [
      'Turnkey Quotations & Estimations',
      'Sequential quotations with SBI Bank A/C 44979437825 and UPI gcmenterprises@ybl'
    ],
    'logistics': [
      'Logistics & Bilty Docket Tracker',
      'Consignments in-transit with automated 48-hour delivery follow-up'
    ],
    'websites': [
      '9 Official GCM Websites Sync',
      'Unified brand portfolio, real-time ingestion, and traffic status'
    ],
    'approvals': [
      'Owner Decision Queue',
      'Negotiation exceptions and discount approvals (> 4% guardrail)'
    ],
    'agent-audit': [
      'Regional Agent Performance & Real-Time Audit Trail',
      'Audit log of regional human personas defending RUSSEA™ registered trademark and driving sales'
    ],
    'gcm-ai-studio': [
      'GCM-AI Voice Studio & 7-Milestone Governance Plan',
      'Owner Telugu Teaching Studio, Multilingual Bundles, Deterministic Pricing, Call Audit, Regression & Deployment Gate'
    ],
    'customer-rates': [
      'Customer Rates & AI Negotiation Rules',
      'Master Supply-Only, Supply+Install, Labor, Turf, Grills & Hangers rates synced live to AI Voice & Chat'
    ]
  };

  if (headers[tabId]) {
    document.getElementById('tab-heading').textContent = headers[tabId][0];
    document.getElementById('tab-subheading').textContent = headers[tabId][1];
  }

  // Global Stats & full-screen workspace toggle
  const globalStats = document.getElementById('global-stats-grid');
  const contentWrapper = document.querySelector('.content-wrapper');

  if (tabId === 'whatsapp-hub') {
    if (globalStats) globalStats.style.display = 'none';
    if (contentWrapper) contentWrapper.classList.add('hub-mode');
  } else {
    if (contentWrapper) contentWrapper.classList.remove('hub-mode');
    if (globalStats) {
      if (tabId === 'meta-connection' || tabId === 'catalog-syncer' || tabId === 'gcm-ai-studio') {
        globalStats.style.display = 'none';
      } else {
        globalStats.style.display = 'grid';
      }
    }
  }

  // Auto-close mobile sidebar drawer when navigating
  closeMobileSidebar();

  // Tab-specific initializations
  if (tabId === 'whatsapp-hub') {
    loadWhatsAppConversations();
  } else if (tabId === 'kanban') {
    renderKanbanBoard();
  } else if (tabId === 'leads') {
    renderLeadsTable();
  } else if (tabId === 'quotations') {
    loadQuotations();
  } else if (tabId === 'logistics') {
    renderLogisticsTable();
  } else if (tabId === 'websites') {
    renderWebsitesGrid();
  } else if (tabId === 'approvals') {
    loadApprovals();
  } else if (tabId === 'agent-audit') {
    loadAgentPerformance();
  } else if (tabId === 'catalog-syncer') {
    loadCatalogItems();
  } else if (tabId === 'gcm-ai-studio') {
    loadGcmAiStudio();
  } else if (tabId === 'customer-rates') {
    loadNegotiationRatesTable();
  }
}

// ── Master Data Loader ─────────────────────────────────────────────────────────
async function loadAllData() {
  try {
    await Promise.allSettled([
      fetchStats(),
      fetchLeads(),
      loadWhatsAppConversations(),
      checkNoWhatsAppAlerts(),
      loadQuotations(),
      loadApprovals(),
      loadAgentPerformance(true)
    ]);
  } catch (err) {
    console.error('Error loading master data:', err);
  }
}

function startAutoRefresh() {
  if (pollingInterval) clearInterval(pollingInterval);
  // Auto-refresh every 5 seconds for real-time live WhatsApp and lead updates
  pollingInterval = setInterval(async () => {
    if (currentTab === 'whatsapp-hub' && activeChatPhone) {
      loadActiveChatMessages(activeChatPhone, false); // silent background reload
    }
    // Periodic light refresh
    fetchStats(true);
  }, 5000);
}

// ── Brand Filtering (9 Websites) ──────────────────────────────────────────────
function filterByWebsite(siteKey) {
  selectedWebsite = siteKey;
  document.querySelectorAll('.brand-pill').forEach(pill => {
    pill.classList.toggle('active', pill.getAttribute('data-site') === siteKey);
  });

  if (currentTab === 'kanban') {
    renderKanbanBoard();
  } else if (currentTab === 'leads') {
    renderLeadsTable();
  } else if (currentTab === 'whatsapp-hub') {
    renderWhatsAppThreadsList();
  }
}

// ── 1. Live WhatsApp Hub ───────────────────────────────────────────────────────
async function loadWhatsAppConversations() {
  try {
    const res = await fetch('/api/whatsapp/conversations');
    const data = await res.json();
    if (data.success && Array.isArray(data.conversations)) {
      // Deduplicate conversations by clean 10-digit phone
      const uniqueConversations = [];
      const seenPhones = new Set();
      for (const c of data.conversations) {
        const key = (c.phone || '').replace(/\D/g, '').slice(-10);
        if (!key || seenPhones.has(key)) continue;
        seenPhones.add(key);
        uniqueConversations.push(c);
      }
      allConversations = uniqueConversations;
      document.getElementById('stat-wa-chats').textContent = allConversations.length;
      document.getElementById('wa-active-count').textContent = allConversations.length;
      renderWhatsAppThreadsList();

      // If no chat selected yet and conversations exist, select first thread
      if (!activeChatPhone && allConversations.length > 0) {
        selectConversation(allConversations[0].phone);
      }
    }
  } catch (err) {
    console.error('Failed to load WhatsApp conversations:', err);
  }
}


// ── Rich WhatsApp Message Parser & Clean Snippet Helpers ──────────────────────────
function formatWhatsAppText(rawText) {
  if (!rawText) return '';
  let text = escapeHtml(rawText);

  // Bold: **text** or *text*
  text = text.replace(/\*\*(.*?)\*\*/g, '<strong class="msg-bold">$1</strong>');
  text = text.replace(/\*([^\*\n]+)\*/g, '<strong class="msg-bold">$1</strong>');

  // Italics: _text_
  text = text.replace(/_([^_]+)_/g, '<em class="msg-italic">$1</em>');

  // Strikethrough: ~text~
  text = text.replace(/~([^~\n]+)~/g, '<del class="msg-del">$1</del>');

  // Monospace code: `code`
  text = text.replace(/`([^`\n]+)`/g, '<code class="msg-code">$1</code>');

  // Currency highlighting: ₹12,345 or Rs 12,345
  text = text.replace(/([₹Rs\.]+[\s]*[\d,]+(?:\.\d+)?)/g, '<span class="msg-currency">$1</span>');

  // Bullets: lines starting with • or -
  text = text.replace(/^[\s]*[•\-]\s*(.*)$/gm, '<div class="msg-bullet"><span class="bullet-dot">▸</span> $1</div>');

  // Newlines to br
  text = text.replace(/\n/g, '<br>');

  return text;
}

function cleanThreadSnippet(rawText) {
  if (!rawText) return 'Connected to WhatsApp';
  let clean = String(rawText)
    .replace(/[*_~`#]/g, '')       // strip markdown markers
    .replace(/\s+/g, ' ')          // collapse multiple spaces and newlines
    .trim();
  if (clean.length > 50) {
    clean = clean.substring(0, 48) + '...';
  }
  return escapeHtml(clean);
}

function renderWhatsAppThreadsList() {
  const container = document.getElementById('wa-threads-list');
  const query = (document.getElementById('wa-search-input')?.value || '').toLowerCase().trim();

  let filtered = allConversations.filter(c => {
    // Team Agent Filter
    if (selectedAgentFilter !== 'ALL') {
      const assigned = c.assigned_agent || c.assignedAgent || '';
      if (selectedAgentFilter === 'UNASSIGNED') {
        if (assigned !== '') return false;
      } else {
        if (!assigned.toLowerCase().includes(selectedAgentFilter.toLowerCase())) return false;
      }
    }

    const custName = c.customerName || c.customer_name || '';
    const lastContent = typeof c.lastMessage === 'string' ? c.lastMessage : (c.lastMessage?.content || '');
    if (!query) return true;
    return custName.toLowerCase().includes(query) ||
           (c.phone && c.phone.includes(query)) ||
           lastContent.toLowerCase().includes(query);
  });

  // Client-side deduplication to guarantee no double cards
  const uniqueFiltered = [];
  const seenFilterPhones = new Set();
  for (const c of filtered) {
    const key = (c.phone || '').replace(/\D/g, '').slice(-10);
    if (!key || seenFilterPhones.has(key)) continue;
    seenFilterPhones.add(key);
    uniqueFiltered.push(c);
  }

  if (uniqueFiltered.length === 0) {
    container.innerHTML = `
      <div style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 13px;">
        <i class="fab fa-whatsapp" style="font-size: 24px; opacity:0.5; margin-bottom:8px; display:block;"></i>
        No active WhatsApp conversations found
      </div>
    `;
    return;
  }

  container.innerHTML = uniqueFiltered.map(c => {
    const cleanPhone = (c.phone || '').replace(/\D/g, '');
    const isActive = activeChatPhone === cleanPhone;
    const custName = c.customerName || c.customer_name || ('Client +' + cleanPhone.slice(-4));
    const initial = custName.charAt(0).toUpperCase();
    const lastTime = c.lastTimestamp || c.lastMessage?.timestamp || c.updatedAt;
    const timeStr = lastTime ? formatTimestamp(lastTime) : '';
    const rawMsg = typeof c.lastMessage === 'string' ? c.lastMessage : (c.lastMessage?.content || '');
    const lastSnippet = cleanThreadSnippet(rawMsg);
    const lastRole = typeof c.lastMessage === 'object' ? c.lastMessage?.role : c.role;
    const isOutbound = lastRole === 'assistant' || lastRole === 'human_agent' || lastRole === 'user_owner';
    const isHuman = c.humanTakeover || c.human_takeover;
    const priority = (c.priority || 'P2').toUpperCase();

    // Delivery receipt tick
    const receiptStatus = (c.lastReceiptStatus || c.lastMessage?.receipt || 'sent').toLowerCase();
    let tickHtml = '';
    if (isOutbound) {
      if (receiptStatus === 'read') tickHtml = '<span class="tick-blue" title="Read by customer">✓✓ </span>';
      else if (receiptStatus === 'delivered') tickHtml = '<span title="Delivered">✓✓ </span>';
      else if (receiptStatus === 'failed') tickHtml = '<span class="tick-failed" title="Failed">⚠ </span>';
      else tickHtml = '<span title="Sent">✓ </span>';
    }

    return `
      <div class="wa-thread-card ${isActive ? 'active' : ''}" onclick="selectConversation('${cleanPhone}')" data-phone="${cleanPhone}">
        <div class="wa-thread-avatar">${initial}</div>
        <div class="wa-thread-info">
          <div class="wa-thread-row">
            <span class="wa-thread-name">${escapeHtml(custName)}</span>
            <span class="wa-thread-time">${timeStr}</span>
          </div>
          <div class="wa-thread-row">
            <span class="wa-thread-snippet">${isOutbound ? '<span style="color:var(--accent-green);">' + tickHtml + 'You: </span>' : ''}${lastSnippet}</span>
            <div style="display:flex; align-items:center; gap:4px; flex-shrink:0;">
              ${c.assigned_agent ? `<span class="agent-assigned-tag"><i class="fas fa-user-check"></i> ${escapeHtml(c.assigned_agent)}</span>` : ''}
              <span class="thread-priority-tag ${priority.toLowerCase()}">${priority}</span>
              ${isHuman ? '<span class="badge badge-amber" style="font-size:9px; padding:2px 4px;">Human</span>' : '<span class="badge badge-green" style="font-size:9px; padding:2px 4px;">AI</span>'}
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function filterWhatsAppThreads() {
  renderWhatsAppThreadsList();
}

async function selectConversation(phone) {
  const cleanPhone = (phone || '').replace(/\D/g, '');
  activeChatPhone = cleanPhone;
  
  // Highlight active card
  document.querySelectorAll('.wa-thread-card').forEach(el => {
    el.classList.toggle('active', el.getAttribute('data-phone') === cleanPhone);
  });

  // Find thread details
  const thread = allConversations.find(c => (c.phone || '').replace(/\D/g, '') === cleanPhone);
  const displayName = thread?.customerName || thread?.customer_name || ('Client +' + cleanPhone.slice(-4));
  
  document.getElementById('active-chat-name').textContent = displayName;
  document.getElementById('active-chat-phone').textContent = `+${cleanPhone}`;
  document.getElementById('active-chat-avatar').textContent = displayName.charAt(0).toUpperCase();

  // Update Header Priority Tag & Dropdowns
  const priorityEl = document.getElementById('active-priority-badge');
  const prioritySelect = document.getElementById('active-thread-priority');
  const stageSelect = document.getElementById('active-thread-stage');
  const brandEl = document.getElementById('active-chat-brand');

  const pVal = (thread?.priority || 'P2').toUpperCase();
  if (priorityEl) {
    priorityEl.style.display = 'inline-block';
    priorityEl.className = `thread-priority-tag ${pVal.toLowerCase()}`;
    priorityEl.textContent = pVal;
  }
  if (prioritySelect) {
    prioritySelect.value = pVal;
  }
  if (stageSelect) {
    stageSelect.value = thread?.pipeline_stage || thread?.leadStatus || activeChatLead?.pipeline_stage || 'NEW_LEAD';
  }
  const assignedAgentSelect = document.getElementById('active-chat-assigned-agent');
  if (assignedAgentSelect) {
    assignedAgentSelect.value = thread?.assigned_agent || thread?.assignedAgent || '';
  }
  if (brandEl) {
    brandEl.style.display = 'inline-block';
    brandEl.textContent = thread?.websiteDomain || thread?.websiteName || 'gcmsafetynets.in';
  }

  // Populate Customer Overview Panel (Region 3)
  const custPanelName = document.getElementById('cust-panel-name');
  const custPanelPhone = document.getElementById('cust-panel-phone');
  const custPanelWaLink = document.getElementById('cust-panel-wa-link');
  const custPanelWebsite = document.getElementById('cust-panel-website');
  const custPanelStage = document.getElementById('cust-panel-stage');
  const custPanelAgent = document.getElementById('cust-panel-agent');
  const custPanelProduct = document.getElementById('cust-panel-product');
  const custPanelDimensions = document.getElementById('cust-panel-dimensions');
  const custPanelPrice = document.getElementById('cust-panel-price');

  if (custPanelName) custPanelName.textContent = displayName;
  if (custPanelPhone) custPanelPhone.textContent = `+${cleanPhone}`;
  if (custPanelWaLink) custPanelWaLink.href = `https://wa.me/${cleanPhone}`;
  if (custPanelWebsite) custPanelWebsite.textContent = thread?.websiteDomain || thread?.websiteName || 'gcmsafetynets.in';
  if (custPanelStage) custPanelStage.textContent = (thread?.pipeline_stage || 'New Lead').replace('_', ' ');
  if (custPanelAgent) custPanelAgent.textContent = thread?.assigned_agent || thread?.assignedAgent || 'Gopichand (Admin)';
  if (custPanelProduct) custPanelProduct.textContent = thread?.serviceName || activeChatLead?.requirement || 'Balcony Safety Nets';
  if (custPanelDimensions) custPanelDimensions.textContent = thread?.dimensions || activeChatLead?.dimensions || 'Pending measurement';
  if (custPanelPrice) custPanelPrice.textContent = thread?.total_amount ? ('₹' + Number(thread.total_amount).toLocaleString('en-IN')) : '₹--';

  // Mobile layout switch to chat view (only if on screen <= 768px)
  const hubLayout = document.querySelector('.wa-hub-layout');
  const mobileBackBtn = document.getElementById('wa-mobile-back-btn');
  if (window.innerWidth <= 768) {
    if (hubLayout) hubLayout.classList.add('mobile-chat-open');
    if (mobileBackBtn) mobileBackBtn.style.display = 'inline-flex';
  } else {
    if (mobileBackBtn) mobileBackBtn.style.display = 'none';
  }

  loadInternalNotes(cleanPhone);

  // Show action bar, quick chips & composer
  document.getElementById('active-chat-actions').style.display = 'flex';
  document.getElementById('wa-quick-chips').style.display = 'flex';
  document.getElementById('wa-composer-area').style.display = 'flex';

  // Update AI Autopilot Button state
  updateAutoPilotBtn(thread?.humanTakeover || thread?.human_takeover);

  // Load message stream with forced scroll to bottom on thread selection
  loadActiveChatMessages(cleanPhone, true);
}

async function loadActiveChatMessages(phone, forceScroll = false) {
  const container = document.getElementById('wa-messages-stream');
  try {
    const res = await fetch(`/api/whatsapp/conversations/${phone}`);
    const data = await res.json();
    if (data.success && Array.isArray(data.messages)) {
      activeChatLead = data.lead || null;

      // Smart scroll detection: Check if user was already near bottom before rendering new messages
      const isNearBottom = container ? (container.scrollHeight - container.scrollTop - container.clientHeight <= 140) : true;

      renderMessages(data.messages);

      if (forceScroll || isNearBottom) {
        setTimeout(scrollToBottom, 50);
      } else {
        // User was reading older messages: show floating "Scroll to latest" button instead of jumping
        const scrollBtn = document.getElementById('wa-scroll-bottom-btn');
        if (scrollBtn) scrollBtn.style.display = 'inline-flex';
      }
    }
  } catch (err) {
    console.error('Failed to load active chat messages:', err);
  }
}

function scrollToBottom() {
  const container = document.getElementById('wa-messages-stream');
  if (container) {
    container.scrollTop = container.scrollHeight;
    const scrollBtn = document.getElementById('wa-scroll-bottom-btn');
    if (scrollBtn) scrollBtn.style.display = 'none';
  }
}

function scrollToBottomSmooth() {
  const container = document.getElementById('wa-messages-stream');
  if (container) {
    container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    const scrollBtn = document.getElementById('wa-scroll-bottom-btn');
    if (scrollBtn) scrollBtn.style.display = 'none';
  }
}

function renderMessages(messages) {
  const container = document.getElementById('wa-messages-stream');
  if (messages.length === 0) {
    container.innerHTML = `
      <div style="text-align:center; padding: 40px; color:var(--text-muted);">
        <i class="fab fa-whatsapp" style="font-size: 32px; color:var(--accent-green); margin-bottom: 10px; display:block;"></i>
        New conversation initialized. Type a message below to greet this customer directly from +91 99123 99334!
      </div>
    `;
    return;
  }

  container.innerHTML = messages.map(m => {
    const isHumanAgent = m.role === 'human_agent' || m.role === 'user_owner';
    const isAi = m.role === 'assistant';
    const isOutbound = isHumanAgent || isAi;
    const isCustomer = m.role === 'user' || m.role === 'customer';
    
    let bubbleClass = isOutbound ? 'outgoing' : 'incoming';
    if (isHumanAgent) bubbleClass += ' human-agent';

    let senderLabel = '';
    if (isHumanAgent) {
      senderLabel = '👤 Gopichand | Operations Admin';
    } else if (isAi) {
      senderLabel = '💼 GCM Enterprises Sales Team (+91 99123 99334)';
    } else {
      senderLabel = activeChatLead?.customer_name || 'WhatsApp Customer';
    }

    const timeStr = m.timestamp ? new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
    const formattedContent = formatWhatsAppText(m.content || '');

    // Real-Time Delivery Receipt Tick
    let tickHtml = '';
    if (isOutbound) {
      const receipt = (m.receipt || 'sent').toLowerCase();
      if (receipt === 'read') {
        tickHtml = '<span class="tick-blue" title="Read by customer">✓✓</span>';
      } else if (receipt === 'delivered') {
        tickHtml = '<span title="Delivered to device">✓✓</span>';
      } else if (receipt === 'failed') {
        tickHtml = `<span class="tick-failed" title="Delivery Failed: ${escapeHtml(m.errorCode || '')}">⚠ Failed</span>`;
      } else {
        tickHtml = '<span title="Sent to WhatsApp Cloud">✓</span>';
      }
    }

    const wamidAttr = m.wamid ? `data-wamid="${escapeHtml(m.wamid)}"` : '';

    return `
      <div class="wa-message-bubble ${bubbleClass}" ${wamidAttr}>
        <span class="wa-msg-sender">${senderLabel}</span>
        <div class="wa-msg-text">${formattedContent}</div>
        <span class="wa-msg-meta">${timeStr} ${tickHtml}</span>
      </div>
    `;
  }).join('');
}

async function sendManualWhatsAppReply() {
  const input = document.getElementById('wa-message-input');
  const message = input.value.trim();
  if (!message || !activeChatPhone) return;

  input.value = '';
  input.focus();

  // Optimistically append outgoing bubble
  const container = document.getElementById('wa-messages-stream');
  const tempDiv = document.createElement('div');
  tempDiv.className = 'wa-message-bubble outgoing human-agent';
  tempDiv.innerHTML = `
    <span class="wa-msg-sender">👤 Human Agent (Gopichand / Staff)</span>
    <div class="wa-msg-text">${escapeHtml(message).replace(/\n/g, '<br>')}</div>
    <span class="wa-msg-meta">${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • Sending...</span>
  `;
  container.appendChild(tempDiv);
  scrollToBottom();

  try {
    const res = await fetch(`/api/whatsapp/conversations/${activeChatPhone}/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, asHuman: true })
    });
    const data = await res.json();
    if (!data.success) {
      alert('Failed to send message: ' + (data.error || 'Unknown error'));
    }
    // Update local takeover button
    updateAutoPilotBtn(true);
    // Refresh conversation
    loadActiveChatMessages(activeChatPhone, true);
    loadWhatsAppConversations();
  } catch (err) {
    alert('Error sending WhatsApp message: ' + err.message);
  }
}

function applyMacro(type) {
  const input = document.getElementById('wa-message-input');
  if (!input) return;

  if (type === 'quote') {
    quickSendQuoteToActiveChat();
    return;
  }

  let text = '';
  if (type === 'visit') {
    text = 'Namaste! We can schedule our senior technician with our installation van to visit your site for 100% free measurement and sample demonstration today. Could you please share your exact location or Google Maps pin?';
  } else if (type === 'bank') {
    text = `Official GCM Enterprises Direct Settlement Details (0% Gateway Commission):\n\n` +
           `1. ICICI Bank Current Account:\n` +
           `   A/C No: 004805018635\n` +
           `   IFSC: ICIC0000048\n` +
           `   Name: GCM ENTERPRISES\n\n` +
           `2. State Bank of India (SBI):\n` +
           `   A/C No: 44979437825\n` +
           `   IFSC: SBIN0021462\n` +
           `   Name: GCM ENTERPRISES\n\n` +
           `3. Instant UPI (Scan & Pay with GPay / PhonePe / Paytm):\n` +
           `   UPI VPA: gcmenterprises@ybl / gcmenterprises@ybl\n` +
           `   QR Link: https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=upi://pay?pa=gcmenterprises@ybl%26pn=GCM%20ENTERPRISES%26cu=INR\n\n` +
           `Please share payment screenshot / UTR number for instant dispatch and official GST bill.`;
  } else if (type === 'specs') {
    text = `Technical Material Specifications from GCM Enterprises:\n` +
           `• Balcony Safety: 100% Virgin Nylon 6 High Tenacity (1.2mm / 15-ply, 30mm mesh, 150+ kg dynamic impact, UV stabilized).\n` +
           `• Bird & Pigeon: UV Stabilized 0.8mm Monofilament (25mm mesh, near invisible from 10ft, humane).\n` +
           `• Fasteners: Heavy-Duty Marine Grade AISI 316 Stainless Steel anchor fasteners.\n` +
           `• Sports & Turf: 2.5mm Braided HDPE (40mm / 45mm mesh) with 5-year UV outdoor warranty.`;
  } else if (type === 'owner') {
    text = 'I am Founder & Managing Director Gopichand Mailapally. I am available to personally assist you at +91 99123 99224. Please feel free to call me directly anytime.';
  } else if (type === 'dimensions') {
    text = 'Namaste! Could you please share your balcony or window dimensions (Length x Height in feet)? Our engineering team will immediately prepare an exact estimation for you.';
  } else if (type === 'photo') {
    text = 'Could you please take a quick photo or short video of your balcony / installation area and send it here? Our senior technician will inspect it and advise the best setup.';
  }

  input.value = text;
  input.focus();
}

async function changeThreadPriority(priority) {
  if (!activeChatPhone) return;
  try {
    const res = await fetch(`/api/whatsapp/conversations/${activeChatPhone}/update-meta`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ priority })
    });
    const data = await res.json();
    if (data.success) {
      const priorityEl = document.getElementById('active-priority-badge');
      if (priorityEl) {
        priorityEl.className = `thread-priority-tag ${priority.toLowerCase()}`;
        priorityEl.textContent = priority;
      }
      const t = allConversations.find(c => (c.phone || '').replace(/\D/g, '') === activeChatPhone);
      if (t) t.priority = priority;
      renderWhatsAppThreadsList();
    }
  } catch (err) {
    console.error('Error changing priority:', err);
  }
}

async function changeThreadStage(pipelineStage) {
  if (!activeChatPhone) return;
  try {
    const res = await fetch(`/api/whatsapp/conversations/${activeChatPhone}/update-meta`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pipelineStage })
    });
    const data = await res.json();
    if (data.success) {
      const t = allConversations.find(c => (c.phone || '').replace(/\D/g, '') === activeChatPhone);
      if (t) t.leadStatus = pipelineStage;
      if (activeChatLead) activeChatLead.pipeline_stage = pipelineStage;
      renderWhatsAppThreadsList();
    }
  } catch (err) {
    console.error('Error changing stage:', err);
  }
}

function callActiveCustomer() {
  if (activeChatPhone) {
    window.open(`tel:+${activeChatPhone}`, '_self');
  }
}

function quickSendQuoteToActiveChat() {
  if (!activeChatPhone) return;
  const lead = activeChatLead || allLeads.find(l => l.phone && l.phone.replace(/\D/g, '') === activeChatPhone);
  if (lead) {
    openQuotationModal(lead.id);
  } else {
    document.getElementById('dq-lead-id').value = '';
    document.getElementById('dq-customer-info').value = `Customer (+${activeChatPhone})`;
    calculateQuoteTotal();
    openModal('modal-dispatch-quotation');
  }
}

function updateAutoPilotBtn(humanTakeover) {
  const btn = document.getElementById('btn-toggle-autopilot');
  if (!btn) return;
  if (humanTakeover) {
    btn.className = 'chat-autopilot-btn human-mode';
    btn.innerHTML = '<span class="autopilot-dot"></span><span id="autopilot-text">Human Takeover</span>';
    btn.title = 'Human operator speaking. Click to resume autonomous AI bot.';
  } else {
    btn.className = 'chat-autopilot-btn';
    btn.innerHTML = '<span class="autopilot-dot"></span><span id="autopilot-text">AI Auto-Pilot: ON</span>';
    btn.title = 'AI is autonomously conversing using RAG knowledge. Click to take over.';
  }
}

async function toggleAutoPilot() {
  if (!activeChatPhone) return;
  try {
    const res = await fetch(`/api/whatsapp/conversations/${activeChatPhone}/toggle-takeover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    const data = await res.json();
    if (data.success) {
      updateAutoPilotBtn(data.humanTakeover);
      const t = allConversations.find(c => (c.phone || '').replace(/\D/g, '') === activeChatPhone);
      if (t) t.humanTakeover = data.humanTakeover;
      renderWhatsAppThreadsList();
    }
  } catch (err) {
    alert('Failed to toggle autopilot: ' + err.message);
  }
}

// ── Web Audio Synthesizer Notification Chime ────────────────────────────────
function playMessageChime(isAlert = false) {
  try {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    
    if (isAlert) {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5
      osc.frequency.setValueAtTime(880, audioCtx.currentTime + 0.1); // A5
      gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.35);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.35);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, audioCtx.currentTime); // C5
      osc.frequency.setValueAtTime(659.25, audioCtx.currentTime + 0.08); // E5
      gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.25);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.25);
    }
  } catch {}
}

// ── Server-Sent Events (SSE) Live Stream Listener ────────────────────────────
function initSSEStream() {
  if (!window.EventSource) return;
  if (sseSource) {
    try { sseSource.close(); } catch {}
  }

  const streamToken = localStorage.getItem('chatgcm_token') || localStorage.getItem('adminKey') || '';
  sseSource = new EventSource('/api/whatsapp/stream?token=' + encodeURIComponent(streamToken));

  sseSource.onopen = () => {
    const statusEl = document.getElementById('live-sse-status');
    const textEl = document.getElementById('sse-status-text');
    if (statusEl) statusEl.className = 'live-sse-badge';
    if (textEl) textEl.textContent = '🟢 Live Stream Connected';
  };

  sseSource.addEventListener('new_message', (e) => {
    try {
      const data = JSON.parse(e.data);
      handleIncomingLiveMessage(data);
    } catch (err) {
      console.error('Error handling SSE new_message:', err);
    }
  });

  sseSource.addEventListener('receipt_update', (e) => {
    try {
      const data = JSON.parse(e.data);
      handleLiveReceiptUpdate(data);
    } catch (err) {
      console.error('Error handling SSE receipt_update:', err);
    }
  });

  sseSource.addEventListener('takeover_update', (e) => {
    try {
      const data = JSON.parse(e.data);
      handleLiveTakeoverUpdate(data);
    } catch (err) {
      console.error('Error handling SSE takeover_update:', err);
    }
  });

    sseSource.addEventListener('kanban_update', (e) => {
    try {
      const data = JSON.parse(e.data);
      if (currentTab === 'kanban') loadKanbanBoard();
      showToastNotification(`Pipeline auto-synced: Lead shifted to ${data.newStage}`);
    } catch (err) {
      console.error('Error handling SSE kanban_update:', err);
    }
  });

  sseSource.addEventListener('agent_assigned', (e) => {
    try {
      loadWhatsAppConversations();
    } catch (err) {}
  });

  sseSource.addEventListener('new_internal_note', (e) => {
    try {
      const data = JSON.parse(e.data);
      const clean = (data.phone || '').replace(/\D/g, '');
      if (activeChatPhone === clean) {
        loadInternalNotes(clean);
      }
    } catch (err) {}
  });
  sseSource.addEventListener('lead_update', (e) => {
    try {
      const data = JSON.parse(e.data);
      handleLiveLeadUpdate(data);
    } catch (err) {
      console.error('Error handling SSE lead_update:', err);
    }
  });

  sseSource.onerror = () => {
    const statusEl = document.getElementById('live-sse-status');
    const textEl = document.getElementById('sse-status-text');
    if (statusEl) statusEl.className = 'live-sse-badge reconnecting';
    if (textEl) textEl.textContent = '🟡 Reconnecting Stream...';
  };
}

function handleIncomingLiveMessage(data) {
  const cleanPhone = (data.phone || '').replace(/\D/g, '');
  const isCurrentChat = activeChatPhone === cleanPhone;

  // Play audio chime
  playMessageChime(Boolean(data.humanTakeover));

  if (isCurrentChat) {
    // If full history is provided, render it; otherwise append single message
    if (data.allMessages && Array.isArray(data.allMessages)) {
      renderMessages(data.allMessages);
    } else if (data.message) {
      const container = document.getElementById('wa-messages-stream');
      const isCustomer = data.message.role === 'user' || data.message.role === 'customer';
      const isHuman = data.message.role === 'human_agent';
      let bubbleClass = isCustomer ? 'incoming' : 'outgoing';
      if (isHuman) bubbleClass += ' human-agent';

      const div = document.createElement('div');
      div.className = `wa-message-bubble ${bubbleClass}`;
      if (data.message.wamid) div.setAttribute('data-wamid', data.message.wamid);
      div.innerHTML = `
        <span class="wa-msg-sender">${isCustomer ? (activeChatLead?.customer_name || 'Customer') : (isHuman ? '👤 Gopichand | Direct' : '💼 GCM Enterprises Sales Team (+91 99123 99334)')}</span>
        <div class="wa-msg-text">${escapeHtml(data.message.content || '').replace(/\n/g, '<br>')}</div>
        <span class="wa-msg-meta">${new Date(data.message.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ${isCustomer ? '' : '✓'}</span>
      `;
      container.appendChild(div);
    }
    setTimeout(scrollToBottom, 50);
  }

  // Update in-memory threads list and UI
  let thread = allConversations.find(c => (c.phone || '').replace(/\D/g, '') === cleanPhone);
  if (thread) {
    thread.lastMessage = data.message || { content: data.message?.content || 'New Message' };
    thread.updatedAt = new Date().toISOString();
    if (data.humanTakeover !== undefined) thread.humanTakeover = data.humanTakeover;
  } else {
    // Reload full list if new thread
    loadWhatsAppConversations();
  }
  renderWhatsAppThreadsList();
}

function handleLiveReceiptUpdate(data) {
  const wamid = data.wamid;
  const status = (data.status || '').toLowerCase();

  // Find message in active chat window if displayed
  if (wamid) {
    const bubble = document.querySelector(`.wa-message-bubble[data-wamid="${wamid}"]`);
    if (bubble) {
      const meta = bubble.querySelector('.wa-msg-meta');
      if (meta) {
        const timePart = meta.textContent.split(' ')[0] || '';
        let tick = '✓';
        if (status === 'read') tick = '<span class="tick-blue">✓✓</span>';
        else if (status === 'delivered') tick = '✓✓';
        else if (status === 'failed') tick = '<span class="tick-failed">⚠ Failed</span>';
        meta.innerHTML = `${timePart} ${tick}`;
      }
    }
  }

  // Update in thread card snippet
  const cleanPhone = (data.recipientPhone || '').replace(/\D/g, '');
  const thread = allConversations.find(c => (c.phone || '').replace(/\D/g, '') === cleanPhone);
  if (thread) {
    thread.lastReceiptStatus = status;
    renderWhatsAppThreadsList();
  }
}

function handleLiveTakeoverUpdate(data) {
  const cleanPhone = (data.phone || '').replace(/\D/g, '');
  if (activeChatPhone === cleanPhone) {
    updateAutoPilotBtn(data.humanTakeover);
  }
  const thread = allConversations.find(c => (c.phone || '').replace(/\D/g, '') === cleanPhone);
  if (thread) {
    thread.humanTakeover = data.humanTakeover;
    renderWhatsAppThreadsList();
  }
}

function handleLiveLeadUpdate(data) {
  const cleanPhone = (data.phone || '').replace(/\D/g, '');
  const thread = allConversations.find(c => (c.phone || '').replace(/\D/g, '') === cleanPhone);
  if (thread) {
    if (data.priority) thread.priority = data.priority;
    if (data.pipelineStage) thread.leadStatus = data.pipelineStage;
    renderWhatsAppThreadsList();
  }
  if (activeChatPhone === cleanPhone) {
    if (data.priority) {
      const priorityEl = document.getElementById('active-priority-badge');
      const prioritySelect = document.getElementById('active-thread-priority');
      if (priorityEl) {
        priorityEl.className = `thread-priority-tag ${data.priority.toLowerCase()}`;
        priorityEl.textContent = data.priority;
      }
      if (prioritySelect) prioritySelect.value = data.priority;
    }
    if (data.pipelineStage) {
      const stageSelect = document.getElementById('active-thread-stage');
      if (stageSelect) stageSelect.value = data.pipelineStage;
    }
  }
}

// ── 2. Visual 5-Stage Kanban Board ─────────────────────────────────────────────
function renderKanbanBoard() {
  loadKanbanBoard();
  return;
  // Legacy implementation bypassed for 5-stage B2B Kanban

  const cols = {
    new: document.getElementById('cards-kanban-new'),
    engaging: document.getElementById('cards-kanban-engaging'),
    quoted: document.getElementById('cards-kanban-quoted'),
    paid: document.getElementById('cards-kanban-paid'),
    dispatched: document.getElementById('cards-kanban-dispatched')
  };

  const counts = {
    new: 0,
    engaging: 0,
    quoted: 0,
    paid: 0,
    dispatched: 0
  };

  // Clear columns
  Object.values(cols).forEach(c => { if (c) c.innerHTML = ''; });

  const filtered = allLeads.filter(lead => {
    if (selectedWebsite === 'all') return true;
    return (lead.website_id || '').toLowerCase().includes(selectedWebsite.toLowerCase()) ||
           (lead.brand_name || '').toLowerCase().includes(selectedWebsite.toLowerCase());
  });

  filtered.forEach(lead => {
    const stage = (lead.pipeline_stage || lead.stage || 'NEW').toUpperCase();
    let colKey = 'new';

    if (stage === 'NEW' || stage === 'INBOUND') {
      colKey = 'new';
    } else if (stage === 'FOLLOW_UP' || stage === 'ENGAGING' || stage === 'AI_FOLLOWUP' || stage === 'QUALIFIED' || stage === 'INSPECTION_SCHEDULED') {
      colKey = 'engaging';
    } else if (stage === 'QUOTATION_SENT' || stage === 'NEGOTIATION') {
      colKey = 'quoted';
    } else if (stage === 'APPROVED' || stage === 'ORDER_CONFIRMED' || stage === 'PAYMENT_DONE' || stage === 'ADVANCE_RECEIVED') {
      colKey = 'paid';
    } else if (stage === 'DISPATCHED_BILTY' || stage === 'IN_TRANSIT' || stage === 'DELIVERED') {
      colKey = 'dispatched';
    }

    counts[colKey]++;
    if (cols[colKey]) {
      cols[colKey].innerHTML += createKanbanCardHtml(lead);
    }
  });

  // Update counts
  document.getElementById('count-kanban-new').textContent = counts.new;
  document.getElementById('count-kanban-engaging').textContent = counts.engaging;
  document.getElementById('count-kanban-quoted').textContent = counts.quoted;
  document.getElementById('count-kanban-paid').textContent = counts.paid;
  document.getElementById('count-kanban-dispatched').textContent = counts.dispatched;

  // Empty states for empty columns
  Object.keys(cols).forEach(key => {
    if (counts[key] === 0 && cols[key]) {
      cols[key].innerHTML = `
        <div style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 12px;">
          No leads in this stage
        </div>
      `;
    }
  });
}

function createKanbanCardHtml(lead) {
  const site = GCM_WEBSITES[lead.website_id] || { name: lead.brand_name || lead.website_id || 'GCM Netting', badgeClass: 'badge-blue' };
  const val = lead.estimated_value > 0 ? `₹${Number(lead.estimated_value).toLocaleString('en-IN')}` : '₹--';
  const cleanPhone = (lead.whatsapp_number || lead.phone || '').replace(/\D/g, '');

  const callbackBadge = lead.scheduled_callback_at ? `
    <div style="font-size:11px; color:var(--accent-cyan); background:rgba(6, 182, 212, 0.1); border:1px solid rgba(6, 182, 212, 0.3); border-radius:6px; padding:3px 6px; margin-bottom:6px;">
      <i class="fas fa-clock"></i> Callback: ${escapeHtml(lead.preferred_contact_time || formatTimestamp(lead.scheduled_callback_at))}
    </div>` : '';

  const optOutBadge = lead.opt_out ? `
    <div style="font-size:11px; color:var(--accent-rose); background:rgba(244, 63, 94, 0.1); border:1px solid rgba(244, 63, 94, 0.3); border-radius:6px; padding:3px 6px; margin-bottom:6px;">
      <i class="fas fa-ban"></i> Opted Out (Follow-ups stopped)
    </div>` : '';

  return `
    <div class="kanban-card">
      <div class="kanban-card-top">
        <span class="badge ${site.badgeClass}">${escapeHtml(site.name)}</span>
        <span style="font-weight:700; color:var(--accent-green); font-size:13px;">${val}</span>
      </div>
      <div class="kanban-card-title">${escapeHtml(lead.customer_name || 'Client +' + cleanPhone.slice(-4))}</div>
      <div class="kanban-card-sub">
        <i class="fas fa-map-marker-alt" style="color:var(--text-muted);"></i> ${escapeHtml(lead.city || 'Hyderabad')} • 
        <a href="tel:${cleanPhone}" style="color:var(--text-secondary); text-decoration:none;">${lead.phone}</a>
      </div>
      ${callbackBadge}
      ${optOutBadge}
      <p style="font-size:11.5px; color:var(--text-muted); margin: 6px 0 10px 0; line-height:1.4;">
        ${escapeHtml(lead.requirement_summary || 'Balcony & Safety Netting Inquiry')}
      </p>
      <div class="kanban-card-footer">
        <div style="display:flex; gap:6px;">
          <button class="btn-action-icon" onclick="openWhatsAppChatFor('${cleanPhone}')" title="Open WhatsApp Chat">
            <i class="fab fa-whatsapp" style="color:var(--accent-green);"></i>
          </button>
          <button class="btn-action-icon" onclick="openQuotationModal('${lead.id}')" title="Dispatch Quotation">
            <i class="fas fa-file-invoice" style="color:var(--accent-amber);"></i>
          </button>
          <button class="btn-action-icon" onclick="openRecordDispatchModal('${lead.id}')" title="Record Bilty / Dispatch">
            <i class="fas fa-truck" style="color:#ec4899;"></i>
          </button>
        </div>
        <select class="form-control" style="width: auto; padding: 4px 6px; font-size: 11px;" onchange="updateLeadPipelineStage('${lead.id}', this.value)">
          <option value="NEW" ${lead.pipeline_stage === 'NEW' ? 'selected' : ''}>New</option>
          <option value="AI_FOLLOWUP" ${lead.pipeline_stage === 'AI_FOLLOWUP' ? 'selected' : ''}>Engaging</option>
          <option value="QUOTATION_SENT" ${lead.pipeline_stage === 'QUOTATION_SENT' ? 'selected' : ''}>Quoted</option>
          <option value="PAYMENT_DONE" ${lead.pipeline_stage === 'PAYMENT_DONE' ? 'selected' : ''}>Paid</option>
          <option value="DISPATCHED_BILTY" ${lead.pipeline_stage === 'DISPATCHED_BILTY' ? 'selected' : ''}>Dispatched</option>
          <option value="DELIVERED" ${lead.pipeline_stage === 'DELIVERED' ? 'selected' : ''}>Delivered</option>
        </select>
      </div>
    </div>
  `;
}

async function syncAllWebsitesKnowledge() {
  try {
    const res = await fetch('/api/admin/ai/sync-knowledge', { method: 'POST' });
    const data = await res.json();
    if (data.success) {
      alert(`🧠 AI Brain successfully learned from ${data.syncedWebsitesCount} server websites!\nAll rates, products, ground setups & localities are synced.`);
      if (currentTab === 'websites') renderWebsitesGrid();
    } else {
      alert('Knowledge sync notice: ' + (data.error || 'Check server logs'));
    }
  } catch (err) {
    alert('Failed to sync knowledge: ' + err.message);
  }
}

function openWhatsAppChatFor(phone) {
  switchTab('gcm-ai-studio');
  selectConversation(phone);
}

async function updateLeadPipelineStage(leadId, stage) {
  try {
    const res = await fetch(`/api/crm/leads/${leadId}/pipeline-stage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage })
    });
    const data = await res.json();
    if (data.success) {
      await fetchLeads();
      renderKanbanBoard();
      renderLeadsTable();
    }
  } catch (err) {
    alert('Failed to update stage: ' + err.message);
  }
}

// ── 3. Dense Hot Leads CRM Table ──────────────────────────────────────────────
function renderLeadsTable() {
  const tbody = document.getElementById('leads-table-body');
  const query = (document.getElementById('leads-filter-input')?.value || '').toLowerCase().trim();

  const filtered = allLeads.filter(l => {
    // Website filter
    if (selectedWebsite !== 'all') {
      const matchSite = (l.website_id || '').toLowerCase().includes(selectedWebsite.toLowerCase()) ||
                        (l.brand_name || '').toLowerCase().includes(selectedWebsite.toLowerCase());
      if (!matchSite) return false;
    }
    // Search query
    if (!query) return true;
    return (l.customer_name && l.customer_name.toLowerCase().includes(query)) ||
           (l.phone && l.phone.includes(query)) ||
           (l.city && l.city.toLowerCase().includes(query)) ||
           (l.requirement_summary && l.requirement_summary.toLowerCase().includes(query));
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:30px; color:var(--text-muted);">No leads found matching criteria.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(l => {
    const site = GCM_WEBSITES[l.website_id] || { name: l.brand_name || l.website_id || 'GCM Netting', badgeClass: 'badge-blue' };
    const cleanPhone = (l.whatsapp_number || l.phone || '').replace(/\D/g, '');
    const isNoWa = l.whatsapp_status === 'NO_WHATSAPP';
    const stage = l.pipeline_stage || l.stage || 'NEW';

    return `
      <tr>
        <td>
          <span class="badge ${site.badgeClass}">${escapeHtml(site.name)}</span>
          <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">${formatTimestamp(l.created_at)}</div>
        </td>
        <td>
          <strong style="color:#fff; font-size:13.5px;">${escapeHtml(l.customer_name || 'Direct Inbound')}</strong>
          <div style="font-size:11.5px; color:var(--text-secondary);"><i class="fas fa-map-marker-alt"></i> ${escapeHtml(l.city || 'Hyderabad')}</div>
        </td>
        <td>
          <a href="tel:${cleanPhone}" style="color:#60a5fa; text-decoration:none; font-weight:600;">+91 ${cleanPhone.slice(-10)}</a>
          ${isNoWa ? 
            `<button class="badge badge-danger" onclick="openUpdateWhatsAppModal('${l.id}', '${escapeHtml(l.customer_name)}', '${cleanPhone}')" style="cursor:pointer; margin-left:6px;" title="Click to fix bounced WhatsApp">🚨 Missing WA</button>` : 
            `<span class="badge badge-green" style="margin-left:6px;"><i class="fab fa-whatsapp"></i> Live</span>`
          }
        </td>
        <td style="max-width:240px; font-size:12px; color:var(--text-secondary);">
          ${escapeHtml(l.requirement_summary || 'General Netting Inquiry')}
        </td>
        <td>
          <strong style="color:var(--accent-green); font-size:13px;">₹${(l.estimated_value || 0).toLocaleString('en-IN')}</strong>
        </td>
        <td>
          <span class="badge ${getStageClass(stage)}">${stage}</span>
        </td>
        <td>
          <div style="display:flex; gap:6px;">
            <button class="btn btn-outline btn-sm" onclick="openWhatsAppChatFor('${cleanPhone}')" title="Chat on WhatsApp">
              <i class="fab fa-whatsapp" style="color:var(--accent-green);"></i>
            </button>
            <button class="btn btn-primary btn-sm" onclick="openQuotationModal('${l.id}')" title="Send Quote">
              <i class="fas fa-file-invoice"></i>
            </button>
            <button class="btn btn-outline btn-sm" onclick="openRecordDispatchModal('${l.id}')" title="Bilty">
              <i class="fas fa-truck" style="color:#ec4899;"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function filterLeadsTable() {
  renderLeadsTable();
}

// ── 4. Turnkey Quotations Table ────────────────────────────────────────────────
async function loadQuotations() {
  const tbody = document.getElementById('quotations-table-body');
  try {
    const res = await fetch('/api/crm/quotations');
    const data = await res.json();
    if (data.success && Array.isArray(data.quotations)) {
      document.getElementById('stat-active-quotes').textContent = data.quotations.length;
      if (data.quotations.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:30px; color:var(--text-muted);">No official quotations generated yet.</td></tr>`;
        return;
      }
      tbody.innerHTML = data.quotations.map(q => {
        const viewUrl = q.view_url || (q.doc_id ? `https://gcm.enterprises/admin/view.php?id=${encodeURIComponent(q.doc_id)}` : '#');
        return `
          <tr>
            <td><code>${q.quote_number || q.id}</code></td>
            <td><strong>${escapeHtml(q.customer_name || 'Client')}</strong></td>
            <td>${escapeHtml(q.project_name || 'Netting Installation')}</td>
            <td><strong style="color:var(--accent-green);">₹${Number(q.grand_total || 0).toLocaleString('en-IN')}</strong></td>
            <td>₹${Number(q.advance_amount || 0).toLocaleString('en-IN')}</td>
            <td><span class="badge badge-green">${q.status || 'SENT'}</span></td>
            <td>
              <a href="${viewUrl}" target="_blank" class="btn btn-outline btn-sm" style="text-decoration:none;">
                <i class="fas fa-file-pdf"></i> View PDF
              </a>
            </td>
          </tr>
        `;
      }).join('');
    }
  } catch (err) {
    console.error('Failed to load quotations:', err);
  }
}

// ── 5. Logistics & Bilty Tracker Table ─────────────────────────────────────────
function renderLogisticsTable() {
  const tbody = document.getElementById('logistics-table-body');
  const dispatchedLeads = allLeads.filter(l => l.dispatch_transporter || l.pipeline_stage === 'DISPATCHED_BILTY' || l.stage === 'DISPATCHED_BILTY');

  document.getElementById('stat-dispatched-count').textContent = dispatchedLeads.length;

  if (dispatchedLeads.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:30px; color:var(--text-muted);">No consignments currently logged in logistics transit.</td></tr>`;
    return;
  }

  tbody.innerHTML = dispatchedLeads.map(l => {
    const cleanPhone = (l.whatsapp_number || l.phone || '').replace(/\D/g, '');
    return `
      <tr>
        <td>
          <strong>${escapeHtml(l.customer_name || 'Client')}</strong>
          <div style="font-size:11.5px; color:var(--text-secondary);"><a href="tel:${cleanPhone}" style="color:#60a5fa;">${l.phone}</a></div>
        </td>
        <td><strong style="color:#fbcfe8;">${escapeHtml(l.dispatch_transporter || 'Navata Transport')}</strong></td>
        <td><code>${escapeHtml(l.lr_number || 'LR-PENDING')}</code></td>
        <td>${escapeHtml(l.parcels_count || '1 Parcel')}</td>
        <td>${l.dispatch_date || new Date().toISOString().slice(0, 10)}</td>
        <td>
          <span class="badge badge-cyan"><i class="fas fa-clock"></i> 48-Hr Auto Pilot Active</span>
        </td>
        <td>
          <button class="btn btn-green btn-sm" onclick="sendDeliveryCheckInWhatsApp('${l.id}')">
            <i class="fab fa-whatsapp"></i> Check-in Now
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

async function sendDeliveryCheckInWhatsApp(leadId) {
  const lead = allLeads.find(l => l.id === leadId);
  if (!lead) return;
  const phone = (lead.whatsapp_number || lead.phone || '').replace(/\D/g, '');
  const msg = `Namaste ${lead.customer_name || 'Client'}! 🙏\nChecking in from GCM Enterprises regarding your shipment via ${lead.dispatch_transporter || 'logistics'} (LR: ${lead.lr_number || ''}). Has the material reached you safely?`;
  
  try {
    const res = await fetch(`/api/whatsapp/conversations/${phone}/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: msg })
    });
    const data = await res.json();
    if (data.success) {
      alert(`✅ Follow-up check-in sent to ${lead.customer_name} on WhatsApp!`);
    } else {
      alert('Failed: ' + (data.error || 'Check WhatsApp service'));
    }
  } catch (err) {
    alert('Error: ' + err.message);
  }
}

// ── 6. 9 Websites Sync Grid ───────────────────────────────────────────────────
function renderWebsitesGrid() {
  const grid = document.getElementById('websites-grid');
  if (!grid) return;

  grid.innerHTML = Object.entries(GCM_WEBSITES).map(([key, site]) => {
    const leadCount = allLeads.filter(l => (l.website_id || '').toLowerCase().includes(key.toLowerCase())).length;

    return `
      <div class="stat-card" style="--stat-color:${site.color}; display:flex; flex-direction:column; justify-content:space-between;">
        <div>
          <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:12px;">
            <div>
              <h4 style="font-size:16px; font-weight:800; color:#fff; margin-bottom:2px;">${escapeHtml(site.name)}</h4>
              <a href="https://${site.domain}" target="_blank" style="color:${site.color}; font-size:12px; text-decoration:none;">
                https://${site.domain} <i class="fas fa-external-link-alt" style="font-size:10px;"></i>
              </a>
            </div>
            <span class="badge ${site.badgeClass}">Active Sync</span>
          </div>
          <p style="font-size:12px; color:var(--text-secondary); margin-bottom:6px;">
            <strong>Primary Focus:</strong> ${site.primaryProduct}
          </p>
          <p style="font-size:11.5px; color:var(--text-muted); margin-bottom:16px;">
            <strong>Territory:</strong> ${site.city}
          </p>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid var(--glass-border); padding-top:12px;">
          <span style="font-size:12px; color:var(--text-secondary);">Leads Ingested: <strong style="color:#fff;">${leadCount}</strong></span>
          <button class="btn btn-outline btn-sm" onclick="filterByWebsite('${key}')">View Leads</button>
        </div>
      </div>
    `;
  }).join('');
}

// ── 7. Owner Approvals ─────────────────────────────────────────────────────────
async function loadApprovals() {
  try {
    const res = await fetch('/api/crm/approvals');
    const data = await res.json();
    const container = document.getElementById('approvals-container');
    const badge = document.getElementById('approval-badge');

    if (data.success && Array.isArray(data.approvals) && data.approvals.length > 0) {
      badge.style.display = 'inline-block';
      badge.textContent = data.approvals.length;
      container.innerHTML = data.approvals.map(app => `
        <div class="stat-card" style="margin-bottom:12px; text-align:left; border-left: 4px solid var(--accent-amber);">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div>
              <h4 style="color:#fff; font-size:14px;">${escapeHtml(app.customer_name || 'Client')}</h4>
              <p style="font-size:12px; color:var(--text-secondary);">${escapeHtml(app.requested_reason || 'Special Discount Request')}</p>
              <strong style="color:var(--accent-green); font-size:13px;">Proposed: ₹${(app.proposed_amount || 0).toLocaleString('en-IN')}</strong>
            </div>
            <div style="display:flex; gap:8px;">
              <button class="btn btn-green btn-sm" onclick="decideApproval('${app.id}', 'APPROVE')">Approve</button>
              <button class="btn btn-danger btn-sm" onclick="decideApproval('${app.id}', 'REJECT')">Reject</button>
            </div>
          </div>
        </div>
      `).join('');
    } else {
      badge.style.display = 'none';
      container.innerHTML = `
        <i class="fas fa-check-circle" style="font-size:36px; color:var(--accent-green); margin-bottom:10px; display:block;"></i>
        Zero pending approvals. AI is operating within autonomous parameters (maximum 4% discount).
      `;
    }
  } catch (err) {
    console.error('Failed to load approvals:', err);
  }
}

async function decideApproval(id, decision) {
  try {
    const res = await fetch(`/api/crm/approvals/${id}/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision })
    });
    const data = await res.json();
    if (data.success) {
      loadApprovals();
    }
  } catch (err) {
    alert('Failed to process approval: ' + err.message);
  }
}

// ── 8. Red Alert: Missing WhatsApp Numbers ────────────────────────────────────
async function checkNoWhatsAppAlerts() {
  try {
    const res = await fetch('/api/crm/alerts/no-whatsapp');
    const data = await res.json();
    const banner = document.getElementById('no-whatsapp-alert-banner');
    const countSpan = document.getElementById('no-wa-count');

    if (data.success && data.count > 0) {
      noWaLeads = data.leads || [];
      countSpan.textContent = data.count;
      banner.style.display = 'flex';
    } else {
      banner.style.display = 'none';
    }
  } catch (err) {
    console.error('Failed to check no-whatsapp alerts:', err);
  }
}

function filterNoWhatsAppLeads() {
  switchTab('leads');
  const input = document.getElementById('leads-filter-input');
  if (input) {
    input.value = '';
    renderLeadsTable();
  }
}

// ── 9. Fetch Master Stats & Leads ─────────────────────────────────────────────
async function fetchStats(isSilent = false) {
  try {
    const res = await fetch('/api/admin/stats');
    const data = await res.json();
    if (data.success && data.stats) {
      document.getElementById('stat-total-leads').textContent = data.stats.totalLeads || 0;
      document.getElementById('count-all').textContent = data.stats.totalLeads || 0;
    }
  } catch (err) {
    if (!isSilent) console.error('Failed to fetch stats:', err);
  }
}

async function fetchLeads() {
  try {
    const res = await fetch('/api/crm/leads');
    const data = await res.json();
    if (data.success && Array.isArray(data.leads)) {
      allLeads = data.leads;
      document.getElementById('stat-total-leads').textContent = allLeads.length;
      document.getElementById('count-all').textContent = allLeads.length;

      // Also render active views
      if (currentTab === 'kanban') renderKanbanBoard();
      if (currentTab === 'leads') renderLeadsTable();
      if (currentTab === 'logistics') renderLogisticsTable();
    }
  } catch (err) {
    console.error('Failed to fetch leads:', err);
  }
}

// ── 10. Modals Management ─────────────────────────────────────────────────────
function openModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.remove('hidden');
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.add('hidden');
}

// Quick Call Modal
function openQuickCallModal() {
  document.getElementById('qc-phone').value = '';
  document.getElementById('qc-name').value = '';
  document.getElementById('qc-req').value = '';
  openModal('modal-quick-call');
  setTimeout(() => document.getElementById('qc-phone')?.focus(), 100);
}

function fillQuickCallReq(text) {
  document.getElementById('qc-req').value = text;
}

async function submitQuickCallLead() {
  const phone = document.getElementById('qc-phone').value.trim();
  const customerName = document.getElementById('qc-name').value.trim() || 'Direct Caller';
  const websiteId = document.getElementById('qc-website').value;
  const requirementSummary = document.getElementById('qc-req').value.trim() || 'Balcony Netting Inquiry';

  if (!phone || phone.replace(/\D/g, '').length < 10) {
    alert('Please enter a valid 10-digit customer phone number.');
    document.getElementById('qc-phone').focus();
    return;
  }

  try {
    const res = await fetch('/api/crm/quick-call-lead', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone,
        customerName,
        websiteId,
        requirementSummary,
        service: requirementSummary
      })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Failed to submit quick call lead');

    closeModal('modal-quick-call');
    await fetchLeads();
    await loadWhatsAppConversations();

    alert(`🚀 Success! AI Coordinator connected on WhatsApp with ${customerName} (+91 ${phone.replace(/\D/g, '').slice(-10)}).`);
    // Jump straight to conversation
    selectConversation(phone);
    switchTab('gcm-ai-studio');
  } catch (err) {
    alert('Error creating lead: ' + err.message);
  }
}

// Quotation Modal
function openQuotationModal(leadId) {
  let lead = null;
  if (leadId) {
    lead = allLeads.find(l => l.id === leadId);
  }

  if (lead) {
    document.getElementById('dq-lead-id').value = lead.id;
    document.getElementById('dq-customer-info').value = `${lead.customer_name || 'Client'} (+91 ${(lead.whatsapp_number || lead.phone || '').replace(/\D/g, '').slice(-10)}) — ${lead.city || 'Hyderabad'}`;
    document.getElementById('dq-item-desc').value = lead.requirement_summary || 'RUSSEA™ High-Tenacity Balcony Netting with SS Fasteners';
  } else {
    document.getElementById('dq-lead-id').value = '';
    document.getElementById('dq-customer-info').value = 'New Client Quotation';
    document.getElementById('dq-item-desc').value = 'RUSSEA™ High-Tenacity Balcony Netting with SS Fasteners';
  }

  document.getElementById('dq-qty').value = '300';
  document.getElementById('dq-rate').value = '22';
  document.getElementById('dq-discount').value = '0';
  calculateQuoteTotal();

  openModal('modal-dispatch-quotation');
}

function calculateQuoteTotal() {
  const qty = Number(document.getElementById('dq-qty').value || 0);
  const rate = Number(document.getElementById('dq-rate').value || 0);
  const discount = Math.min(4, Math.max(0, Number(document.getElementById('dq-discount').value || 0))); // 4% guardrail

  const subtotal = qty * rate;
  const discounted = subtotal * (1 - (discount / 100));
  const finalTotal = Math.round(discounted);

  document.getElementById('dq-total').value = `₹ ${finalTotal.toLocaleString('en-IN')}`;
  return finalTotal;
}

async function submitDispatchQuotation() {
  let leadId = document.getElementById('dq-lead-id').value;
  const itemDesc = document.getElementById('dq-item-desc').value.trim();
  const grandTotal = calculateQuoteTotal();

  if (!leadId) {
    if (activeChatLead && activeChatLead.id) {
      leadId = activeChatLead.id;
    } else if (activeChatPhone) {
      const chatL = allLeads.find(l => (l.phone || '').replace(/\D/g, '') === activeChatPhone);
      if (chatL) leadId = chatL.id;
    } else if (allLeads.length > 0) {
      leadId = allLeads[0].id;
    }
  }

  if (!leadId) {
    alert('Please select or create a lead before dispatching an official quotation.');
    return;
  }

  try {
    const rand = Math.floor(1000 + Math.random() * 9000);
    const quoteNumber = `GCM-EST-2026-${rand}`;
    const viewUrl = `https://gcm.enterprises/admin/view.php?id=${quoteNumber}`;

    const res = await fetch(`/api/crm/leads/${leadId}/dispatch-quotation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        quoteNumber,
        projectName: itemDesc,
        grandTotal,
        viewUrl,
        includeBankDetails: true,
        includeUpi: true
      })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Failed to dispatch quotation');

    closeModal('modal-dispatch-quotation');
    await fetchLeads();
    await loadQuotations();

    alert(`🚀 Quotation Dispatched! Sent estimation #${quoteNumber} for ₹${grandTotal.toLocaleString('en-IN')} with Bank & UPI details to customer on WhatsApp.`);
  } catch (err) {
    alert('Failed to dispatch quotation: ' + err.message);
  }
}

// Record Dispatch / Bilty Modal
function openRecordDispatchModal(leadId) {
  const lead = allLeads.find(l => l.id === leadId);
  if (!lead) return;

  document.getElementById('rd-lead-id').value = lead.id;
  document.getElementById('rd-customer-info').value = `${lead.customer_name || 'Client'} (${lead.phone}) — ${lead.city || 'Hyderabad'}`;
  document.getElementById('rd-lr-number').value = '';
  document.getElementById('rd-parcels').value = '1';
  document.getElementById('rd-delivery-date').value = '';

  openModal('modal-record-dispatch');
}

async function submitRecordDispatch() {
  const leadId = document.getElementById('rd-lead-id').value;
  const transporter = document.getElementById('rd-transporter').value;
  const lrNumber = document.getElementById('rd-lr-number').value.trim();
  const parcels = document.getElementById('rd-parcels').value;
  const expectedDate = document.getElementById('rd-delivery-date').value;

  if (!lrNumber) {
    alert('Please enter the LR / Bilty Docket Number.');
    document.getElementById('rd-lr-number').focus();
    return;
  }

  try {
    const res = await fetch(`/api/crm/leads/${leadId}/dispatch-shipment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transporter,
        lrNumber,
        parcelsCount: `${parcels} Parcel(s)`,
        expectedDeliveryDate: expectedDate
      })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Failed to record dispatch');

    closeModal('modal-record-dispatch');
    await fetchLeads();
    renderLogisticsTable();

    alert(`🚚 Shipment recorded! Official WhatsApp Bilty docket delivered to customer. 48-Hour delivery follow-up armed!`);
  } catch (err) {
    alert('Failed to record dispatch: ' + err.message);
  }
}

// Update WhatsApp Number Modal
function openUpdateWhatsAppModal(leadId, name, phone) {
  document.getElementById('uw-lead-id').value = leadId;
  document.getElementById('uw-customer-info').value = `${name} (Call: +91 ${phone.slice(-10)})`;
  document.getElementById('uw-phone').value = '';
  openModal('modal-update-whatsapp');
  setTimeout(() => document.getElementById('uw-phone')?.focus(), 100);
}

async function submitUpdateWhatsApp() {
  const leadId = document.getElementById('uw-lead-id').value;
  const newPhone = document.getElementById('uw-phone').value.trim();

  if (!newPhone || newPhone.replace(/\D/g, '').length < 10) {
    alert('Please enter a valid 10-digit WhatsApp phone number.');
    document.getElementById('uw-phone').focus();
    return;
  }

  try {
    const res = await fetch(`/api/crm/leads/${leadId}/update-whatsapp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ whatsappNumber: newPhone.replace(/\D/g, '').slice(-10) })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Failed to update WhatsApp number');

    closeModal('modal-update-whatsapp');
    await fetchLeads();
    await checkNoWhatsAppAlerts();
    await loadWhatsAppConversations();

    alert('✅ WhatsApp number connected! AI Auto-Pilot has engaged the customer.');
  } catch (err) {
    alert('Failed to update WhatsApp: ' + err.message);
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatTimestamp(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  if (isToday) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function getStageClass(stage) {
  const s = (stage || '').toUpperCase();
  if (s === 'NEW' || s === 'INBOUND') return 'badge-indigo';
  if (s.includes('ENGAGING') || s.includes('FOLLOWUP') || s.includes('QUALIFIED')) return 'badge-cyan';
  if (s.includes('QUOTATION') || s.includes('QUOTED')) return 'badge-amber';
  if (s.includes('PAID') || s.includes('APPROVED') || s.includes('ORDER')) return 'badge-green';
  if (s.includes('DISPATCH') || s.includes('TRANSIT')) return 'badge-pink';
  return 'badge-blue';
}

// ── 8. Agent Performance & Audit Trail ──────────────────────────────────────────
let cachedAgentLogs = [];

async function loadAgentPerformance(silent = false) {
  try {
    const res = await fetch('/api/admin/agents/performance');
    if (!res.ok) return;
    const data = await res.json();
    if (!data.success) return;

    // Update KPI metrics
    const summary = data.summary || {};
    if (document.getElementById('kpi-agent-actions')) {
      document.getElementById('kpi-agent-actions').textContent = summary.totalActionsCount || 0;
    }
    if (document.getElementById('kpi-russea-defenses')) {
      document.getElementById('kpi-russea-defenses').textContent = summary.totalRusseaDefenses || 0;
    }
    if (document.getElementById('kpi-quotes-issued')) {
      document.getElementById('kpi-quotes-issued').textContent = summary.totalQuotesSent || 0;
    }
    if (document.getElementById('kpi-callbacks-scheduled')) {
      document.getElementById('kpi-callbacks-scheduled').textContent = summary.totalCallbacksScheduled || 0;
    }
    if (document.getElementById('agent-actions-badge')) {
      document.getElementById('agent-actions-badge').textContent = summary.totalActionsCount || 0;
    }
    if (document.getElementById('agent-logs-count')) {
      document.getElementById('agent-logs-count').textContent = `${summary.totalActionsCount || 0} logged`;
    }

    // Render Persona Cards
    renderAgentPersonaCards(data.agents || []);

    // Cache logs and render table
    cachedAgentLogs = data.recentLogs || [];
    renderAgentLogsTable(cachedAgentLogs);
  } catch (err) {
    console.error('Failed to load agent performance:', err);
  }
}

function renderAgentPersonaCards(agents) {
  const container = document.getElementById('agent-personas-grid');
  if (!container) return;

  if (!agents || agents.length === 0) {
    container.innerHTML = '<div style="color:var(--text-muted); font-size:13px;">No agents active.</div>';
    return;
  }

  container.innerHTML = agents.map(agent => {
    const lastActiveText = agent.lastActive ? formatAgentTimestamp(agent.lastActive) : 'Standing by';
    return `
      <div class="stat-card" style="padding: 16px; border: 1px solid var(--glass-border); border-radius: var(--radius-md); background: var(--bg-card);">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:12px;">
          <div style="display:flex; align-items:center; gap:10px;">
            <div style="font-size:26px; width:42px; height:42px; display:flex; align-items:center; justify-content:center; background:rgba(16,185,129,0.15); border-radius:50%; border:1px solid rgba(16,185,129,0.3);">
              ${agent.avatar || '👨‍💼'}
            </div>
            <div>
              <div style="font-weight:700; font-size:14px; color:var(--text-primary); display:flex; align-items:center; gap:6px;">
                ${escapeHtml(agent.name)}
                <span class="status-indicator online" style="width:7px; height:7px;"></span>
              </div>
              <div style="font-size:11px; color:var(--text-secondary);">${escapeHtml(agent.city)} (${escapeHtml(agent.region)})</div>
            </div>
          </div>
          <span class="badge badge-green" style="font-size:10px;">Live Sales Brain</span>
        </div>

        <div style="font-size:11px; color:var(--text-muted); margin-bottom:12px; display:flex; align-items:center; gap:4px;">
          <i class="fas fa-language" style="color:var(--accent-cyan);"></i> ${escapeHtml(agent.language)}
        </div>

        <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:6px; background:rgba(0,0,0,0.25); padding:10px 8px; border-radius:6px; margin-bottom:10px; text-align:center;">
          <div>
            <div style="font-size:15px; font-weight:800; color:var(--text-primary);">${agent.totalInteractions || 0}</div>
            <div style="font-size:9px; text-transform:uppercase; color:var(--text-muted); letter-spacing:0.04em;">Actions</div>
          </div>
          <div>
            <div style="font-size:15px; font-weight:800; color:#10b981;">${agent.russeaDefenses || 0}</div>
            <div style="font-size:9px; text-transform:uppercase; color:#10b981; letter-spacing:0.04em;">Defenses</div>
          </div>
          <div>
            <div style="font-size:15px; font-weight:800; color:var(--accent-amber);">${agent.quotesSent || 0}</div>
            <div style="font-size:9px; text-transform:uppercase; color:var(--text-muted); letter-spacing:0.04em;">Quotes</div>
          </div>
          <div>
            <div style="font-size:15px; font-weight:800; color:var(--accent-cyan);">${agent.callbacksScheduled || 0}</div>
            <div style="font-size:9px; text-transform:uppercase; color:var(--text-muted); letter-spacing:0.04em;">Callbacks</div>
          </div>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; font-size:11px; color:var(--text-muted);">
          <span>Last Active: <strong style="color:var(--text-secondary);">${lastActiveText}</strong></span>
          <button class="btn btn-outline btn-sm" style="padding:2px 8px; font-size:10px;" onclick="filterLogsByAgent('${escapeHtml(agent.name)}')">
            <i class="fas fa-filter"></i> View Logs
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function renderAgentLogsTable(logs) {
  const tbody = document.getElementById('agent-logs-tbody');
  if (!tbody) return;

  if (!logs || logs.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" style="text-align:center; padding:35px; color:var(--text-muted);">
          <i class="fas fa-clipboard-check" style="font-size:28px; color:var(--accent-green); display:block; margin-bottom:8px;"></i>
          No actions logged matching current filters.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = logs.map(log => {
    const actionBadge = getActionBadge(log.action_type);
    const timeStr = formatAgentTimestamp(log.created_at);
    const phoneClean = (log.phone || '').replace(/\D/g, '').slice(-10);
    const phoneDisplay = phoneClean ? `+91 ${phoneClean}` : 'Web Lead';
    const city = log.city || 'Hyderabad';
    const channel = log.channel || 'web_chat';

    return `
      <tr>
        <td style="white-space:nowrap; font-size:11px; color:var(--text-secondary);">${timeStr}</td>
        <td>
          <div style="display:flex; align-items:center; gap:6px; font-weight:600; color:var(--text-primary);">
            <i class="fas fa-user-tie" style="color:#10b981; font-size:12px;"></i>
            ${escapeHtml(log.persona_name)}
          </div>
        </td>
        <td>${actionBadge}</td>
        <td>
          <div style="font-weight:600; color:var(--text-primary);">${phoneDisplay}</div>
          <div style="font-size:10px; color:var(--text-muted);">${escapeHtml(log.website_id || 'gcmsafetynets')}</div>
        </td>
        <td>
          <span class="badge badge-blue" style="font-size:10px;">${escapeHtml(city)}</span>
          <span style="font-size:10px; color:var(--text-muted); margin-left:4px;">${escapeHtml(channel)}</span>
        </td>
        <td style="max-width:320px;">
          <div style="font-weight:600; font-size:12px; color:var(--text-primary); margin-bottom:2px;">${escapeHtml(log.action_title || '')}</div>
          <div style="font-size:11px; color:var(--text-secondary); line-height:1.4;">${escapeHtml(log.work_summary || '')}</div>
        </td>
        <td>
          ${phoneClean ? `
            <button class="btn btn-outline btn-sm" style="padding:4px 8px; font-size:11px; color:var(--accent-green);" onclick="openWhatsAppForPhone('${phoneClean}')" title="Inspect conversation in Live WhatsApp">
              <i class="fab fa-whatsapp"></i> Chat
            </button>
          ` : `<span style="color:var(--text-muted); font-size:11px;">—</span>`}
        </td>
      </tr>
    `;
  }).join('');
}

function getActionBadge(actionType) {
  const t = (actionType || '').toUpperCase();
  if (t === 'COMPETITOR_DEFENSE_RUSSEA') {
    return `<span class="badge" style="background:rgba(16,185,129,0.2); color:#10b981; border:1px solid #10b981;"><i class="fas fa-shield-alt"></i> RUSSEA™ Defense</span>`;
  }
  if (t === 'QUOTATION_GENERATED') {
    return `<span class="badge badge-amber"><i class="fas fa-file-invoice-dollar"></i> Quote Sent</span>`;
  }
  if (t === 'ESTIMATE_CALCULATED') {
    return `<span class="badge badge-blue"><i class="fas fa-calculator"></i> Calculation</span>`;
  }
  if (t === 'CALLBACK_SCHEDULED') {
    return `<span class="badge badge-green"><i class="fas fa-phone-alt"></i> Callback</span>`;
  }
  if (t === 'SITE_VISIT_BOOKED') {
    return `<span class="badge" style="background:rgba(139,92,246,0.2); color:#a78bfa; border:1px solid #a78bfa;"><i class="fas fa-map-marker-alt"></i> Site Visit</span>`;
  }
  if (t === 'DISCOUNT_APPLIED') {
    return `<span class="badge" style="background:rgba(245,158,11,0.2); color:#f59e0b; border:1px solid #f59e0b;"><i class="fas fa-tag"></i> 4% Discount</span>`;
  }
  if (t === 'INQUIRY_ANSWERED') {
    return `<span class="badge badge-indigo"><i class="fas fa-comment-dots"></i> Inquired</span>`;
  }
  if (t === 'FOLLOWUP_SENT') {
    return `<span class="badge badge-cyan"><i class="fas fa-paper-plane"></i> Follow-Up</span>`;
  }
  return `<span class="badge badge-blue">${escapeHtml(actionType)}</span>`;
}

function formatAgentTimestamp(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return isoStr;
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - d.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

async function applyAgentAuditFilters() {
  const persona = document.getElementById('filter-agent-persona')?.value || '';
  const action = document.getElementById('filter-agent-action')?.value || '';

  try {
    const params = new URLSearchParams();
    if (persona) params.append('persona', persona);
    if (action) params.append('action', action);

    const res = await fetch(`/api/admin/agents/logs?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      if (data.success) {
        renderAgentLogsTable(data.logs || []);
        if (document.getElementById('agent-logs-count')) {
          document.getElementById('agent-logs-count').textContent = `${data.total || (data.logs || []).length} logged`;
        }
        return;
      }
    }
  } catch (e) {
    console.error('Error filtering agent logs:', e);
  }

  // Fallback to client-side filtering
  let filtered = cachedAgentLogs;
  if (persona) filtered = filtered.filter(l => l.persona_name === persona);
  if (action) filtered = filtered.filter(l => l.action_type === action);
  renderAgentLogsTable(filtered);
}

function filterLogsByAgent(agentName) {
  const select = document.getElementById('filter-agent-persona');
  if (select) {
    select.value = agentName;
    applyAgentAuditFilters();
  }
}

function openWhatsAppForPhone(phoneClean) {
  switchTab('gcm-ai-studio');
  loadActiveChatMessages(phoneClean, true);
}

// ── Direct Corporate Bank Transfer & Zero-Fee UPI Settlement Handlers ─────────
function openBankDetailsModal() {
  const modal = document.getElementById('modal-bank-details');
  if (modal) modal.classList.remove('hidden');
}

function updateBankModalQR(amt) {
  const qrImg = document.getElementById('modal-bank-qr-img');
  if (!qrImg) return;
  const num = Number(amt) || 0;
  const amtParam = num > 0 ? `%26am=${num}` : '';
  qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=upi://pay?pa=gcmenterprises@ybl%26pn=GCM%20ENTERPRISES${amtParam}%26cu=INR`;
}

function copyText(str) {
  navigator.clipboard.writeText(str).then(() => {
    alert(`Copied to clipboard: ${str}`);
  }).catch(() => {
    prompt('Copy to clipboard:', str);
  });
}

function copyFullBankDetails() {
  const text = `🏛️ GCM ENTERPRISES — OFFICIAL SETTLEMENT DETAILS\n` +
    `Zero Gateway Fee • Direct Corporate Bank Settlement\n\n` +
    `🔹 STATE BANK OF INDIA (PRIMARY)\n` +
    `• Account Name: GCM ENTERPRISES\n` +
    `• Current A/C No: 44979437825\n` +
    `• IFSC Code: SBIN0021462\n` +
    `• Branch: Greenpark Colony Branch, Hyderabad\n\n` +
    `🔹 ICICI BANK LIMITED\n` +
    `• Account Name: GCM ENTERPRISES\n` +
    `• Current A/C No: 000805021234\n` +
    `• IFSC Code: ICIC0000008\n` +
    `• Branch: Banjara Hills, Hyderabad\n\n` +
    `📲 0% COMMISSION UPI HANDLES:\n` +
    `• PhonePe / Google Pay: 9912399224\n` +
    `• UPI VPA: gcmenterprises@ybl / gcmenterprises@ybl\n` +
    `• QR Link: https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=upi://pay?pa=gcmenterprises@ybl%26pn=GCM%20ENTERPRISES%26cu=INR\n`;

  navigator.clipboard.writeText(text).then(() => {
    alert('Complete GCM Bank & UPI credentials copied to clipboard!');
  }).catch(() => {
    prompt('Copy credentials:', text);
  });
}

async function dispatchBankDetailsToChat() {
  if (!activeChatPhone) {
    alert('Please select an active WhatsApp conversation first.');
    return;
  }

  const amtInput = document.getElementById('bank-qr-custom-amount');
  const amount = amtInput ? amtInput.value : '';

  try {
    const res = await fetch(`/api/whatsapp/conversations/${activeChatPhone}/send-bank-details`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: amount || undefined,
        note: 'Order Booking / Advance Settlement'
      })
    });

    const data = await res.json();
    if (data.success) {
      closeModal('modal-bank-details');
      playChime('sent');
      loadActiveChatMessages(activeChatPhone, true);
    } else {
      alert('Error sending bank details: ' + (data.error || 'Failed'));
    }
  } catch (err) {
    console.error('Failed to send bank details:', err);
    alert('Network error while dispatching bank details.');
  }
}

// Explicit window bindings for inline HTML onclick handlers
window.openBankDetailsModal = openBankDetailsModal;
window.updateBankModalQR = updateBankModalQR;
window.copyText = copyText;
window.copyFullBankDetails = copyFullBankDetails;
window.dispatchBankDetailsToChat = dispatchBankDetailsToChat;



// ==============================================================================
// B2B SAAS PILLAR 1: META CLOUD API CONNECTION MODULE
// ==============================================================================

async function loadMetaConnections() {
  try {
    const res = await fetch('/api/admin/meta/connections');
    const data = await res.json();
    if (data.success) {
      if (document.getElementById('meta-webhook-url')) {
        document.getElementById('meta-webhook-url').value = data.webhookEndpoint || 'https://chatgcm.in/api/whatsapp/webhook';
      }
      if (document.getElementById('meta-verify-token')) {
        document.getElementById('meta-verify-token').value = data.verifyToken || 'gcm_whatsapp_verify_2026';
      }
    }
  } catch (err) {
    console.error('Failed to load Meta connections:', err);
  }
}

function copyMetaText(text, btnElement) {
  navigator.clipboard.writeText(text).then(() => {
    const origHtml = btnElement.innerHTML;
    btnElement.innerHTML = '<i class="fas fa-check" style="color:#10b981;"></i> Copied!';
    btnElement.classList.add('btn-green');
    setTimeout(() => {
      btnElement.innerHTML = origHtml;
      btnElement.classList.remove('btn-green');
    }, 2000);
  }).catch(() => {
    prompt('Copy value:', text);
  });
}

async function sendMetaTestPing() {
  const phoneInput = document.getElementById('meta-ping-phone');
  const outPre = document.getElementById('meta-ping-output');
  const btn = document.getElementById('btn-meta-test-ping');

  const phone = phoneInput ? phoneInput.value.trim() : '';
  if (!phone) {
    alert('Please enter a recipient phone number (e.g. +91 99123 99334)');
    return;
  }

  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Dispatching Handshake...';
  outPre.textContent = `Connecting to Meta Cloud API graph node via srv1629697.hstgr.cloud...
Target: ${phone}`;

  try {
    const res = await fetch('/api/admin/meta/test-ping', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone })
    });
    const data = await res.json();

    if (data.success) {
      outPre.textContent = `⚡ HANDSHAKE SUCCESSFUL (200 OK)
Timestamp: ${new Date().toISOString()}
WAMID: ${data.details?.data?.messages?.[0]?.id || 'Verified'}
Recipient: ${phone}
Status: Enqueued on WhatsApp Business Platform`;
      playChime('sent');
      loadMetaTelemetry();
    } else {
      outPre.textContent = `❌ HANDSHAKE FAILED
Response: ${JSON.stringify(data, null, 2)}`;
    }
  } catch (err) {
    outPre.textContent = `❌ NETWORK ERROR: ${err.message}`;
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-bolt"></i> Send Meta Cloud Test Ping';
  }
}

async function loadMetaTelemetry() {
  const tbody = document.getElementById('meta-telemetry-tbody');
  if (!tbody) return;

  try {
    const res = await fetch('/api/admin/meta/telemetry');
    const data = await res.json();
    if (data.success) {
      const receipts = data.receipts || [];
      if (receipts.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:20px; color:var(--text-muted);">No webhook telemetry events recorded yet.</td></tr>`;
        return;
      }

      tbody.innerHTML = receipts.map(r => {
        let statusClass = 'badge-green';
        if (r.receipt_status === 'failed') statusClass = 'badge-red';
        else if (r.receipt_status === 'sent') statusClass = 'badge-cyan';
        else if (r.receipt_status === 'read') statusClass = 'badge-indigo';

        return `
          <tr>
            <td style="font-size:12px; color:var(--text-secondary);">${formatTimestamp(r.created_at)}</td>
            <td style="font-family:monospace; font-size:11px; color:#38bdf8;">${escapeHtml(r.wamid || '--')}</td>
            <td style="font-size:12px; font-weight:600;">${escapeHtml(r.phone_number || '--')}</td>
            <td><span class="badge ${statusClass}">${(r.receipt_status || 'UNKNOWN').toUpperCase()}</span></td>
            <td style="font-family:monospace; font-size:10.5px; color:var(--text-muted);">${escapeHtml(r.idempotency_key ? r.idempotency_key.substring(0, 16) + '...' : '--')}</td>
            <td><span style="color:#10b981; font-size:11px;"><i class="fas fa-check-double"></i> Verified</span></td>
          </tr>
        `;
      }).join('');
    }
  } catch (err) {
    console.error('Failed to load telemetry:', err);
  }
}


// ==============================================================================
// B2B SAAS PILLAR 2: MULTI-AGENT SHARED INBOX & PRIVATE TEAM NOTES
// ==============================================================================

let selectedAgentFilter = 'ALL';

function filterThreadsByAgent(agentName) {
  selectedAgentFilter = agentName;
  filterWhatsAppThreads();
}

async function changeActiveAssignedAgent(agentName) {
  if (!activeChatPhone) return;

  try {
    const res = await fetch(`/api/whatsapp/conversations/${activeChatPhone}/assign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentName })
    });
    const data = await res.json();
    if (data.success) {
      showToastNotification(`Conversation assigned to ${agentName || 'Unassigned'}`);
      loadWhatsAppConversations();
    }
  } catch (err) {
    console.error('Failed to assign agent:', err);
  }
}

function toggleInternalNotesDrawer() {
  const drawer = document.getElementById('wa-internal-notes-drawer');
  if (!drawer) return;

  if (drawer.style.display === 'none' || drawer.style.display === '') {
    drawer.style.display = 'flex';
    if (activeChatPhone) {
      loadInternalNotes(activeChatPhone);
    }
  } else {
    drawer.style.display = 'none';
  }
}

async function loadInternalNotes(phone) {
  const listEl = document.getElementById('active-internal-notes-list');
  const badgeEl = document.getElementById('active-notes-count');
  const panelStream = document.getElementById('cust-panel-notes-stream');
  const panelBadge = document.getElementById('cust-panel-notes-badge');
  if (!listEl && !panelStream) return;

  try {
    const res = await fetch(`/api/whatsapp/conversations/${phone}/internal-notes`);
    const data = await res.json();
    if (data.success) {
      const notes = data.notes || [];
      if (badgeEl) {
        badgeEl.textContent = notes.length;
        badgeEl.style.display = notes.length > 0 ? 'inline-block' : 'none';
      }
      if (panelBadge) {
        panelBadge.textContent = notes.length;
      }

      const emptyDrawerHtml = `
        <div style="text-align:center; padding:24px; color:var(--text-muted); font-size:12px;">
          <i class="fas fa-lock" style="font-size:24px; color:#f59e0b; margin-bottom:8px; display:block;"></i>
          No private notes yet. Write handover instructions or internal customer preferences below.
        </div>
      `;

      const emptyPanelHtml = `
        <div style="font-size:11.5px; color:var(--text-muted); text-align:center; padding:12px 0;">
          No private notes yet. Add one below.
        </div>
      `;

      if (notes.length === 0) {
        if (listEl) listEl.innerHTML = emptyDrawerHtml;
        if (panelStream) panelStream.innerHTML = emptyPanelHtml;
        return;
      }

      const notesHtml = notes.map(n => `
        <div class="internal-note-card">
          <div class="internal-note-meta">
            <span style="font-weight:700; color:#f59e0b;"><i class="fas fa-user-shield"></i> ${escapeHtml(n.author || 'Team Member')}</span>
            <span>${formatTimestamp(n.created_at)}</span>
          </div>
          <div class="internal-note-text">${escapeHtml(n.note || '')}</div>
        </div>
      `).join('');

      if (listEl) {
        listEl.innerHTML = notesHtml;
        listEl.scrollTop = listEl.scrollHeight;
      }
      if (panelStream) {
        panelStream.innerHTML = notesHtml;
        panelStream.scrollTop = panelStream.scrollHeight;
      }
    }
  } catch (err) {
    console.error('Failed to load internal notes:', err);
  }
}

async function submitInternalTeamNote() {
  if (!activeChatPhone) {
    alert('Please select an active conversation first.');
    return;
  }

  const inputEl = document.getElementById('internal-note-input');
  const note = inputEl ? inputEl.value.trim() : '';
  if (!note) return;

  try {
    const res = await fetch(`/api/whatsapp/conversations/${activeChatPhone}/internal-notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        note,
        author: 'Gopichand (Master Admin)'
      })
    });
    const data = await res.json();
    if (data.success) {
      inputEl.value = '';
      loadInternalNotes(activeChatPhone);
      showToastNotification('Private internal note saved.');
    }
  } catch (err) {
    console.error('Failed to save internal note:', err);
  }
}

async function submitCustomerPanelNote() {
  if (!activeChatPhone) {
    alert('Please select an active conversation first.');
    return;
  }

  const inputEl = document.getElementById('cust-panel-note-input');
  const note = inputEl ? inputEl.value.trim() : '';
  if (!note) return;

  try {
    const res = await fetch(`/api/whatsapp/conversations/${activeChatPhone}/internal-notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        note,
        author: 'Gopichand (Master Admin)'
      })
    });
    const data = await res.json();
    if (data.success) {
      inputEl.value = '';
      loadInternalNotes(activeChatPhone);
      showToastNotification('Private note added to customer profile.');
    }
  } catch (err) {
    console.error('Failed to save customer panel note:', err);
  }
}

function toggleCustomerPanel() {
  const hub = document.querySelector('.wa-hub-layout');
  if (hub) {
    hub.classList.toggle('details-collapsed');
    hub.classList.toggle('details-open');
  }
}

function toggleMobileSidebar() {
  const sidebar = document.getElementById('app-sidebar') || document.querySelector('.sidebar');
  if (sidebar) {
    sidebar.classList.toggle('mobile-open');
  }
}

function closeMobileSidebar() {
  const sidebar = document.getElementById('app-sidebar') || document.querySelector('.sidebar');
  if (sidebar) {
    sidebar.classList.remove('mobile-open');
  }
}

function closeMobileChat() {
  const hub = document.querySelector('.wa-hub-layout');
  if (hub) hub.classList.remove('mobile-chat-open');
  const mobileBackBtn = document.getElementById('wa-mobile-back-btn');
  if (mobileBackBtn) mobileBackBtn.style.display = 'none';
}

function toggleTokenMask(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  if (input.type === 'password') {
    input.type = 'text';
    if (btn) btn.innerHTML = '<i class="fas fa-eye-slash"></i>';
  } else {
    input.type = 'password';
    if (btn) btn.innerHTML = '<i class="fas fa-eye"></i>';
  }
}


// ==============================================================================
// B2B SAAS PILLAR 3: BUSINESS KNOWLEDGE BASE & RAG ENGINE
// ==============================================================================

async function loadKnowledgeDocuments() {
  const tbody = document.getElementById('kb-documents-tbody');
  const countBadge = document.getElementById('kb-doc-count-badge');
  if (!tbody) return;

  try {
    const res = await fetch('/api/admin/knowledge/documents');
    const data = await res.json();
    if (data.success) {
      const docs = data.documents || [];
      if (countBadge) countBadge.textContent = `${docs.length} Documents`;

      if (docs.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:20px; color:var(--text-muted);">No documents indexed yet. Ingest your first document above.</td></tr>`;
        return;
      }

      tbody.innerHTML = docs.map(d => `
        <tr>
          <td>
            <div style="font-weight:700; color:#fff;">${escapeHtml(d.original_name || d.filename)}</div>
            <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(d.summary || '')}</div>
          </td>
          <td><span class="badge badge-amber">${escapeHtml(d.file_type || 'DOCUMENT')}</span></td>
          <td style="font-weight:700; color:#10b981;">${d.chunk_count || d.chunks_count || 1} chunks</td>
          <td><span class="badge badge-green"><i class="fas fa-check"></i> INDEXED</span></td>
          <td>
            <button class="btn btn-danger btn-xs" onclick="deleteKnowledgeDocument('${d.id}')" title="Delete Document">
              <i class="fas fa-trash"></i>
            </button>
          </td>
        </tr>
      `).join('');
    }
  } catch (err) {
    console.error('Failed to load documents:', err);
  }
}

async function uploadKnowledgeDocument() {
  const title = document.getElementById('kb-doc-title').value.trim();
  const fileType = document.getElementById('kb-doc-type').value;
  const summary = document.getElementById('kb-doc-summary').value.trim();
  const content = document.getElementById('kb-doc-content').value.trim();

  if (!title || !content) {
    alert('Please enter a Document Title and paste the Content.');
    return;
  }

  try {
    const res = await fetch('/api/admin/knowledge/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: title, fileType, summary, content })
    });
    const data = await res.json();

    if (data.success) {
      alert(`Success: ${data.message}`);
      document.getElementById('kb-doc-title').value = '';
      document.getElementById('kb-doc-summary').value = '';
      document.getElementById('kb-doc-content').value = '';
      loadKnowledgeDocuments();
    } else {
      alert('Upload failed: ' + (data.error || 'Unknown error'));
    }
  } catch (err) {
    console.error('Failed to upload document:', err);
  }
}

async function deleteKnowledgeDocument(docId) {
  if (!confirm('Are you sure you want to delete this document and all its indexed RAG knowledge chunks?')) return;

  try {
    const res = await fetch(`/api/admin/knowledge/documents/${docId}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      loadKnowledgeDocuments();
    }
  } catch (err) {
    console.error('Failed to delete document:', err);
  }
}

async function loadSystemConfig() {
  try {
    const res = await fetch('/api/admin/knowledge/system-config');
    const data = await res.json();
    if (data.success && data.config) {
      const c = data.config;
      if (document.getElementById('kb-sys-business-name')) document.getElementById('kb-sys-business-name').value = c.business_name || '';
      if (document.getElementById('kb-sys-tone')) document.getElementById('kb-sys-tone').value = c.persona_tone || '';
      if (document.getElementById('kb-sys-instruction')) document.getElementById('kb-sys-instruction').value = c.system_instruction || '';
      if (document.getElementById('kb-sys-fallback')) document.getElementById('kb-sys-fallback').value = c.fallback_reply || '';
    }
  } catch (err) {
    console.error('Failed to load system config:', err);
  }
}

async function saveSystemConfig() {
  const businessName = document.getElementById('kb-sys-business-name').value.trim();
  const personaTone = document.getElementById('kb-sys-tone').value.trim();
  const systemInstruction = document.getElementById('kb-sys-instruction').value.trim();
  const fallbackReply = document.getElementById('kb-sys-fallback').value.trim();

  try {
    const res = await fetch('/api/admin/knowledge/system-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ businessName, personaTone, systemInstruction, fallbackReply })
    });
    const data = await res.json();
    if (data.success) {
      alert('AI System Prompt & Business Instructions successfully saved.');
    }
  } catch (err) {
    console.error('Failed to save system config:', err);
  }
}

async function testRAGQuery() {
  const query = document.getElementById('rag-test-query').value.trim();
  if (!query) return;

  const container = document.getElementById('rag-test-results-container');
  const chunksList = document.getElementById('rag-matched-chunks-list');
  const previewBox = document.getElementById('rag-synthesized-preview');

  try {
    const res = await fetch('/api/admin/knowledge/test-rag', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query })
    });
    const data = await res.json();

    if (data.success) {
      container.style.display = 'block';
      const chunks = data.matchedChunks || [];
      chunksList.innerHTML = chunks.map(c => `
        <div style="background:rgba(245, 158, 11, 0.1); border:1px solid rgba(245, 158, 11, 0.25); border-radius:6px; padding:8px; font-size:11px;">
          <strong style="color:#f59e0b;">${escapeHtml(c.title || c.document_name || 'Chunk')}:</strong>
          <span style="color:#e2e8f0;">${escapeHtml((c.content || '').substring(0, 150))}...</span>
        </div>
      `).join('');

      previewBox.textContent = data.synthesizedReplyPreview || 'Reply generated.';
    }
  } catch (err) {
    console.error('Failed to test RAG:', err);
  }
}


// ==============================================================================
// B2B SAAS PILLAR 4: SALES PIPELINE KANBAN (5 STANDARDIZED STATES)
// ==============================================================================

let draggedLeadId = null;

async function loadKanbanBoard() {
  const cols = {
    NEW_LEAD: document.getElementById('cards-kanban-new-lead'),
    CONTACTED: document.getElementById('cards-kanban-contacted'),
    QUOTE_SENT: document.getElementById('cards-kanban-quote-sent'),
    WON: document.getElementById('cards-kanban-won'),
    LOST: document.getElementById('cards-kanban-lost')
  };

  const badgeCounts = {
    NEW_LEAD: document.getElementById('count-kanban-new-lead'),
    CONTACTED: document.getElementById('count-kanban-contacted'),
    QUOTE_SENT: document.getElementById('count-kanban-quote-sent'),
    WON: document.getElementById('count-kanban-won'),
    LOST: document.getElementById('count-kanban-lost')
  };

  // Clear columns
  Object.values(cols).forEach(c => { if (c) c.innerHTML = ''; });

  try {
    const res = await fetch('/api/admin/crm/kanban-leads');
    const data = await res.json();

    if (data.success && data.kanban) {
      const kanban = data.kanban;

      Object.keys(cols).forEach(stage => {
        const leads = kanban[stage] || [];
        if (badgeCounts[stage]) badgeCounts[stage].textContent = leads.length;

        if (cols[stage]) {
          if (leads.length === 0) {
            cols[stage].innerHTML = `
              <div style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 12px;">
                No leads in this stage
              </div>
            `;
          } else {
            cols[stage].innerHTML = leads.map(l => createKanbanCard5Html(l, stage)).join('');
          }
        }
      });
    }
  } catch (err) {
    console.error('Failed to load Kanban board:', err);
  }
}

function createKanbanCard5Html(lead, currentStage) {
  const site = GCM_WEBSITES[lead.website_id] || { name: lead.brand_name || lead.website_id || 'GCM Netting', badgeClass: 'badge-blue' };
  const val = lead.estimated_value > 0 ? `₹${Number(lead.estimated_value).toLocaleString('en-IN')}` : '₹--';
  const cleanPhone = (lead.whatsapp_number || lead.phone || '').replace(/\D/g, '');

  let nextStageBtn = '';
  if (currentStage === 'NEW_LEAD') {
    nextStageBtn = `<button class="kanban-btn-advance" onclick="moveKanbanLeadStage('${lead.id}', 'CONTACTED')">Contact &rarr;</button>`;
  } else if (currentStage === 'CONTACTED') {
    nextStageBtn = `<button class="kanban-btn-advance" onclick="moveKanbanLeadStage('${lead.id}', 'QUOTE_SENT')">Quote &rarr;</button>`;
  } else if (currentStage === 'QUOTE_SENT') {
    nextStageBtn = `<button class="kanban-btn-advance" style="color:#10b981; border-color:rgba(16,185,129,0.3);" onclick="moveKanbanLeadStage('${lead.id}', 'WON')">Won 🏆</button>`;
  }

  return `
    <div class="kanban-card" draggable="true" ondragstart="handleKanbanDragStart(event, '${lead.id}')" onclick="openWhatsAppChat('${cleanPhone}')">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:6px;">
        <span class="badge ${site.badgeClass}" style="font-size:10px;">${escapeHtml(site.name)}</span>
        <span style="font-size:12px; font-weight:800; color:var(--accent-amber);">${val}</span>
      </div>

      <div style="font-weight:700; color:#fff; font-size:13.5px; margin-bottom:2px;">
        ${escapeHtml(lead.customer_name || 'Inbound Prospect')}
      </div>

      <div style="font-size:11.5px; color:var(--text-muted); display:flex; align-items:center; gap:6px; margin-bottom:6px;">
        <i class="fab fa-whatsapp" style="color:var(--accent-green);"></i> +91 ${cleanPhone.slice(-10)}
        ${lead.city ? `&bull; <span>${escapeHtml(lead.city)}</span>` : ''}
      </div>

      <div style="font-size:12px; color:var(--text-secondary); line-height:1.3; margin-bottom:8px; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">
        ${escapeHtml(lead.requirement_summary || lead.message || 'Requirements pending')}
      </div>

      <div class="kanban-quick-actions" onclick="event.stopPropagation()">
        ${nextStageBtn}
        ${currentStage !== 'WON' ? `<button class="kanban-btn-advance" onclick="moveKanbanLeadStage('${lead.id}', 'WON')">Won</button>` : ''}
        ${currentStage !== 'LOST' ? `<button class="kanban-btn-advance" onclick="moveKanbanLeadStage('${lead.id}', 'LOST')">Lost</button>` : ''}
        <button class="kanban-btn-advance" onclick="openWhatsAppChat('${cleanPhone}')"><i class="fab fa-whatsapp" style="color:var(--accent-green);"></i> Chat</button>
      </div>
    </div>
  `;
}

function handleKanbanDragStart(event, leadId) {
  draggedLeadId = leadId;
  event.dataTransfer.setData('text/plain', leadId);
}

function allowKanbanDrop(event) {
  event.preventDefault();
  event.currentTarget.classList.add('drag-over');
}

function handleKanbanDragLeave(event) {
  event.currentTarget.classList.remove('drag-over');
}

async function handleKanbanDrop(event, targetStage) {
  event.preventDefault();
  event.currentTarget.classList.remove('drag-over');

  const leadId = event.dataTransfer.getData('text/plain') || draggedLeadId;
  if (!leadId) return;

  await moveKanbanLeadStage(leadId, targetStage);
}

async function moveKanbanLeadStage(leadId, targetStage) {
  try {
    const res = await fetch(`/api/admin/crm/leads/${leadId}/stage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stage: targetStage,
        performedBy: 'Gopichand (Master Admin)'
      })
    });
    const data = await res.json();
    if (data.success) {
      loadKanbanBoard();
      playChime('ping');
    }
  } catch (err) {
    console.error('Failed to move lead stage:', err);
  }
}


// ==============================================================================
// B2B SAAS PILLAR 5: E-COMMERCE CATALOG SYNCER
// ==============================================================================

let catalogItemsCache = [];
let selectedCatalogCategory = 'ALL';
let catalogSearchQuery = '';

async function loadCatalogItems() {
  const tbody = document.getElementById('catalog-table-tbody');
  const countAll = document.getElementById('cat-count-all');
  const inStockBadge = document.getElementById('cat-in-stock-val');
  const warrantyBadge = document.getElementById('cat-warranty-val');
  if (!tbody) return;

  // Render animated loading skeleton while fetching
  tbody.innerHTML = `
    <tr>
      <td colspan="8" style="text-align:center; padding:36px; color:var(--text-secondary);">
        <i class="fas fa-spinner fa-spin" style="font-size:22px; color:var(--accent-indigo); margin-bottom:10px; display:block;"></i>
        Fetching live inventory from database...
      </td>
    </tr>
  `;

  try {
    const res = await fetch('/api/admin/catalog/items');
    const data = await res.json();

    if (data.success) {
      catalogItemsCache = data.items || [];
      if (countAll) countAll.textContent = catalogItemsCache.length;

      // Compute inventory counts
      const inStockCount = catalogItemsCache.filter(item => item.stock_status !== 'OUT_OF_STOCK').length;
      const warrantyCount = catalogItemsCache.filter(item => Number(item.warranty_years || 0) > 0).length;
      if (inStockBadge) inStockBadge.textContent = inStockCount;
      if (warrantyBadge) warrantyBadge.textContent = warrantyCount;

      renderCatalogTable();
    } else {
      throw new Error(data.error || 'Server returned unsuccessful response');
    }
  } catch (err) {
    console.error('Failed to load catalog items:', err);
    tbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align:center; padding:36px; color:var(--text-secondary);">
          <i class="fas fa-exclamation-triangle" style="font-size:24px; color:#ef4444; margin-bottom:10px; display:block;"></i>
          Unable to connect to Catalog API (${escapeHtml(err.message)}).
          <div style="margin-top:12px;">
            <button class="btn btn-outline btn-sm" onclick="loadCatalogItems()">
              <i class="fas fa-sync-alt"></i> Retry Connection
            </button>
          </div>
        </td>
      </tr>
    `;
  }
}

function filterCatalogCategory(category) {
  selectedCatalogCategory = category;
  document.querySelectorAll('#tab-catalog-syncer .brand-pill').forEach(btn => {
    btn.classList.toggle('active', btn.textContent.includes(category) || (category === 'ALL' && btn.textContent.includes('All')));
  });
  renderCatalogTable();
}

function filterCatalogSearch(query) {
  catalogSearchQuery = (query || '').toLowerCase().trim();
  renderCatalogTable();
}

function renderCatalogTable() {
  const tbody = document.getElementById('catalog-table-tbody');
  if (!tbody) return;

  const filtered = catalogItemsCache.filter(item => {
    const matchesCategory = selectedCatalogCategory === 'ALL' || (item.category || '').toUpperCase().includes(selectedCatalogCategory);
    if (!matchesCategory) return false;

    if (!catalogSearchQuery) return true;
    const nameMatch = (item.product_name || '').toLowerCase().includes(catalogSearchQuery);
    const skuMatch = (item.sku || item.id || '').toLowerCase().includes(catalogSearchQuery);
    const catMatch = (item.category || '').toLowerCase().includes(catalogSearchQuery);
    const brandMatch = (item.brand || '').toLowerCase().includes(catalogSearchQuery);
    const specMatch = (item.specification || '').toLowerCase().includes(catalogSearchQuery);
    return nameMatch || skuMatch || catMatch || brandMatch || specMatch;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align:center; padding:36px; color:var(--text-muted);">
          <i class="fas fa-box-open" style="font-size:24px; color:var(--text-muted); margin-bottom:8px; display:block;"></i>
          No products found matching the selected filter or search term.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered.map(item => {
    let stockClass = 'in';
    let stockText = 'In Stock';
    if (item.stock_status === 'LOW_STOCK') { stockClass = 'low'; stockText = 'Low Stock'; }
    else if (item.stock_status === 'OUT_OF_STOCK') { stockClass = 'out'; stockText = 'Out of Stock'; }

    return `
      <tr>
        <td>
          <div style="font-weight:700; color:#fff;">${escapeHtml(item.product_name)}</div>
          <div style="font-family:monospace; font-size:11px; color:#38bdf8;">SKU: ${escapeHtml(item.sku || item.id)}</div>
        </td>
        <td>
          <span class="badge badge-indigo">${escapeHtml(item.category)}</span>
          <span style="font-size:11px; color:var(--text-muted); display:block; margin-top:2px;">${escapeHtml(item.brand || 'GCM')}</span>
        </td>
        <td style="font-weight:700; color:#10b981; font-size:13px;">₹${Number(item.price || 0).toLocaleString('en-IN')}/${escapeHtml(item.unit || 'SFT')}</td>
        <td><span class="badge badge-amber">+${item.gst_pct || 18}%</span></td>
        <td><span class="stock-pill ${stockClass}">${stockText}</span></td>
        <td>${item.warranty_years || 5} Years</td>
        <td>
          <button class="btn btn-green btn-xs" onclick="openSendCatalogModal('${item.id}')" title="Send WhatsApp Message with Dynamic 0% Fee UPI QR">
            <i class="fab fa-whatsapp"></i> Send to Chat
          </button>
        </td>
        <td>
          <button class="btn btn-outline btn-xs" onclick="editCatalogProduct('${item.id}')"><i class="fas fa-edit"></i></button>
          <button class="btn btn-danger btn-xs" onclick="deleteCatalogProduct('${item.id}')"><i class="fas fa-trash"></i></button>
        </td>
      </tr>
    `;
  }).join('');
}

function openAddCatalogModal(item = null) {
  document.getElementById('prod-edit-id').value = item ? item.id : '';
  document.getElementById('prod-name').value = item ? item.product_name : '';
  document.getElementById('prod-brand').value = item ? item.brand : 'RUSSEA';
  document.getElementById('prod-category').value = item ? item.category : 'SAFETY_NETS';
  document.getElementById('prod-price').value = item ? item.price : 28;
  document.getElementById('prod-unit').value = item ? item.unit : 'SFT';
  document.getElementById('prod-gst').value = item ? item.gst_pct : 18;
  document.getElementById('prod-stock').value = item ? item.stock_status : 'IN_STOCK';
  document.getElementById('prod-warranty').value = item ? item.warranty_years : 5;
  document.getElementById('prod-spec').value = item ? item.specification : '';

  document.getElementById('modal-catalog-title').innerHTML = item ?
    '<i class="fas fa-edit" style="color:var(--accent-indigo);"></i> Edit Catalog Product' :
    '<i class="fas fa-box-open" style="color:var(--accent-indigo);"></i> Add Product to Catalog';

  openModal('modal-catalog-item');
}

function editCatalogProduct(id) {
  const item = catalogItemsCache.find(x => x.id === id);
  if (item) openAddCatalogModal(item);
}

async function saveCatalogProduct() {
  const id = document.getElementById('prod-edit-id').value;
  const productName = document.getElementById('prod-name').value.trim();
  const brand = document.getElementById('prod-brand').value.trim();
  const category = document.getElementById('prod-category').value;
  const price = parseFloat(document.getElementById('prod-price').value) || 0;
  const unit = document.getElementById('prod-unit').value.trim();
  const gstPct = parseFloat(document.getElementById('prod-gst').value) || 18;
  const stockStatus = document.getElementById('prod-stock').value;
  const warrantyYears = parseInt(document.getElementById('prod-warranty').value) || 5;
  const specification = document.getElementById('prod-spec').value.trim();

  if (!productName) {
    alert('Please enter a product name');
    return;
  }

  try {
    const res = await fetch('/api/admin/catalog/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: id || undefined,
        productName,
        brand,
        category,
        price,
        unit,
        gstPct,
        stockStatus,
        warrantyYears,
        specification
      })
    });
    const data = await res.json();
    if (data.success) {
      closeModal('modal-catalog-item');
      loadCatalogItems();
      showToastNotification('Product saved to catalog.');
    }
  } catch (err) {
    console.error('Failed to save product:', err);
  }
}

async function deleteCatalogProduct(id) {
  if (!confirm('Are you sure you want to remove this product from the inventory catalog?')) return;

  try {
    const res = await fetch(`/api/admin/catalog/items/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      loadCatalogItems();
    }
  } catch (err) {
    console.error('Failed to delete product:', err);
  }
}

function openSendCatalogModal(productId = null) {
  const phoneInput = document.getElementById('dispatch-prod-phone');
  const selectEl = document.getElementById('dispatch-prod-select');

  if (phoneInput) {
    phoneInput.value = activeChatPhone ? `+91 ${activeChatPhone.replace(/\D/g, '').slice(-10)}` : '';
  }

  if (selectEl && catalogItemsCache.length > 0) {
    selectEl.innerHTML = catalogItemsCache.map(p => `
      <option value="${p.id}" ${p.id === productId ? 'selected' : ''}>
        ${escapeHtml(p.product_name)} — ₹${p.price}/${p.unit} (+${p.gst_pct}% GST)
      </option>
    `).join('');
  }

  updateDispatchTotal();
  openModal('modal-send-catalog');
}

function updateDispatchTotal() {
  const selectEl = document.getElementById('dispatch-prod-select');
  const qtyEl = document.getElementById('dispatch-prod-qty');
  const totalEl = document.getElementById('dispatch-calc-total');

  if (!selectEl || !qtyEl || !totalEl) return;

  const prodId = selectEl.value;
  const qty = parseFloat(qtyEl.value) || 1;
  const prod = catalogItemsCache.find(x => x.id === prodId);

  if (prod) {
    const subtotal = (prod.price || 0) * qty;
    const gst = subtotal * ((prod.gst_pct || 18) / 100);
    const grand = Math.round(subtotal + gst);
    totalEl.textContent = `₹${grand.toLocaleString('en-IN')}`;
  }
}

async function dispatchCatalogProductToActiveChat() {
  const phoneInput = document.getElementById('dispatch-prod-phone');
  const selectEl = document.getElementById('dispatch-prod-select');
  const qtyEl = document.getElementById('dispatch-prod-qty');

  const phone = phoneInput ? phoneInput.value.trim() : '';
  const productId = selectEl ? selectEl.value : '';
  const quantity = qtyEl ? parseFloat(qtyEl.value) || 1 : 1;

  if (!phone || !productId) {
    alert('Please enter a target phone number and select a product.');
    return;
  }

  try {
    const res = await fetch('/api/admin/catalog/send-product', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, productId, quantity })
    });
    const data = await res.json();

    if (data.success) {
      closeModal('modal-send-catalog');
      playChime('sent');
      showToastNotification('Product card and 0% fee UPI QR dispatched to WhatsApp!');
      if (activeChatPhone && activeChatPhone.includes(phone.replace(/\D/g, '').slice(-10))) {
        loadActiveChatMessages(activeChatPhone, true);
      }
    } else {
      alert('Failed to send product: ' + (data.error || 'Check WhatsApp API connection'));
    }
  } catch (err) {
    console.error('Failed to dispatch product:', err);
  }
}


// ==============================================================================
// TOAST NOTIFICATIONS & GLOBAL BINDINGS
// ==============================================================================

function showToastNotification(msg) {
  let toast = document.getElementById('live-toast-notification');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'live-toast-notification';
    toast.style.cssText = 'position:fixed; bottom:24px; right:24px; background:#0f172a; border:1px solid #10b981; color:#fff; padding:12px 18px; border-radius:8px; font-size:12.5px; z-index:9999; box-shadow:0 10px 25px rgba(0,0,0,0.5); display:flex; align-items:center; gap:8px; transition:all 0.3s;';
    document.body.appendChild(toast);
  }
  toast.innerHTML = `<i class="fas fa-check-circle" style="color:#10b981;"></i> ${msg}`;
  toast.style.opacity = '1';
  toast.style.transform = 'translateY(0)';
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
  }, 3500);
}

// Attach all B2B SaaS methods to window for inline HTML onclick/onchange/ondrag
window.loadMetaConnections = loadMetaConnections;
window.copyMetaText = copyMetaText;
window.sendMetaTestPing = sendMetaTestPing;
window.loadMetaTelemetry = loadMetaTelemetry;

window.filterThreadsByAgent = filterThreadsByAgent;
window.changeActiveAssignedAgent = changeActiveAssignedAgent;
window.toggleInternalNotesDrawer = toggleInternalNotesDrawer;
window.loadInternalNotes = loadInternalNotes;
window.submitInternalTeamNote = submitInternalTeamNote;

window.loadKnowledgeDocuments = loadKnowledgeDocuments;
window.uploadKnowledgeDocument = uploadKnowledgeDocument;
window.deleteKnowledgeDocument = deleteKnowledgeDocument;
window.loadSystemConfig = loadSystemConfig;
window.saveSystemConfig = saveSystemConfig;
window.testRAGQuery = testRAGQuery;

window.loadKanbanBoard = loadKanbanBoard;
window.handleKanbanDragStart = handleKanbanDragStart;
window.allowKanbanDrop = allowKanbanDrop;
window.handleKanbanDragLeave = handleKanbanDragLeave;
window.handleKanbanDrop = handleKanbanDrop;
window.moveKanbanLeadStage = moveKanbanLeadStage;

window.loadCatalogItems = loadCatalogItems;
window.filterCatalogCategory = filterCatalogCategory;
window.openAddCatalogModal = openAddCatalogModal;
window.editCatalogProduct = editCatalogProduct;
window.saveCatalogProduct = saveCatalogProduct;
window.deleteCatalogProduct = deleteCatalogProduct;
window.openSendCatalogModal = openSendCatalogModal;
window.updateDispatchTotal = updateDispatchTotal;
window.dispatchCatalogProductToActiveChat = dispatchCatalogProductToActiveChat;

window.openWhatsAppChat = openWhatsAppChatFor;
window.renderKanbanBoard = loadKanbanBoard;

window.toggleCustomerPanel = toggleCustomerPanel;
window.toggleMobileSidebar = toggleMobileSidebar;
window.closeMobileSidebar = closeMobileSidebar;
window.closeMobileChat = closeMobileChat;
window.toggleTokenMask = toggleTokenMask;
window.submitCustomerPanelNote = submitCustomerPanelNote;
window.filterCatalogSearch = filterCatalogSearch;
window.scrollToBottomSmooth = scrollToBottomSmooth;

// ═══════════════════════════════════════════════════════════════════════════════
// GCM-AI VOICE STUDIO & 7-MILESTONE GOVERNANCE PLAN
// ═══════════════════════════════════════════════════════════════════════════════
let gcmAiLatestData = null;

function switchGcmAiSubtab(sub, btnEl) {
  document.querySelectorAll('.gcm-ai-subpanel').forEach(el => { el.style.display = 'none'; });
  const target = document.getElementById(`gcm-ai-sub-${sub}`);
  if (target) target.style.display = 'block';
  if (btnEl && btnEl.parentElement) {
    btnEl.parentElement.querySelectorAll('.studio-tab-btn, .brand-pill').forEach(b => b.classList.remove('active'));
    btnEl.classList.add('active');
  }
}

async function loadGcmAiStudio() {
  if (typeof loadAiDoubtsQueue === 'function') loadAiDoubtsQueue();
  try {
    const res = await fetch('/api/admin/gcm-ai/overview');
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Failed to load GCM-AI overview');
    gcmAiLatestData = data;

    const gate = data.gateStatus || {};
    const badge = document.getElementById('gcm-ai-gate-badge');
    if (badge) {
      badge.textContent = gate.allowed_live_calls ? 'LIVE' : 'SAFE';
      badge.className = 'badge ' + (gate.allowed_live_calls ? 'badge-green' : 'badge-amber');
    }

    const summaryEl = document.getElementById('gcm-ai-gate-summary');
    if (summaryEl) {
      const b = data.activeBundle || {};
      summaryEl.innerHTML = `Active Bundle: <strong>${escapeHtml(b.bundle_version || 'v1.0.0')}</strong> • Model: <strong>${escapeHtml(data.modelfile?.modelName || 'gcm-sales:latest')}</strong> • Outbound Telephony: <strong style="color:${gate.allowed_live_calls ? '#10b981' : '#f59e0b'};">${gate.allowed_live_calls ? 'APPROVED LIVE' : escapeHtml(gate.reason || 'GATED')}</strong>`;
    }

    const s = data.stats || {};
    const kpiGrid = document.getElementById('gcm-ai-kpi-grid');
    if (kpiGrid) {
      kpiGrid.innerHTML = [
        ['Teaching Lessons', `${s.lessonsApproved || 0} / ${s.lessonsTotal || 0}`, '#38bdf8'],
        ['Canonical Facts', `${s.factsTotal || 0} (5 langs)`, '#10b981'],
        ['Knowledge Bundles', `${s.bundlesTotal || 0}`, '#a855f7'],
        ['Approved SKUs', `${s.catalogSkus || 0}`, '#f59e0b'],
        ['Call Audits', `${s.callAuditsTotal || 0}`, '#ec4899'],
        ['Review Clips', `${s.reviewClipsTotal || 0}`, '#06b6d4'],
      ].map(([lbl, val, col]) => `
        <div class="studio-kpi-card" style="border-left:4px solid ${col};">
          <div class="studio-kpi-label">${lbl}</div>
          <div class="studio-kpi-val">${escapeHtml(String(val))}</div>
        </div>
      `).join('');
    }

    // Populate Lessons
    const lessonsEl = document.getElementById('gcm-ai-lessons-list');
    if (lessonsEl) {
      lessonsEl.innerHTML = (data.lessons || []).length
        ? data.lessons.map(l => `
            <div class="studio-list-item" style="display:flex; justify-content:space-between; gap:14px; flex-wrap:wrap; align-items:center;">
              <div style="flex:1; min-width:260px;">
                <strong style="font-size:15px;">${escapeHtml(l.title)}</strong> <span class="badge badge-${l.status === 'approved' ? 'green' : 'amber'}">${escapeHtml(l.status)}</span>
                <div style="color:#cbd5e1; margin-top:6px;">${escapeHtml(l.corrected_transcript)}</div>
                <div style="font-size:12px; color:#94a3b8; margin-top:4px;">SHA-256: <code>${escapeHtml((l.audio_sha256 || '').slice(0, 16))}...</code> &bull; Version ${l.version}</div>
              </div>
              <div style="display:flex; gap:8px; align-items:center;">
                ${l.status !== 'approved' ? `<button class="btn btn-sm btn-green" onclick="reviewGcmAiLesson('${l.id}','approved')">Approve</button>` : ''}
                ${l.status !== 'rejected' ? `<button class="btn btn-sm btn-danger" onclick="reviewGcmAiLesson('${l.id}','rejected')">Reject</button>` : ''}
              </div>
            </div>`).join('')
        : '<div style="color:#94a3b8;">No owner teaching lessons submitted yet.</div>';
    }

    // Populate Bundles & Facts
    const bundlesEl = document.getElementById('gcm-ai-bundles-list');
    if (bundlesEl) {
      bundlesEl.innerHTML = (data.bundles || []).map(b => `
        <div style="padding:8px 10px; border-bottom:1px solid var(--border-subtle); display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <div><strong>${escapeHtml(b.bundle_version)}</strong> <span class="badge badge-${b.status === 'active' ? 'green' : 'amber'}">${escapeHtml(b.status)}</span> — ${escapeHtml(b.notes || '')} <code style="font-size:11px;">${escapeHtml((b.snapshot_sha256 || '').slice(0, 14))}...</code></div>
          ${b.status !== 'active' ? `<button class="btn btn-sm btn-secondary" onclick="rollbackGcmAiBundle('${b.bundle_version}')">Rollback</button>` : ''}
        </div>`).join('');
    }
    const factsEl = document.getElementById('gcm-ai-facts-list');
    if (factsEl) {
      factsEl.innerHTML = (data.facts || []).map(f => `
        <div style="padding:10px; border-bottom:1px solid var(--border-subtle);">
          <strong>${escapeHtml(f.fact_id)}</strong> (${escapeHtml(f.category)}): ${escapeHtml(f.title)}
          <div style="margin-top:4px; color:var(--text-muted); font-size:11px;">
            TE: ${escapeHtml(f.renderings?.te || '-')}<br>
            EN: ${escapeHtml(f.renderings?.en || '-')}<br>
            HI: ${escapeHtml(f.renderings?.hi || '-')} | TA: ${escapeHtml(f.renderings?.ta || '-')} | KN: ${escapeHtml(f.renderings?.kn || '-')}
          </div>
        </div>`).join('');
    }

    // Populate Catalog & Deterministic SKU select
    const skuSel = document.getElementById('det-sku');
    if (skuSel) {
      skuSel.innerHTML = (data.catalog || []).map(c => `<option value="${escapeHtml(c.sku)}">${escapeHtml(c.sku)} — ${escapeHtml(c.product_name)} (₹${(c.unit_rate_paise/100).toFixed(0)}/${c.unit})</option>`).join('');
    }
    const catEl = document.getElementById('gcm-ai-catalog-list');
    if (catEl) {
      catEl.innerHTML = (data.catalog || []).map(c => `
        <div style="padding:8px 0; border-bottom:1px solid var(--border-subtle);">
          <strong>${escapeHtml(c.sku)}</strong> — ${escapeHtml(c.product_name)} • Rate: ₹${(c.unit_rate_paise/100).toFixed(2)}/${escapeHtml(c.unit)} • Install: ₹${(c.installation_rate_paise/100).toFixed(2)} • GST ${c.gst_pct}% • Max Disc ${c.max_discount_pct}% • Valid till ${escapeHtml(c.valid_until)}
        </div>`).join('');
    }
    loadNegotiationRatesTable();

    // Audits & Clips (Clickable Call Timeline + Gap/Error Inspector + Autonomous Self-Fixes)
    const auditsEl = document.getElementById('gcm-ai-audits-list');
    if (auditsEl) {
      let impHtml = '';
      try {
        const ir = await fetch('/api/admin/gcm-ai/autonomous-improvements');
        const idata = await ir.json();
        const imps = idata.improvements || [];
        if (imps.length) {
          impHtml = `<div style="margin-bottom:14px; padding:12px; border-radius:10px; background:#f0fdf4; border:1px solid #bbf7d0;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
              <div style="font-weight:700; color:#166534;">🤖 Autonomous 24-Agent Self-Learning, Notification Center & Recording Auditor</div>
              <button class="btn btn-sm btn-primary" type="button" onclick="window.runPendingRecordingAuditNow(this)">⚡ Audit Pending Recordings & Scan Doubts</button>
            </div>
            ${idata.stats ? `<div style="font-size:12px; color:#1e293b; margin-bottom:8px; padding:6px 10px; background:#ffffff; border-radius:8px; border:1px solid #dcfce7;">
              🎙️ <strong>Recordings Audited:</strong> ${idata.stats.audited_count} / ${idata.stats.auditable_recordings} (<strong>Pending:</strong> ${idata.stats.pending_count}) &bull;
              🧠 <strong>Auto-Learned Rules:</strong> ${idata.stats.auto_lessons_count} &bull;
              ❓ <strong>Pending Doubts:</strong> ${idata.stats.pending_doubts_count} &bull;
              🛠️ <strong>Resource Requests:</strong> ${idata.stats.resource_requests_count}
            </div>` : ''}
            ${(idata.notifications || []).length ? `<div style="margin-bottom:8px; padding:8px 10px; background:#fffbeb; border-radius:8px; border:1px solid #fde68a;">
              <div style="font-size:12px; font-weight:700; color:#92400e; margin-bottom:4px;">🔔 Notification Center (${idata.notifications.length} Active Alerts)</div>
              ${idata.notifications.slice(0, 5).map(n => `<div style="font-size:12px; color:#451a03; margin-top:3px;">• <strong>${escapeHtml(n.title)}:</strong> ${escapeHtml(String(n.body || '').slice(0, 140))}</div>`).join('')}
            </div>` : ''}
            ${imps.slice(0, 6).map(im => {
              const badge = im.status === 'needs_owner_resource'
                ? '<span class="badge badge-danger">🛠️ Owner Resource Needed</span>'
                : (im.status === 'clean' ? '<span class="badge badge-green">✅ Clean Call (Expert)</span>' : '<span class="badge badge-primary">🧠 Self-Fixed & Applied to 24 Agents</span>');
              return `<div style="padding:8px 10px; margin-bottom:6px; background:#ffffff; border-radius:8px; border:1px solid #dcfce7;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                  <strong>${escapeHtml(im.call_agent_name || 'Lalitha')}</strong>
                  ${badge}
                </div>
                ${im.peer_discussion ? `<div style="font-size:12px; color:#334155; margin-top:4px; white-space:pre-line;">${escapeHtml(im.peer_discussion)}</div>` : ''}
                ${im.self_learned_rule ? `<div style="font-size:12px; color:#15803d; margin-top:4px;"><strong>Rule:</strong> ${escapeHtml(im.self_learned_rule)}</div>` : ''}
                ${im.resource_request ? `<div style="font-size:12px; color:#b91c1c; margin-top:4px;"><strong>Owner Action Needed:</strong> ${escapeHtml(im.resource_request)}</div>` : ''}
              </div>`;
            }).join('')}
          </div>`;
        }
      } catch {}
      auditsEl.innerHTML = impHtml + ((data.callAudits || []).length
        ? data.callAudits.map(a => {
            const durSec = a.duration_ms ? Math.round(a.duration_ms / 1000) : 0;
            const callerTitle = a.caller_name ? `${escapeHtml(a.caller_name)} (${escapeHtml(a.phone || 'SIP')})` : escapeHtml(a.phone || 'SIP-Inbound');
            const callsTag = (a.caller_call_count || 0) > 1 ? `<span class="badge badge-blue" style="margin-left:6px;">${a.caller_call_count} calls</span>` : '';
            const agentTag = a.assigned_agent_name ? `<span class="badge badge-amber" style="margin-left:6px;">${escapeHtml(a.assigned_agent_name)}</span>` : '';
            let errBadges = '';
            try {
              const m = JSON.parse(a.mistakes_found_json || '[]');
              if (Array.isArray(m) && m.length) errBadges = m.slice(0,2).map(x => `<span class="badge badge-danger" style="margin-left:6px;">⚠️ ${escapeHtml(String(x).slice(0,32))}</span>`).join('');
            } catch {}
            return `<div onclick="inspectCallAuditTimeline('${escapeHtml(a.session_id)}')" style="padding:10px 12px; border-bottom:1px solid #e2e8f0; cursor:pointer; display:flex; justify-content:space-between; align-items:center; gap:10px; border-radius:8px;" onmouseover="this.style.background='#eef2ff'" onmouseout="this.style.background='transparent'">
              <div>
                <strong style="color:#0f172a;">${callerTitle}</strong>${callsTag}${agentTag}
                <span class="badge badge-green" style="margin-left:6px;">${a.turn_count || 0} turns</span>
                <span style="color:#475569; font-size:12px; margin-left:8px;">${durSec}s &bull; ${escapeHtml(a.started_utc || '')}</span>
                ${errBadges}
                ${a.caller_notes ? `<div style="font-size:11.5px; color:#475569; margin-top:3px;">📝 ${escapeHtml(String(a.caller_notes).slice(0, 120))}</div>` : ''}
              </div>
              <button class="btn btn-sm btn-primary" type="button">Inspect Timeline</button>
            </div>`;
          }).join('')
        : '<div style="color:var(--text-muted);">No call audit sessions with transcripts logged yet.</div>');
    }
    const clipsEl = document.getElementById('gcm-ai-clips-list');
    if (clipsEl) {
      clipsEl.innerHTML = (data.reviewClips || []).length
        ? data.reviewClips.map(c => `<div style="padding:8px 0; border-bottom:1px solid var(--border-subtle);"><strong>${escapeHtml(c.clip_id)}</strong> [${escapeHtml(c.source_language)} ${c.start_ms}-${c.end_ms}ms] • <span class="badge badge-amber">${escapeHtml(c.synthesized_audio_label)}</span><br>Orig: ${escapeHtml(c.original_transcript)} | TE: ${escapeHtml(c.telugu_translation)}</div>`).join('')
        : '<div style="color:var(--text-muted);">No translated review clips queued yet.</div>';
    }

    // Regression Runs
    const regEl = document.getElementById('gcm-ai-regression-list');
    if (regEl) {
      const latest = (data.regressionRuns || [])[0];
      if (latest) {
        const cases = JSON.parse(latest.results_json || '[]');
        regEl.innerHTML = `<div style="margin-bottom:8px;">Run <strong>${escapeHtml(latest.run_id)}</strong> • Passed: <strong style="color:#10b981;">${latest.passed_cases}/${latest.total_cases}</strong> • Bundle: ${escapeHtml(latest.bundle_version)}</div>` +
          cases.map(c => `<div style="padding:6px 8px; border-bottom:1px solid var(--border-subtle); display:flex; justify-content:space-between; gap:8px;">
            <span><strong>${escapeHtml(c.case_id)}</strong> ${escapeHtml(c.name)} <span style="color:var(--text-muted);">(${escapeHtml(c.detail)})</span></span>
            <span class="badge badge-${c.passed ? 'green' : 'danger'}">${c.passed ? 'PASS' : 'FAIL'}</span>
          </div>`).join('');
      }
    }
  } catch (err) {
    console.error('GCM-AI Studio load error:', err);
  }
}

async function submitGcmAiLesson() {
  const title = document.getElementById('lesson-title')?.value.trim();
  const author = document.getElementById('lesson-author')?.value.trim() || 'Owner';
  const language = document.getElementById('lesson-lang')?.value || 'te';
  const corrected_transcript = document.getElementById('lesson-transcript')?.value.trim();
  if (!title || !corrected_transcript) return alert('Please enter lesson title and transcript.');
  const res = await fetch('/api/admin/gcm-ai/lessons', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, author, language, corrected_transcript })
  });
  const data = await res.json();
  if (!data.success) return alert(data.error || 'Error saving lesson');
  document.getElementById('lesson-title').value = '';
  document.getElementById('lesson-transcript').value = '';
  loadGcmAiStudio();
}

async function reviewGcmAiLesson(id, status) {
  await fetch(`/api/admin/gcm-ai/lessons/${encodeURIComponent(id)}/review`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, reviewed_by: 'Owner' })
  });
  loadGcmAiStudio();
}

async function publishGcmAiBundle() {
  const notes = prompt('Release notes for new immutable bundle:', 'Updated owner rules & multilingual facts');
  if (notes === null) return;
  await fetch('/api/admin/gcm-ai/bundles/publish', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ published_by: 'Owner', notes })
  });
  loadGcmAiStudio();
}

async function rollbackGcmAiBundle(bundle_version) {
  await fetch('/api/admin/gcm-ai/bundles/rollback', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bundle_version })
  });
  loadGcmAiStudio();
}

async function runDeterministicQuote() {
  const payload = {
    sku: document.getElementById('det-sku')?.value,
    length_ft: Number(document.getElementById('det-len')?.value || 0),
    width_ft: Number(document.getElementById('det-wid')?.value || 0),
    quantity: Number(document.getElementById('det-qty')?.value || 1),
    discount_pct: Number(document.getElementById('det-disc')?.value || 0),
    include_installation: Boolean(document.getElementById('det-install')?.checked),
    language: document.getElementById('det-lang')?.value || 'te'
  };
  const res = await fetch('/api/admin/gcm-ai/quote', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  const out = document.getElementById('det-quote-result');
  if (out) {
    out.innerHTML = data.success
      ? `<div style="padding:10px; background:rgba(16,185,129,0.12); border:1px solid #10b981; border-radius:6px;"><strong>${escapeHtml(data.quote.rendered_quote)}</strong></div>`
      : `<div style="padding:10px; background:rgba(239,68,68,0.12); border:1px solid #ef4444; border-radius:6px;">${escapeHtml(data.error)}</div>`;
  }
}

async function runGcmAiRegression() {
  await fetch('/api/admin/gcm-ai/regression/run', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ triggered_by: 'Owner' })
  });
  loadGcmAiStudio();
}

async function approveGcmAiGate(live) {
  const latestRun = gcmAiLatestData?.regressionRuns?.[0];
  if (!latestRun) return alert('Run the 10-point regression suite first.');
  const res = await fetch('/api/admin/gcm-ai/deployment-gate/approve', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ approved_by: 'Owner', regression_run_id: latestRun.run_id, live_calls_enabled: live, expires_days: 14 })
  });
  const data = await res.json();
  if (!data.success) alert(data.error || 'Gate approval failed');
  loadGcmAiStudio();
}

async function toggleGcmAiEmergencyStop(enabled) {
  await fetch('/api/admin/gcm-ai/deployment-gate/emergency-stop', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled, actor: 'Owner' })
  });
  loadGcmAiStudio();
}

async function testGcmAiGuardrail() {
  const text = document.getElementById('guardrail-test-input')?.value || '';
  const res = await fetch('/api/admin/gcm-ai/guardrail/preview', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, has_approved_quote: false })
  });
  const data = await res.json();
  const out = document.getElementById('guardrail-test-output');
  if (out) {
    out.innerHTML = `<div style="padding:10px; background:rgba(0,0,0,0.2); border-radius:6px;">
      Price Blocked: <strong>${data.price_blocked ? 'YES (' + escapeHtml(data.block_reason || '') + ')' : 'NO'}</strong><br>
      Normalized Output: <strong>${escapeHtml(data.normalized_output || '')}</strong>
    </div>`;
  }
}

function getPracticeAgentLabel(lang) {
  const map = {
    auto: 'GCM Auto-Detect Agent (6 Languages)',
    te: 'GCM Telugu Sales Agent (తెలుగు)',
    en: 'GCM English Sales Agent',
    hi: 'GCM Hindi Sales Agent (हिन्दी)',
    ta: 'GCM Tamil Sales Agent (தமிழ்)',
    kn: 'GCM Kannada Sales Agent (ಕನ್ನಡ)',
    ml: 'GCM Malayalam Sales Agent (മലയാളം)',
  };
  return map[lang] || 'GCM Sales Agent';
}

let practiceLiveCallActive = false;

function toggleLiveVoiceCall() {
  const btn = document.getElementById('practice-live-call-btn');
  if (practiceLiveCallActive) {
    practiceLiveCallActive = false;
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    stopPracticeVoiceInput(false);
    if (btn) {
      btn.className = 'btn btn-green';
      btn.innerHTML = '<i class="fas fa-phone-volume"></i> Start Live Voice Call';
    }
    return;
  }
  practiceLiveCallActive = true;
  if (btn) {
    btn.className = 'btn btn-danger';
    btn.innerHTML = '<i class="fas fa-phone-slash"></i> End Live Voice Call';
  }
  startPracticeVoiceInput();
}

function updatePracticeAgentBanner(overrideLang) {
  const lang = overrideLang || document.getElementById('practice-lang')?.value || 'auto';
  const badge = document.getElementById('practice-active-agent-badge');
  if (badge) badge.textContent = getPracticeAgentLabel(lang);
}

async function refreshVoiceBridgeStatus() {
  const badge = document.getElementById('voice-bridge-live-badge');
  const details = document.getElementById('voice-bridge-live-details');
  if (!badge) return;
  try {
    const r = await fetch('/api/admin/gcm-ai/voice-bridge-status');
    const d = await r.json();
    if (d.ok) {
      badge.textContent = `Asterisk PBX Online • AudioSocket :${d.audiosocket_port} • Recordings: ${d.recordings_count}`;
      badge.style.background = '#dcfce7';
      badge.style.color = '#065f46';
      if (details) {
        details.innerHTML = `
          &bull; <strong>Test Voice Call Now:</strong> Click <strong>Start Live Voice Call</strong> above for a continuous hands-free spoken conversation (100% self-hosted, ₹0 cost).<br>
          &bull; <strong>Self-Hosted Asterisk PBX (Live on VPS):</strong> SIP UDP <code>${escapeHtml(d.sip_host)}</code> (GoIP User: <code>${escapeHtml(d.goip_user)}</code>) &bull; Active Calls: <strong>${d.active_calls}</strong> &bull; Total Calls: <strong>${d.total_calls_handled}</strong> &bull; Auto-Recordings (<code>MixMonitor</code>): <strong>${d.recordings_count} WAV</strong>.`;
      }
    } else {
      badge.textContent = 'Asterisk Bridge Offline';
      badge.style.background = '#fee2e2';
      badge.style.color = '#991b1b';
    }
  } catch {}
}
setTimeout(refreshVoiceBridgeStatus, 800);

// ── Interactive Practice & Training Simulator ────────────────────────────────
function quickPractice(text) {
  const inp = document.getElementById('practice-input');
  if (inp) { inp.value = text; sendPracticeTurn(); }
}

let practiceSessionId = 'PRACTICE-' + Date.now();
let practiceVoiceRec = null;
let practiceVoiceActive = false;
let practiceVoiceTimer = null;
let practiceVoiceSeconds = 0;
let practiceFinalTranscript = '';

function resetPracticeChat() {
  practiceSessionId = 'PRACTICE-' + Date.now();
  const log = document.getElementById('practice-chat-log');
  if (log) {
    log.innerHTML = `<div style="color:#475569; text-align:center; padding:40px 20px;">
      <i class="fas fa-comments" style="font-size:28px; margin-bottom:10px; display:block; color:#2563eb;"></i>
      Started a fresh practice session. Click a scenario or speak/type a customer message.
    </div>`;
  }
}

async function sendPracticeTurn() {
  if (practiceVoiceActive) {
    stopPracticeVoiceInput(false);
  }
  const inp = document.getElementById('practice-input');
  const message = (inp?.value || '').trim();
  if (!message) return;
  const language = document.getElementById('practice-lang')?.value || 'te';
  const product = document.getElementById('practice-product')?.value || '';
  const log = document.getElementById('practice-chat-log');
  if (inp) inp.value = '';

  const res = await fetch('/api/admin/gcm-ai/practice-chat', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: practiceSessionId, message, language, product })
  });
  const d = await res.json();
  if (!d.success) return alert(d.error || 'Practice turn failed');

  if (log) {
    if (log.innerText.includes('Click a quick test scenario') || log.innerText.includes('Started a fresh practice session')) log.innerHTML = '';
    const effectiveLang = d.detected_language || language;
    const agentLabel = getPracticeAgentLabel(effectiveLang);
    updatePracticeAgentBanner(effectiveLang);
    log.insertAdjacentHTML('beforeend', `
      <div class="studio-msg user">
        <div><strong>Customer (You - Testing):</strong> ${escapeHtml(message)}</div>
      </div>
      <div class="studio-msg agent">
        <div><strong>${escapeHtml(agentLabel)} (${escapeHtml(d.bundle_version)}):</strong> ${escapeHtml(d.reply_text || '')}</div>
        <div class="studio-msg-meta">
          <button class="btn btn-sm btn-outline" onclick="speakStudioText(${JSON.stringify(d.spoken_telugu_normalized || d.reply_text || '')}, '${escapeHtml(effectiveLang)}')"><i class="fas fa-volume-high"></i> Listen</button>
          <button class="btn btn-sm btn-outline" onclick="loadInlineCorrection(${JSON.stringify(message)}, ${JSON.stringify(d.reply_text || '')})"><i class="fas fa-pen"></i> Correct</button>
        </div>
      </div>`);
    log.scrollTop = log.scrollHeight;
    if (practiceLiveCallActive && typeof speakStudioText === 'function') {
      const ttsText = d.spoken_telugu_normalized || d.reply_text || '';
      if (ttsText) {
        speakStudioText(ttsText, effectiveLang, () => {
          if (practiceLiveCallActive) startPracticeVoiceInput();
        });
      }
    }
  }

  const insp = document.getElementById('practice-inspector');
  if (insp) {
    const mem = d.context_memory || {};
    const effectiveLang = d.detected_language || language;
    const agentLabel = getPracticeAgentLabel(effectiveLang);
    insp.innerHTML = `
      <div style="display:grid; gap:10px;">
        <div><strong>Active Agent:</strong> <span style="color:#2563eb; font-weight:600;">${escapeHtml(agentLabel)}</span></div>
        <div><strong>Model / Bundle:</strong> ${escapeHtml(d.model_name)} &bull; <code>${escapeHtml(d.bundle_version)}</code></div>
        <div><strong>Policy Triggered:</strong> <span class="badge badge-green">${escapeHtml(d.policy_used)}</span></div>
        <div><strong>Remembered Context:</strong> Product: <code>${escapeHtml(mem.product || 'None')}</code> &bull; SFT: <code>${mem.sqft || 0}</code> &bull; Area: <code>${escapeHtml(mem.location || 'Unknown')}</code>${mem.scheduled_slot ? ` &bull; Visit: <code>${escapeHtml(mem.scheduled_slot)}</code>` : ''}</div>
        <div><strong>Turn Type:</strong> <code>${escapeHtml(d.turn_classification)}</code> &bull; <strong>Consent:</strong> <code>${d.is_consent}</code></div>
        <div><strong>Telugu TTS Spoken:</strong><div style="margin-top:4px; padding:10px 12px; background:#ffffff; border:1px solid #cbd5e1; border-radius:8px; color:#0f172a;">${escapeHtml(d.spoken_telugu_normalized || '')}</div></div>
      </div>`;
  }
}

function loadInlineCorrection(customerMsg, aiReply) {
  const t = document.getElementById('inline-teach-title');
  const b = document.getElementById('inline-teach-text');
  if (t) t.value = `Correction: ${customerMsg.slice(0, 40)}`;
  if (b) { b.value = `Customer: "${customerMsg}" | AI said: "${aiReply}" | Correct Telugu Reply: `; b.focus(); }
}

async function saveInlineTeaching() {
  const title = document.getElementById('inline-teach-title')?.value.trim();
  const corrected_transcript = document.getElementById('inline-teach-text')?.value.trim();
  const language = document.getElementById('practice-lang')?.value || 'te';
  if (!title || !corrected_transcript) return alert('Enter both title and corrected Telugu text.');
  const res = await fetch('/api/admin/gcm-ai/lessons', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, author: 'Owner', language, corrected_transcript })
  });
  const d = await res.json();
  if (!d.success) return alert(d.error || 'Failed to save lesson');
  await fetch(`/api/admin/gcm-ai/lessons/${encodeURIComponent(d.lesson.id)}/review`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'approved', reviewed_by: 'Owner' })
  });
  document.getElementById('inline-teach-title').value = '';
  document.getElementById('inline-teach-text').value = '';
  alert('Saved & Approved! Now visible in 1. Telugu Teaching Studio.');
  loadGcmAiStudio();
}

let _studioAudioPlayer = null;
async function speakStudioText(text, lang, onDone) {
  const clean = String(text || '').trim();
  if (!clean) return;
  try {
    if (_studioAudioPlayer) { try { _studioAudioPlayer.pause(); } catch {} _studioAudioPlayer = null; }
    const token = localStorage.getItem('gcm_admin_token') || '';
    const res = await fetch('/api/admin/gcm-ai/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { 'Authorization': `Bearer ${token}` } : {}) },
      body: JSON.stringify({ text: clean, lang: lang || 'te' })
    });
    if (!res.ok) throw new Error('TTS HTTP ' + res.status);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    _studioAudioPlayer = audio;
    audio.onended = () => { URL.revokeObjectURL(url); if (typeof onDone === 'function') onDone(); };
    audio.onerror = () => { URL.revokeObjectURL(url); if (typeof onDone === 'function') onDone(); };
    await audio.play();
  } catch (err) {
    console.warn('Studio TTS playback failed:', err);
    if (typeof onDone === 'function') onDone();
  }
}

let practiceSilenceTimer = null;

function setPracticeVoiceButtons(active) {
  const startBtn = document.getElementById('practice-start-btn');
  const stopBtn = document.getElementById('practice-stop-btn');
  if (startBtn) {
    startBtn.disabled = active;
    startBtn.style.opacity = active ? '0.5' : '1';
  }
  if (stopBtn) {
    stopBtn.disabled = !active;
    stopBtn.style.opacity = active ? '1' : '0.5';
  }
}

function stopPracticeVoiceInput(autoSend = false) {
  practiceVoiceActive = false;
  if (practiceVoiceTimer) { clearInterval(practiceVoiceTimer); practiceVoiceTimer = null; }
  if (practiceSilenceTimer) { clearTimeout(practiceSilenceTimer); practiceSilenceTimer = null; }
  if (practiceVoiceRec) {
    try { practiceVoiceRec.stop(); } catch (e) {}
  }
  setPracticeVoiceButtons(false);
  const statusEl = document.getElementById('practice-voice-status');
  if (statusEl) statusEl.style.display = 'none';
  const inp = document.getElementById('practice-input');
  if (autoSend && inp && inp.value.trim()) {
    sendPracticeTurn();
  }
}

function startPracticeVoiceInput() {
  if (practiceVoiceActive) return;
  const statusEl = document.getElementById('practice-voice-status');
  const inp = document.getElementById('practice-input');
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return alert('Continuous voice mic works in Google Chrome / Edge.');

  practiceVoiceRec = new SR();
  const lang = document.getElementById('practice-lang')?.value || 'te';
  practiceVoiceRec.lang = lang === 'te' ? 'te-IN' : (lang === 'hi' ? 'hi-IN' : (lang === 'ta' ? 'ta-IN' : (lang === 'kn' ? 'kn-IN' : 'en-IN')));
  practiceVoiceRec.continuous = true;
  practiceVoiceRec.interimResults = true;
  practiceFinalTranscript = '';
  practiceVoiceSeconds = 0;
  practiceVoiceActive = true;
  setPracticeVoiceButtons(true);

  if (statusEl) {
    statusEl.style.display = 'block';
    statusEl.textContent = '🔴 Listening (00:00) — Speak naturally; click Stop to review or Send Turn (auto-sends after 2.5s pause if enabled)...';
  }
  practiceVoiceTimer = setInterval(() => {
    practiceVoiceSeconds++;
    const mm = String(Math.floor(practiceVoiceSeconds / 60)).padStart(2, '0');
    const ss = String(practiceVoiceSeconds % 60).padStart(2, '0');
    if (statusEl) statusEl.textContent = `🔴 Listening (${mm}:${ss}) — Click Stop to review or Send Turn...`;
  }, 1000);

  practiceVoiceRec.onresult = (ev) => {
    let interim = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const t = ev.results[i][0].transcript;
      if (ev.results[i].isFinal) practiceFinalTranscript += t + ' ';
      else interim += t;
    }
    const combined = (practiceFinalTranscript + interim).trim();
    if (inp) inp.value = combined;

    if (practiceSilenceTimer) clearTimeout(practiceSilenceTimer);
    const autoEnabled = document.getElementById('practice-auto-silence')?.checked;
    if (autoEnabled && combined.length > 0) {
      practiceSilenceTimer = setTimeout(() => {
        if (practiceVoiceActive) stopPracticeVoiceInput(true);
      }, 2500);
    }
  };
  practiceVoiceRec.onerror = () => {
    if (practiceVoiceActive) stopPracticeVoiceInput(false);
  };
  practiceVoiceRec.start();
}

function togglePracticeVoiceInput() {
  if (practiceVoiceActive) stopPracticeVoiceInput(true);
  else startPracticeVoiceInput();
}

function teachFromPractice(customerMsg, aiReply) {
  const pill = document.querySelector('#tab-gcm-ai-studio .studio-tab-btn:nth-child(2)');
  switchGcmAiSubtab('lessons', pill);
  const titleEl = document.getElementById('lesson-title');
  const txtEl = document.getElementById('lesson-transcript');
  if (titleEl) titleEl.value = `Correction for: ${customerMsg.slice(0, 40)}`;
  if (txtEl) txtEl.value = `Customer: "${customerMsg}" | Previous AI: "${aiReply}" | Owner Correction: `;
  txtEl?.focus();
}


let _cachedNegRates = [];
let _activeNegCategory = 'ALL';

function filterNegotiationRates(cat) {
  _activeNegCategory = cat;
  renderNegotiationRatesTargets();
}

function renderNegotiationRatesTargets() {
  const targets = [
    document.getElementById('customer-rates-master-table'),
    document.getElementById('gcm-ai-negotiation-rates-list'),
  ].filter(Boolean);
  if (targets.length === 0) return;

  const cats = ['ALL', ...Array.from(new Set(_cachedNegRates.map(r => r.category)))];
  const filtered = _activeNegCategory === 'ALL'
    ? _cachedNegRates
    : _cachedNegRates.filter(r => r.category === _activeNegCategory);

  const filterBarHtml = `
    <div class="rates-filter-bar">
      ${cats.map(c => {
        const cnt = c === 'ALL' ? _cachedNegRates.length : _cachedNegRates.filter(r => r.category === c).length;
        return `<button class="rates-filter-pill ${c === _activeNegCategory ? 'active' : ''}" onclick="filterNegotiationRates(${JSON.stringify(c)})">${escapeHtml(c === 'ALL' ? 'All Rates' : c)} (${cnt})</button>`;
      }).join('')}
    </div>`;

  const renderTable = (pfx) => filterBarHtml + `
    <table class="custom-table" style="width:100%;">
      <thead>
        <tr>
          <th>Category, Product &amp; Specs</th>
          <th>Warranty</th>
          <th>Max Rate (₹)</th>
          <th>Min Rate (₹)</th>
          <th>Bulk SFT</th>
          <th>Bulk Rate (₹)</th>
          <th>Action</th>
        </tr>
      </thead>
      <tbody>
        ${filtered.map(row => `
          <tr>
            <td>
              <span class="badge badge-blue" style="font-size:12px; margin-bottom:6px; display:inline-block;">${escapeHtml(row.category)}</span><br>
              <strong style="font-size:15px; color:#0f172a;">${escapeHtml(row.product_name)}</strong>
              <div style="font-size:13px; color:#475569; margin-top:4px;">${escapeHtml(row.thickness)} &bull; ${escapeHtml(row.mesh_gap)} (${escapeHtml(row.unit)}) &mdash; ${escapeHtml(row.notes || '')}</div>
            </td>
            <td><span class="badge ${row.warranty_years > 0 ? 'badge-green' : 'badge-amber'}" style="font-size:12.5px;">${row.warranty_years > 0 ? row.warranty_years + ' Years' : 'No Warranty'}</span></td>
            <td><input id="${pfx}-max-${row.id}" type="number" step="0.5" class="form-control" style="width:110px; font-weight:700;" value="${row.max_rate_inr}"></td>
            <td><input id="${pfx}-min-${row.id}" type="number" step="0.5" class="form-control" style="width:110px; font-weight:700;" value="${row.min_rate_inr}"></td>
            <td><input id="${pfx}-bth-${row.id}" type="number" class="form-control" style="width:105px;" value="${row.bulk_sft_threshold}"></td>
            <td><input id="${pfx}-brl-${row.id}" type="number" step="0.5" class="form-control" style="width:110px; font-weight:700;" value="${row.bulk_rate_inr}"></td>
            <td><button class="btn btn-green" onclick="saveNegotiationRate(${row.id}, '${pfx}')"><i class="fas fa-save"></i> Save</button></td>
          </tr>
        `).join('')}
      </tbody>
    </table>`;
  targets.forEach((el, idx) => { el.innerHTML = renderTable('nr' + idx); });
}

async function loadNegotiationRatesTable() {
  const targets = [
    document.getElementById('customer-rates-master-table'),
    document.getElementById('gcm-ai-negotiation-rates-list'),
  ].filter(Boolean);
  if (targets.length === 0) return;
  try {
    const r = await fetch('/api/admin/gcm-ai/negotiation-rates');
    const d = await r.json();
    if (!d.success || !Array.isArray(d.rates)) {
      targets.forEach(el => { el.innerHTML = '<div style="color:#64748b;">Could not load negotiation rates.</div>'; });
      return;
    }
    _cachedNegRates = d.rates;
    const badge = document.getElementById('rates-count-badge');
    if (badge) badge.textContent = String(d.rates.length);
    renderNegotiationRatesTargets();
  } catch (e) {
    targets.forEach(el => { el.innerHTML = '<div style="color:#ef4444;">Failed to load rates.</div>'; });
  }
}

async function saveNegotiationRate(id, pfx = 'nr0') {
  const max_rate_inr = Number(document.getElementById(`${pfx}-max-${id}`)?.value);
  const min_rate_inr = Number(document.getElementById(`${pfx}-min-${id}`)?.value);
  const bulk_sft_threshold = Number(document.getElementById(`${pfx}-bth-${id}`)?.value);
  const bulk_rate_inr = Number(document.getElementById(`${pfx}-brl-${id}`)?.value);
  const r = await fetch(`/api/admin/gcm-ai/negotiation-rates/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ max_rate_inr, min_rate_inr, bulk_sft_threshold, bulk_rate_inr })
  });
  const d = await r.json();
  if (d.success) {
    loadNegotiationRatesTable();
    alert('Rate updated! All AI Voice Calls & Chat will use the new rate immediately.');
  } else {
    alert(d.error || 'Update failed');
  }
}

// ── Face-to-Face AI Coaching Studio (Continuous Dictation -> Draft Review -> Save) ──
let _coachHistory = [];
let _coachRec = null;
let _coachDictating = false;
let _coachTtsEnabled = true;
let _coachBusy = false;

function setCoachVoiceStatus(text, bg = '#eff6ff', fg = '#1d4ed8') {
  const el = document.getElementById('coach-voice-status');
  if (!el) return;
  el.textContent = text;
  el.style.background = bg;
  el.style.color = fg;
}

function setCoachLiveTranscript(text) {
  const el = document.getElementById('coach-live-transcript');
  if (!el) return;
  if (!text) {
    el.style.display = 'none';
    el.textContent = '';
  } else {
    el.style.display = 'block';
    el.textContent = 'Hearing: ' + text;
  }
}

function toggleCoachTts() {
  _coachTtsEnabled = !_coachTtsEnabled;
  if (!_coachTtsEnabled && window.speechSynthesis) window.speechSynthesis.cancel();
  const btn = document.getElementById('coach-tts-toggle-btn');
  if (btn) {
    btn.innerHTML = _coachTtsEnabled
      ? '<i class="fas fa-volume-up"></i> Read Replies: ON'
      : '<i class="fas fa-volume-mute"></i> Read Replies: OFF';
  }
}

let _coachAudioEl = null;
let _coachSpeakToken = 0;
let _coachAudioResolve = null;
let _lastCoachReplyText = '';
let _coachAudioPaused = false;
let _coachRecPaused = false;

function setPlayControlsVisible(active, paused = false) {
  const pBtn = document.getElementById('coach-play-pause-btn');
  const sBtn = document.getElementById('coach-play-stop-btn');
  if (pBtn) {
    pBtn.style.display = 'inline-flex';
    pBtn.disabled = !active;
    pBtn.style.opacity = active ? '1' : '0.55';
    pBtn.innerHTML = paused ? '<i class="fas fa-play"></i> Resume Voice' : '<i class="fas fa-pause"></i> Pause Voice';
  }
  if (sBtn) {
    sBtn.style.display = 'inline-flex';
    sBtn.disabled = !active;
    sBtn.style.opacity = active ? '1' : '0.55';
  }
}

function toggleCoachPlayPause() {
  if (!_coachAudioEl) return;
  if (_coachAudioEl.paused) {
    _coachAudioPaused = false;
    _coachAudioEl.play();
    setPlayControlsVisible(true, false);
    setCoachVoiceStatus('Lalitha Speaking...', '#ecfdf5', '#047857');
  } else {
    _coachAudioPaused = true;
    _coachAudioEl.pause();
    setPlayControlsVisible(true, true);
    setCoachVoiceStatus('Voice Paused', '#fffbeb', '#b45309');
  }
}

function confirmClearCoachInput() {
  const inp = document.getElementById('coach-chat-input');
  if (!inp || !inp.value.trim()) return;
  if (inp.value.trim().length > 20) {
    if (!confirm('Clear the text in the training box?')) return;
    if (!confirm('Confirm again: permanently clear this training text?')) return;
  }
  inp.value = '';
}

function splitTextIntoVoiceChunks(text, maxLen = 1100) {
  const sentences = String(text || '').split(/(?<=[.!?\n|])\s+/);
  const chunks = [];
  let cur = '';
  for (const s of sentences) {
    if (!s) continue;
    if ((cur + ' ' + s).trim().length > maxLen) {
      if (cur.trim()) chunks.push(cur.trim());
      if (s.length > maxLen) {
        for (let k = 0; k < s.length; k += maxLen) chunks.push(s.slice(k, k + maxLen));
        cur = '';
      } else {
        cur = s;
      }
    } else {
      cur = (cur ? cur + ' ' : '') + s;
    }
  }
  if (cur.trim()) chunks.push(cur.trim());
  return chunks;
}

function stopCoachAudio() {
  _coachSpeakToken += 1;
  _coachAudioPaused = false;
  if (_coachAudioEl) {
    try { _coachAudioEl.pause(); _coachAudioEl.currentTime = 0; } catch {}
  }
  if (_coachAudioResolve) {
    const fn = _coachAudioResolve;
    _coachAudioResolve = null;
    fn();
  }
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  setPlayControlsVisible(false);
  setCoachVoiceStatus('Ready');
}

function unlockCoachAudio() {
  if (!_coachAudioEl) _coachAudioEl = new Audio();
  try {
    // Tiny silent WAV unlock during user gesture so Chrome never blocks delayed playback
    _coachAudioEl.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
    _coachAudioEl.play().catch(() => {});
  } catch {}
}

async function fetchAoedeBlob(chunkText) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch('/api/admin/gcm-ai/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: chunkText, voice: 'Aoede' }),
    });
    if (r.ok) return await r.blob();
    await new Promise((res) => setTimeout(res, 500));
  }
  throw new Error('TTS unavailable');
}

async function speakCoachReply(text) {
  const clean = String(text || '').replace(/[*_#`]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!_coachTtsEnabled || !clean) return;
  stopCoachAudio();
  const myToken = _coachSpeakToken;
  const chunks = splitTextIntoVoiceChunks(clean, 1100);
  if (!chunks.length) return;

  try {
    let nextPromise = fetchAoedeBlob(chunks[0]);
    for (let i = 0; i < chunks.length; i++) {
      if (myToken !== _coachSpeakToken || !_coachTtsEnabled) return;
      setCoachVoiceStatus(`Lalitha Speaking (${i + 1}/${chunks.length})...`, '#ecfdf5', '#047857');
      const blob = await nextPromise;
      if (myToken !== _coachSpeakToken || !_coachTtsEnabled) return;
      if (i + 1 < chunks.length) nextPromise = fetchAoedeBlob(chunks[i + 1]);
      const url = URL.createObjectURL(blob);
      setPlayControlsVisible(true, false);
      await new Promise((resolve) => {
        _coachAudioResolve = resolve;
        if (!_coachAudioEl) _coachAudioEl = new Audio();
        _coachAudioEl.src = url;
        _coachAudioEl.onended = () => { _coachAudioResolve = null; URL.revokeObjectURL(url); resolve(); };
        _coachAudioEl.onerror = () => { _coachAudioResolve = null; URL.revokeObjectURL(url); resolve(); };
        _coachAudioEl.play().catch(() => resolve());
      });
    }
    if (myToken === _coachSpeakToken) {
      setPlayControlsVisible(false);
      setCoachVoiceStatus('Ready');
    }
    return;
  } catch {}

  if (myToken !== _coachSpeakToken) return;
  setPlayControlsVisible(false);
  setCoachVoiceStatus('Tap Play to Retry Aoede', '#fffbeb', '#b45309');
}

function appendCoachMsg(role, html) {
  const box = document.getElementById('coach-chat-messages');
  if (!box) return;
  const div = document.createElement('div');
  const isOwner = role === 'user';
  div.style.cssText = isOwner
    ? 'background:#4f46e5; color:#ffffff; padding:10px 14px; border-radius:10px; align-self:flex-end; max-width:85%;'
    : 'background:#eef2ff; color:#1e293b; padding:10px 14px; border-radius:10px; align-self:flex-start; max-width:85%;';
  div.innerHTML = html;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

async function sendCoachChat() {
  if (_coachDictating) toggleCoachDictation();
  const inp = document.getElementById('coach-chat-input');
  const msg = (inp?.value || '').trim();
  if (!msg || _coachBusy) return;
  _coachBusy = true;
  setCoachLiveTranscript('');
  setCoachVoiceStatus('AI Studying...', '#fffbeb', '#b45309');
  appendCoachMsg('user', `<strong>Owner:</strong> ${escapeHtml(msg).replace(/\n/g, '<br>')}`);
  try {
    const r = await fetch('/api/admin/gcm-ai/coach-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: msg, history: _coachHistory }),
    });
    const d = await r.json();
    if (!d.success) {
      appendCoachMsg('model', `<strong>Error:</strong> ${escapeHtml(d.error || 'Failed')}`);
      setCoachVoiceStatus('Ready');
      _coachBusy = false;
      return;
    }
    if (inp) inp.value = '';
    _coachHistory.push({ role: 'user', text: msg }, { role: 'model', text: d.reply });
    let extra = '';
    if (d.suggested_lesson) {
      const uid = 'draft_' + Date.now();
      extra = `<div style="margin-top:10px; padding:10px 12px; background:#ffffff; border:1px solid #c7d2fe; border-radius:10px;">
        <div style="font-size:12px; color:${d.is_final ? '#047857' : '#b45309'}; font-weight:700; margin-bottom:6px;">
          ${d.is_final ? '✅ Final Draft Ready to Save' : '📝 Draft in Progress (Answer doubts above first, or save early)'}
        </div>
        <input id="${uid}_t" class="form-control" style="margin-bottom:6px; font-weight:600;" value="${escapeHtml(d.suggested_lesson.title)}">
        <textarea id="${uid}_r" class="form-control" rows="3" style="margin-bottom:8px;">${escapeHtml(d.suggested_lesson.rule_text)}</textarea>
        <button class="btn btn-sm ${d.is_final ? 'btn-green' : 'btn-secondary'}" style="${d.is_final ? '' : 'background:#fef3c7; color:#92400e; border-color:#f59e0b;'}" onclick="approveCoachDraft('${uid}', this)">
          <i class="fas fa-check"></i> ${d.is_final ? 'Approve &amp; Save Final Rule to Live AI' : 'Save Draft Early'}
        </button>
      </div>`;
    }
    const listenId = 'listen_' + Date.now();
    _lastCoachReplyText = d.reply;
    window['__replyText_' + listenId] = d.reply;
    const plb = document.getElementById('coach-play-latest-btn'); if (plb) plb.style.display = 'inline-flex';
    const listenBtn = `<button type="button" class="btn btn-sm btn-reopen-topic" style="margin-left:8px; padding:2px 8px; font-size:11px;" onclick="unlockCoachAudio(); speakCoachReply(window['__replyText_${listenId}'])"><i class="fas fa-volume-up"></i> Listen</button>`;
    appendCoachMsg('model', `<strong>Lalitha (GCM Coach):</strong> ${listenBtn}<br>${escapeHtml(d.reply).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>')}${extra}`);
    _coachBusy = false;
    setCoachVoiceStatus('Ready');
    speakCoachReply(d.reply);
  } catch (e) {
    _coachBusy = false;
    setCoachVoiceStatus('Ready');
    appendCoachMsg('model', `<strong>Error:</strong> ${escapeHtml(e.message)}`);
  }
}

async function approveCoachDraft(uid, btn) {
  const title = document.getElementById(uid + '_t')?.value?.trim() || 'Owner Rule';
  const ruleText = document.getElementById(uid + '_r')?.value?.trim() || '';
  if (!ruleText) return;
  if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
  const r = await fetch('/api/admin/gcm-ai/lessons', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, author: 'Owner', language: 'te', corrected_transcript: ruleText }),
  });
  const d = await r.json();
  if (d.success && d.lesson?.id) {
    await fetch(`/api/admin/gcm-ai/lessons/${encodeURIComponent(d.lesson.id)}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'approved', reviewed_by: 'Owner' }),
    });
    if (btn) { btn.textContent = 'Saved & Archived!'; }
    await fetch('/api/admin/gcm-ai/coach-logs/archive', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic_title: title }),
    });
    _coachHistory = [];
    const box = document.getElementById('coach-chat-messages');
    if (box) {
      box.innerHTML = '<div style="background:#ecfdf5; color:#047857; padding:10px 14px; border-radius:10px;"><strong>✅ Saved &amp; Moved to Archive!</strong> Ready for your next training topic.</div>';
    }
    loadCoachChatHistory();
    loadGcmAiStudio();
  } else if (btn) {
    btn.disabled = false;
    btn.textContent = 'Retry Save';
  }
}

let _coachMediaRec = null;
let _coachAudioChunks = [];
let _coachRecTimer = null;
let _coachRecSeconds = 0;
let _lastFailedAudio = null;
const MAX_DICTATION_SEC = 180;
const VAULT_KEY = 'gcm_pending_audio_vault_v1';

function saveAudioVault(base64, mimeType) {
  _lastFailedAudio = { base64, mimeType };
  try { localStorage.setItem(VAULT_KEY, JSON.stringify(_lastFailedAudio)); } catch {}
}

function clearAudioVault(requireConfirm = false) {
  if (requireConfirm) {
    if (!confirm('Are you sure you want to delete your saved voice recording?')) return false;
    if (!confirm('Second confirmation: Permanently delete this saved audio?')) return false;
  }
  _lastFailedAudio = null;
  try { localStorage.removeItem(VAULT_KEY); } catch {}
  setCoachLiveTranscript('');
  setCoachVoiceStatus('Ready');
  return true;
}

function formatTimerSec(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

async function transcribeCoachBlob(base64, mimeType) {
  saveAudioVault(base64, mimeType); // ALWAYS persist before sending!
  setCoachLiveTranscript('Transcribing your saved voice note...');
  setCoachVoiceStatus('Transcribing...', '#fffbeb', '#b45309');
  try {
    const lang = document.getElementById('coach-voice-lang')?.value || 'te-IN';
    const r = await fetch('/api/admin/gcm-ai/transcribe-audio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64: base64, mimeType, languageHint: lang }),
    });
    const d = await r.json();
    const inp = document.getElementById('coach-chat-input');
    if (d.success && d.transcript && inp) {
      inp.value = (inp.value ? inp.value.trimEnd() + ' ' : '') + d.transcript.trim();
      clearAudioVault(false); // Only clear vault AFTER text is safely inside box!
    } else {
      showTranscribeRetryBanner(d.error || 'Temporary server spike. Your audio is safely vaulted.');
    }
  } catch (e) {
    showTranscribeRetryBanner('Network error: ' + e.message + '. Your audio is safely vaulted.');
  }
}

function showTranscribeRetryBanner(errMsg) {
  const el = document.getElementById('coach-live-transcript');
  if (!el) return;
  el.style.display = 'block';
  el.innerHTML = `<span style="color:#b91c1c; font-weight:700;">${escapeHtml(errMsg)}</span>
    <button type="button" class="btn btn-sm btn-primary" style="margin-left:10px;" onclick="retryLastCoachAudio()">
      <i class="fas fa-redo"></i> Retry Transcribe
    </button>
    <button type="button" class="btn btn-sm btn-danger" style="margin-left:6px;" onclick="clearAudioVault(true)">
      <i class="fas fa-trash"></i> Delete Audio
    </button>`;
  setCoachVoiceStatus('Audio Vaulted (Safe)', '#fef2f2', '#b91c1c');
}

async function retryLastCoachAudio() {
  if (!_lastFailedAudio) {
    try { _lastFailedAudio = JSON.parse(localStorage.getItem(VAULT_KEY) || 'null'); } catch {}
  }
  if (!_lastFailedAudio) return;
  await transcribeCoachBlob(_lastFailedAudio.base64, _lastFailedAudio.mimeType);
}

function toggleCoachRecPause() {
  if (!_coachMediaRec) return;
  const pBtn = document.getElementById('coach-rec-pause-btn');
  if (_coachMediaRec.state === 'recording') {
    _coachMediaRec.pause();
    _coachRecPaused = true;
    if (pBtn) pBtn.innerHTML = '<i class="fas fa-play"></i> Resume Rec';
    setCoachVoiceStatus(`Paused (${formatTimerSec(_coachRecSeconds)})`, '#fffbeb', '#b45309');
  } else if (_coachMediaRec.state === 'paused') {
    _coachMediaRec.resume();
    _coachRecPaused = false;
    if (pBtn) pBtn.innerHTML = '<i class="fas fa-pause"></i> Pause Rec';
    setCoachVoiceStatus(`Recording ${formatTimerSec(_coachRecSeconds)} / 03:00`, '#fef2f2', '#b91c1c');
  }
}

async function startDictationSession() {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    _coachDictating = false;
    setCoachLiveTranscript('Microphone recording not supported in this browser.');
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    _coachAudioChunks = [];
    _coachRecPaused = false;
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : (MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4');
    _coachMediaRec = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 });
    _coachRecSeconds = 0;
    const pBtn = document.getElementById('coach-rec-pause-btn');
    if (pBtn) { pBtn.style.display = 'inline-flex'; pBtn.innerHTML = '<i class="fas fa-pause"></i> Pause Rec'; }
    setCoachVoiceStatus('Recording 00:00 / 03:00', '#fef2f2', '#b91c1c');
    setCoachLiveTranscript('Recording continuously (Pause/Resume anytime)...');
    _coachRecTimer = setInterval(() => {
      if (_coachRecPaused) return;
      _coachRecSeconds += 1;
      setCoachVoiceStatus(`Recording ${formatTimerSec(_coachRecSeconds)} / 03:00`, '#fef2f2', '#b91c1c');
      if (_coachRecSeconds >= MAX_DICTATION_SEC && _coachDictating) {
        toggleCoachDictation();
      }
    }, 1000);
    _coachMediaRec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) _coachAudioChunks.push(ev.data);
    };
    _coachMediaRec.onstop = async () => {
      clearInterval(_coachRecTimer);
      if (pBtn) pBtn.style.display = 'none';
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(_coachAudioChunks, { type: mimeType.split(';')[0] });
      if (!blob || blob.size < 256) { setCoachLiveTranscript(''); setCoachVoiceStatus('Ready'); return; }
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result || '').split(',')[1] || '');
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      await transcribeCoachBlob(base64, mimeType.split(';')[0]);
    };
    _coachMediaRec.start(1000);
  } catch (err) {
    _coachDictating = false;
    const btn = document.getElementById('coach-dictate-btn');
    if (btn) {
      btn.style.background = '#059669';
      btn.style.borderColor = '#059669';
      btn.innerHTML = '<i class="fas fa-microphone"></i> Start Dictating Training';
    }
    setCoachLiveTranscript('Microphone permission denied: ' + err.message);
  }
}

function toggleCoachDictation() {
  const btn = document.getElementById('coach-dictate-btn');
  _coachDictating = !_coachDictating;
  if (_coachDictating) {
    stopCoachAudio();
    if (btn) {
      btn.style.background = '#dc2626';
      btn.style.borderColor = '#dc2626';
      btn.innerHTML = '<i class="fas fa-stop"></i> Done Speaking (Append)';
    }
    setCoachLiveTranscript('Requesting microphone permission...');
    startDictationSession();
  } else {
    if (btn) {
      btn.style.background = '#059669';
      btn.style.borderColor = '#059669';
      btn.innerHTML = '<i class="fas fa-microphone"></i> Start Dictating Training';
    }
    if (_coachMediaRec && _coachMediaRec.state !== 'inactive') {
      _coachMediaRec.stop();
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  setTimeout(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(VAULT_KEY) || 'null');
      if (saved && saved.base64) {
        _lastFailedAudio = saved;
        showTranscribeRetryBanner('Recovered unsent voice recording from last session!');
      }
    } catch {}
  }, 900);
});

// ── Call Timeline + Latency Gap & Error Inspector ────────────────────────────
async function inspectCallAuditTimeline(sessionId) {
  const card = document.getElementById('gcm-ai-audit-timeline-card');
  const box = document.getElementById('gcm-ai-audit-timeline');
  if (!card || !box) return;
  card.style.display = 'block';
  box.innerHTML = 'Loading call timeline...';
  card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  try {
    const r = await fetch(`/api/admin/gcm-ai/call-audits/${encodeURIComponent(sessionId)}`);
    const d = await r.json();
    if (!d.success) {
      box.innerHTML = `<div style="color:#ef4444;">${escapeHtml(d.error || 'Failed to load')}</div>`;
      return;
    }
    const turns = d.turns || [];
    const hasAudio = String(d.session?.source_audio_sha256 || '').endsWith('.wav');
    const audioHtml = hasAudio
      ? `<div style="margin-bottom:12px;"><audio controls style="width:100%;" src="/api/admin/gcm-ai/call-audits/${encodeURIComponent(sessionId)}/audio"></audio></div>`
      : '';
    const diag = d.audioDiagnostics;
    let diagHtml = '';
    if (diag) {
      const fmtDur = (sec) => {
        const s = Math.round(sec || 0);
        return `${Math.floor(s / 60)}m ${s % 60}s (${sec}s)`;
      };
      const issuesHtml = (diag.detected_issues || []).length
        ? diag.detected_issues.map((iss) => `<span class="badge badge-danger" style="margin-right:6px; margin-bottom:4px; display:inline-block;">${escapeHtml(iss)}</span>`).join('')
        : `<span class="badge badge-success">✅ No Major Silence/Loop Errors</span>`;
      const gapRows = (diag.gaps || []).slice(0, 20).map((g) => {
        const sevColor = g.duration_s >= 5 ? '#ef4444' : g.duration_s >= 3.5 ? '#f59e0b' : '#64748b';
        return `<tr>
          <td style="padding:4px 8px; font-family:monospace;">${g.start_s}s → ${g.end_s}s</td>
          <td style="padding:4px 8px; font-weight:700; color:${sevColor};">${g.duration_s}s</td>
          <td style="padding:4px 8px; font-size:12px;">${escapeHtml(g.reason)}</td>
          <td style="padding:4px 8px; font-size:12px; color:#475569;">${escapeHtml(g.nearest_turn)}</td>
        </tr>`;
      }).join('');
      diagHtml = `<div style="margin-bottom:14px; padding:12px; border-radius:10px; background:#fff7ed; border:1px solid #fed7aa;">
        <div style="font-weight:700; color:#9a3412; margin-bottom:6px;">📊 Auto Audio Gap & Error Audit</div>
        <div style="display:flex; flex-wrap:wrap; gap:12px; font-size:13px; margin-bottom:8px; color:#1e293b;">
          <span>⏱️ <strong>Total:</strong> ${fmtDur(diag.duration_s)}</span>
          <span>🗣️ <strong>Speech:</strong> ${diag.speech_s}s (${diag.speech_pct}%)</span>
          <span>🤫 <strong>Silence:</strong> ${diag.silence_s}s (${diag.silence_pct}%)</span>
          <span>📉 <strong>Gaps ≥1.5s:</strong> ${diag.gaps_count} (Avg ${diag.avg_gap_s}s / Max ${diag.max_gap_s}s)</span>
        </div>
        <div style="margin-bottom:8px;">${issuesHtml}</div>
        ${gapRows ? `<details ${diag.long_gaps_count > 0 ? 'open' : ''}><summary style="cursor:pointer; font-size:12px; font-weight:600; color:#9a3412;">View Top Silence Gaps & Root Causes (${diag.gaps.length})</summary>
          <div style="max-height:220px; overflow:auto; margin-top:6px; background:#ffffff; border-radius:6px; border:1px solid #fed7aa;">
            <table style="width:100%; border-collapse:collapse; font-size:12px;">
              <thead><tr style="background:#ffedd5; text-align:left;"><th style="padding:4px 8px;">Time</th><th style="padding:4px 8px;">Gap</th><th style="padding:4px 8px;">Root Cause</th><th style="padding:4px 8px;">Context Turn</th></tr></thead>
              <tbody>${gapRows}</tbody>
            </table>
          </div>
        </details>` : ''}
      </div>`;
    }
    const fmt = (ms) => {
      const s = Math.max(0, Math.round((ms || 0) / 1000));
      return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    };
    const rowsHtml = turns.map((t, i) => {
      const prev = i > 0 ? turns[i - 1] : null;
      const gapS = prev ? (t.start_ms - prev.start_ms) / 1000 : 0;
      const isMissed = prev && prev.channel === 'customer' && t.channel === 'customer';
      let badge = '';
      if (isMissed) badge += `<span class="badge badge-danger" style="margin-left:6px;">❌ Missed Reply</span>`;
      if (t.channel === 'agent' && gapS > 8) badge += `<span class="badge badge-danger" style="margin-left:6px;">🚨 Gap Error +${gapS.toFixed(1)}s</span>`;
      else if (t.channel === 'agent' && gapS > 3.5) badge += `<span class="badge badge-amber" style="margin-left:6px;">⚠️ Slow +${gapS.toFixed(1)}s</span>`;
      const bg = t.channel === 'customer' ? '#f8fafc' : '#eef2ff';
      const border = isMissed || (t.channel === 'agent' && gapS > 8) ? '#ef4444' : '#cbd5e1';
      return `<div style="padding:8px 12px; margin-bottom:6px; border-radius:8px; background:${bg}; border-left:4px solid ${border};">
        <div style="font-size:12px; color:#475569;"><strong>${t.channel === 'customer' ? 'Customer' : 'AI Agent'}</strong> &bull; ${fmt(t.start_ms)} ${badge}</div>
        <div style="margin-top:2px; color:#0f172a;">${escapeHtml(t.transcript)}</div>
      </div>`;
    }).join('');
    box.innerHTML = `${audioHtml}${diagHtml}<div>${rowsHtml || 'No turns recorded.'}</div>`;
  } catch (e) {
    box.innerHTML = `<div style="color:#ef4444;">${escapeHtml(e.message)}</div>`;
  }
}

// ── Multi-Device Real-Time Owner Approval Notifications (Laptop + Phones) ─────
(function initLiveApprovalStream() {
  if (typeof window === 'undefined') return;
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/admin/sw.js').catch(() => {});
  }
  if ('Notification' in window && Notification.permission === 'default') {
    document.addEventListener('click', () => { Notification.requestPermission().catch(() => {}); }, { once: true });
  }

  let modal = document.getElementById('live-owner-approval-toast');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'live-owner-approval-toast';
    modal.style.cssText = 'display:none; position:fixed; bottom:20px; right:20px; z-index:99999; width:380px; max-width:92vw; background:#ffffff; border:2px solid #4f46e5; border-radius:16px; padding:16px; box-shadow:0 20px 50px rgba(15,23,42,0.28);';
    document.body.appendChild(modal);
  }

  window.decideLiveApproval = async function(id, decision) {
    const rateInp = document.getElementById(`apr-rate-${id}`);
    const approved_rate = rateInp && rateInp.value ? Number(rateInp.value) : null;
    const device_id = /Mobi|Android/i.test(navigator.userAgent) ? 'owner-mobile' : 'owner-laptop';
    const r = await fetch(`/api/admin/gcm-ai/approvals/${encodeURIComponent(id)}/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, approved_rate, device_id }),
    });
    const d = await r.json();
    if (d.success) {
      modal.style.display = 'none';
      if (typeof loadApprovalsQueue === 'function') loadApprovalsQueue();
    }
  };

  function showApprovalPopup(item) {
    modal.style.display = 'block';
    modal.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <span style="font-weight:800; color:#4338ca; font-size:15px;"><i class="fas fa-bell"></i> Live Approval Needed</span>
        <button onclick="this.closest('#live-owner-approval-toast').style.display='none'" style="border:none; background:none; font-size:16px; cursor:pointer;">&times;</button>
      </div>
      <div style="font-size:13px; color:#0f172a; margin-bottom:8px;"><strong>${escapeHtml(item.customer_name || 'Voice Caller')}</strong> (${escapeHtml(item.phone || '')})</div>
      <div style="font-size:12.5px; color:#334155; background:#f8faff; padding:8px; border-radius:8px; margin-bottom:10px;">${escapeHtml(item.reason || '')}</div>
      <div style="display:flex; gap:8px; align-items:center; margin-bottom:10px;">
        <input id="apr-rate-${escapeHtml(item.id)}" type="number" class="form-control" placeholder="Approved ₹/SFT (optional)" style="flex:1;">
      </div>
      <div style="display:flex; gap:8px;">
        <button class="btn btn-green" style="flex:1;" onclick="decideLiveApproval('${escapeHtml(item.id)}','APPROVED')"><i class="fas fa-check"></i> Approve</button>
        <button class="btn btn-danger" style="flex:1;" onclick="decideLiveApproval('${escapeHtml(item.id)}','REJECTED')"><i class="fas fa-times"></i> Reject</button>
      </div>`;
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('ChatGCM Owner Approval Needed', { body: item.reason || 'Customer requested special discount on live call' });
    }
  }

  try {
    const es = new EventSource('/api/admin/gcm-ai/approvals/stream');
    es.addEventListener('new_approval', (ev) => {
      try { showApprovalPopup(JSON.parse(ev.data || '{}')); } catch {}
    });
    es.addEventListener('approval_decided', () => {
      modal.style.display = 'none';
    });
  } catch {}
})();


// ── Payment Credit Listener & UTR Verification ─────────────────────────────
async function loadPaymentVerifications() {
  const cBox = document.getElementById('pay-credits-list');
  const vBox = document.getElementById('pay-verifications-list');
  if (!cBox || !vBox) return;
  try {
    const r = await fetch('/api/admin/gcm-ai/payment-verifications');
    const d = await r.json();
    if (!d.success) return;
    const credits = d.credits || [];
    const vers = d.verifications || [];
    cBox.innerHTML = credits.length ? credits.map(c => `
      <div style="padding:10px; border:1px solid #e2e8f0; border-radius:8px; margin-bottom:8px; background:#fff;">
        <div style="display:flex; justify-content:space-between; font-weight:700;">
          <span>${escapeHtml(c.source_app)} • ₹${Number(c.amount_inr || 0).toLocaleString('en-IN')}</span>
          <span style="color:#047857; font-size:12px;">${c.utr ? 'UTR: ' + escapeHtml(c.utr) : 'No UTR'}</span>
        </div>
        <div style="font-size:12px; color:#64748b; margin-top:4px;">${escapeHtml(c.raw_text)}</div>
      </div>
    `).join('') : '<div style="color:#64748b;">No phone bank/UPI notifications synced yet. Enable Notification Access in ChatGCM Android App.</div>';

    vBox.innerHTML = vers.length ? vers.map(v => {
      const ok = v.match_status === 'VERIFIED_CREDITED';
      return `
        <div style="padding:10px; border:1px solid ${ok ? '#a7f3d0' : '#fde68a'}; background:${ok ? '#ecfdf5' : '#fffbeb'}; border-radius:8px; margin-bottom:8px;">
          <div style="display:flex; justify-content:space-between; font-weight:700;">
            <span>${escapeHtml(v.customer_phone || 'Check')} • ₹${Number(v.extracted_amount || 0).toLocaleString('en-IN')}</span>
            <span style="font-size:11px; color:${ok ? '#047857' : '#b45309'};">${escapeHtml(v.match_status)}</span>
          </div>
          <div style="font-size:12px; color:#475569; margin-top:3px;">App: ${escapeHtml(v.payment_app || '-')} • UTR: ${escapeHtml(v.extracted_utr || 'None')}</div>
        </div>
      `;
    }).join('') : '<div style="color:#64748b;">No screenshot checks yet.</div>';
  } catch (e) {
    cBox.textContent = 'Error loading payments: ' + e.message;
  }
}

async function verifyPaymentScreenshotWeb() {
  const phone = document.getElementById('pay-verify-phone')?.value?.trim() || '';
  const utr = document.getElementById('pay-verify-utr')?.value?.trim() || '';
  const amount = Number(document.getElementById('pay-verify-amt')?.value || 0);
  const file = document.getElementById('pay-verify-file')?.files?.[0];
  const out = document.getElementById('pay-verify-result');
  let imageBase64 = '';
  let mimeType = 'image/jpeg';
  if (file) {
    mimeType = file.type || 'image/jpeg';
    imageBase64 = await new Promise((resolve, reject) => {
      const rd = new FileReader();
      rd.onloadend = () => resolve(String(rd.result || '').split(',')[1] || '');
      rd.onerror = reject;
      rd.readAsDataURL(file);
    });
  }
  const r = await fetch('/api/admin/gcm-ai/verify-payment-screenshot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ customer_phone: phone, utr, amount, imageBase64, mimeType }),
  });
  const d = await r.json();
  if (out) {
    out.style.display = 'block';
    const ok = d.match_status === 'VERIFIED_CREDITED';
    out.style.background = ok ? '#ecfdf5' : '#fffbeb';
    out.style.border = ok ? '1px solid #10b981' : '1px solid #f59e0b';
    out.innerHTML = `<strong>${escapeHtml(d.match_status || 'CHECKED')}</strong> — Amount: ₹${d.extracted_amount || 0}, UTR: ${escapeHtml(d.extracted_utr || 'None')}, App: ${escapeHtml(d.payment_app || '-')}`;
  }
  loadPaymentVerifications();
}

document.addEventListener('DOMContentLoaded', () => {
  setTimeout(loadPaymentVerifications, 1200);
});

async function startFreshCoachTopic() {
  await fetch('/api/admin/gcm-ai/coach-logs/archive', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic_title: 'Paused Topic ' + new Date().toLocaleTimeString() }),
  });
  _coachHistory = [];
  const box = document.getElementById('coach-chat-messages');
  if (box) {
    box.innerHTML = '<div style="background:#eef2ff; color:#1e293b; padding:10px 14px; border-radius:10px;"><strong>Lalitha (GCM Coach):</strong> నమస్కారం సార్! కొత్త టాపిక్ కోసం రెడీగా ఉన్నాను — చెప్పండి.</div>';
  }
  loadCoachChatHistory();
}

async function reopenArchivedTopic(topicId, btn) {
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Opening...'; }
  try {
    const r = await fetch('/api/admin/gcm-ai/coach-logs/reopen', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic_id: topicId }),
    });
    const d = await r.json();
    if (d.success) {
      await loadCoachChatHistory();
      document.getElementById('coach-chat-messages')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-undo"></i> Reopen';
    }
  } catch {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-undo"></i> Reopen'; }
  }
}

async function loadCoachChatHistory() {
  try {
    const r = await fetch('/api/admin/gcm-ai/coach-logs');
    const d = await r.json();
    if (!d.success) return;
    const archBox = document.getElementById('coach-saved-topics-archive');
    if (archBox) {
      const arch = d.archived || [];
      const sbBadge = document.getElementById('saved-trainings-badge');
      if (sbBadge) sbBadge.textContent = String(arch.length);
      archBox.innerHTML = arch.length ? arch.map((a, idx) => `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 10px; border:1px solid #e2e8f0; border-radius:8px; margin-bottom:6px; background:#fff;">
          <div>
            <strong>#${idx + 1}. ${escapeHtml(a.topic_title || 'Saved Topic')}</strong>
            <div style="font-size:11px; color:#64748b;">${a.turns} messages • ${escapeHtml(a.archived_at || '')}</div>
          </div>
          <button type="button" class="btn btn-sm btn-reopen-topic" onclick="reopenArchivedTopic('${escapeHtml(a.topic_id)}', this)"><i class="fas fa-undo"></i> Reopen</button>
        </div>
      `).join('') : 'No archived training topics yet. Once you Approve &amp; Save a topic, it moves here cleanly.';
    }
    if (!Array.isArray(d.logs) || d.logs.length === 0) return;
    const box = document.getElementById('coach-chat-messages');
    if (!box) return;
    _coachHistory = [];
    box.innerHTML = '';
    for (const row of d.logs) {
      _coachHistory.push({ role: row.role === 'user' ? 'user' : 'model', text: row.message });
      if (row.role === 'user') {
        appendCoachMsg('user', `<strong>Owner:</strong> ${escapeHtml(row.message).replace(/\n/g, '<br>')}`);
      } else {
        let extra = '';
        if (row.suggested_rule) {
          const uid = 'draft_hist_' + row.id;
          const isFin = /(ఇదే ఫైనల్ డ్రాఫ్ట్|అన్నీ క్లియర్ అయ్యాయి|Approve & Save)/i.test(row.message || '');
          extra = `<div style="margin-top:10px; padding:10px 12px; background:#ffffff; border:1px solid #c7d2fe; border-radius:10px;">
            <div style="font-size:12px; color:${isFin ? '#047857' : '#b45309'}; font-weight:700; margin-bottom:6px;">
              ${isFin ? '✅ Final Draft Ready to Save' : '📝 Draft in Progress (Answer doubts above first, or save early)'}
            </div>
            <input id="${uid}_t" class="form-control" style="margin-bottom:6px; font-weight:600;" value="${escapeHtml(row.suggested_title || 'Owner Rule')}">
            <textarea id="${uid}_r" class="form-control" rows="3" style="margin-bottom:8px;">${escapeHtml(row.suggested_rule)}</textarea>
            <button class="btn btn-sm ${isFin ? 'btn-green' : 'btn-secondary'}" style="${isFin ? '' : 'background:#fef3c7; color:#92400e; border-color:#f59e0b;'}" onclick="approveCoachDraft('${uid}', this)">
              <i class="fas fa-check"></i> ${isFin ? 'Approve &amp; Save Final Rule to Live AI' : 'Save Draft Early'}
            </button>
          </div>`;
        }
        const lid = 'hist_' + row.id;
        _lastCoachReplyText = row.message;
        window['__replyText_' + lid] = row.message;
        const plb = document.getElementById('coach-play-latest-btn'); if (plb) plb.style.display = 'inline-flex';
        const lbtn = `<button type="button" class="btn btn-sm btn-reopen-topic" style="margin-left:8px; padding:2px 8px; font-size:11px;" onclick="unlockCoachAudio(); speakCoachReply(window['__replyText_${lid}'])"><i class="fas fa-volume-up"></i> Listen</button>`;
        appendCoachMsg('model', `<strong>Lalitha (GCM Coach):</strong> ${lbtn}<br>${escapeHtml(row.message).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>')}${extra}`);
      }
    }
  } catch {}
}
document.addEventListener('DOMContentLoaded', () => { setTimeout(loadCoachChatHistory, 800); });


async function loadRegional45Agents() {
  const box = document.getElementById('regional-45-agents-grid');
  if (!box) return;
  try {
    const r = await fetch('/api/admin/gcm-ai/regional-agents');
    const d = await r.json();
    if (!d.success) return;
    const langLabels = { te: 'Telugu (4)', en: 'Indian English (4)', hi: 'Hindi (4)', ta: 'Tamil (4)', kn: 'Kannada (4)', ml: 'Malayalam (4)' };
    const groups = {};
    for (const a of (d.agents || [])) {
      if (!groups[a.language]) groups[a.language] = [];
      groups[a.language].push(a);
    }
    box.innerHTML = Object.entries(groups).map(([lang, list]) => `
      <div style="background:#f8faff; border:1px solid #e2e8f0; border-radius:12px; padding:12px;">
        <div style="font-weight:800; font-size:14px; color:#1e293b; margin-bottom:8px;">${escapeHtml(langLabels[lang] || lang)}</div>
        ${list.map(a => `
          <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 8px; background:#fff; border:1px solid #eef2ff; border-radius:8px; margin-bottom:6px; font-size:12px;">
            <div>
              <strong>${escapeHtml(a.name)}</strong> ${a.is_lead ? '<span style="color:#4f46e5; font-weight:700;">★ Lead</span>' : ''}
              <div style="font-size:11px; color:#64748b;">${escapeHtml(a.gender)} • ${escapeHtml(a.role_mode)}</div>
            </div>
            <span style="font-size:11px; font-weight:700; color:#047857; background:#ecfdf5; padding:2px 8px; border-radius:999px;">${a.calls_handled || 0} calls</span>
          </div>
        `).join('')}
      </div>
    `).join('');
  } catch {}
}
document.addEventListener('DOMContentLoaded', () => { setTimeout(loadRegional45Agents, 1000); });


async function loadIndiaMartConfig() {
  try {
    const r = await fetch('/api/admin/gcm-ai/indiamart/config');
    const d = await r.json();
    if (!d.success) return;
    const c = d.config || {};
    const st = document.getElementById('im-status-desc');
    if (st) st.textContent = 'Status: ' + (c.last_status || 'Standby') + (c.last_sync_at ? ' • Last Sync: ' + c.last_sync_at : '');
    const sEl = document.getElementById('im-auto-sync'); if (sEl) sEl.checked = !!c.auto_sync_enabled;
    const wEl = document.getElementById('im-auto-wa'); if (wEl) wEl.checked = !!c.auto_whatsapp;
    const cEl = document.getElementById('im-auto-call'); if (cEl) cEl.checked = !!c.auto_call;
    const box = document.getElementById('im-leads-box');
    if (box) {
      const rows = d.leads || [];
      box.innerHTML = rows.length ? rows.map(l => `
        <div style="padding:10px; border:1px solid #e2e8f0; border-radius:8px; margin-bottom:8px; background:#fff;">
          <strong>${escapeHtml(l.sender_name || 'Buyer')}</strong> (${escapeHtml(l.sender_mobile)}) • ${escapeHtml(l.sender_city)}
          <div style="font-size:12px; color:#4f46e5;">${escapeHtml(l.product_name || l.subject)}</div>
          <div style="font-size:11px; color:#64748b;">WA: ${escapeHtml(l.whatsapp_status)} • Call: ${escapeHtml(l.call_status)}</div>
        </div>
      `).join('') : 'Standby — no IndiaMART leads pulled yet.';
    }
  } catch {}
}

async function saveIndiaMartConfig() {
  const crm_key = document.getElementById('im-crm-key')?.value?.trim() || '';
  const auto_sync_enabled = !!document.getElementById('im-auto-sync')?.checked;
  const auto_whatsapp = !!document.getElementById('im-auto-wa')?.checked;
  const auto_call = !!document.getElementById('im-auto-call')?.checked;
  const r = await fetch('/api/admin/gcm-ai/indiamart/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ crm_key, auto_sync_enabled, auto_whatsapp, auto_call }),
  });
  const d = await r.json();
  alert(d.success ? ('Saved: ' + d.status) : (d.error || 'Error'));
  loadIndiaMartConfig();
}

async function syncIndiaMartNow() {
  const r = await fetch('/api/admin/gcm-ai/indiamart/sync-now', { method: 'POST' });
  const d = await r.json();
  alert(d.success ? `Pulled ${d.fetched} leads (${d.added} new)` : (d.error || 'Sync skipped'));
  loadIndiaMartConfig();
}
document.addEventListener('DOMContentLoaded', () => { setTimeout(loadIndiaMartConfig, 1100); });


async function loadExpandableCallNotes() {
  const box = document.getElementById('agent-expandable-notes');
  if (!box) return;
  try {
    const r = await fetch('/api/admin/gcm-ai/call-notes');
    const d = await r.json();
    const notes = d.notes || [];
    if (!notes.length) {
      box.innerHTML = '<div style="color:#64748b; font-size:13px;">No call specification notes logged yet. Notes from calls will appear here (click to expand).</div>';
      return;
    }
    box.innerHTML = notes.map(n => `
      <details style="background:#f8faff; border:1px solid #e2e8f0; border-radius:10px; padding:10px 14px; margin-bottom:8px;">
        <summary style="cursor:pointer; font-weight:700; font-size:13px; color:#0f172a;">
          ${escapeHtml(n.customer_name || n.customer_phone || 'Customer')} • Agent: ${escapeHtml(n.agent_name)} (${escapeHtml(n.language)}) — ${escapeHtml(n.specs_requested || 'Tap to expand')}
        </summary>
        <div style="margin-top:8px; padding-top:8px; border-top:1px solid #e2e8f0; font-size:13px; color:#334155; line-height:1.5;">
          <div><strong>Note-Taker:</strong> ${escapeHtml(n.note_taker_name || '-')}</div>
          <div><strong>Customer Measurements:</strong> ${escapeHtml(n.measurements_given || '-')}</div>
          <div><strong>Adjusted / Final Measurements:</strong> ${escapeHtml(n.measurements_adjusted || 'No change')}</div>
          <div><strong>Important Points:</strong> ${escapeHtml(n.important_points)}</div>
        </div>
      </details>
    `).join('');
  } catch {}
}
document.addEventListener('DOMContentLoaded', () => { setTimeout(loadExpandableCallNotes, 1200); });


// ── Proactive AI Doubts Queue & gcm.enterprises Estimation Bridge (v45) ────
async function loadAiDoubtsQueue() {
  try {
    const token = localStorage.getItem('gcm_admin_token') || '';
    const res = await fetch('/api/admin/gcm-ai/doubts', {
      headers: token ? { 'Authorization': `Bearer ${token}` } : {}
    });
    const d = await res.json();
    if (!d.success) return;
    const pending = d.pending || [];
    const counts = d.counts || {};
    const badge = document.getElementById('ai-doubts-badge');
    if (badge) badge.textContent = String(counts.pending || 0);
    const sbBadge = document.getElementById('sidebar-doubts-badge');
    if (sbBadge) {
      sbBadge.textContent = String(counts.pending || 0);
      sbBadge.style.display = (counts.pending || 0) > 0 ? 'inline-block' : 'none';
    }

    const banner = document.getElementById('ai-doubts-top-banner');
    const bannerTxt = document.getElementById('ai-doubts-banner-text');
    if (banner && bannerTxt) {
      if ((counts.pending || 0) > 0) {
        banner.style.display = 'flex';
        bannerTxt.textContent = `AI Agents have ${counts.pending} pending clarifying doubt(s) across your topics!`;
      } else {
        banner.style.display = 'none';
      }
    }

    const stats = document.getElementById('ai-doubts-stats');
    if (stats) {
      stats.innerHTML = `Pending: <strong>${counts.pending || 0}</strong> &bull; Answered &amp; Trained: <strong>${counts.answered || 0}</strong> &bull; Skipped: <strong>${counts.skipped || 0}</strong> &bull; Dismissed: <strong>${counts.dismissed || 0}</strong>`;
    }

    const list = document.getElementById('ai-doubts-list');
    if (!list) return;
    if (pending.length === 0) {
      list.innerHTML = '<div style="padding:16px; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:10px; color:#475569;">No pending doubts right now! Click <strong>Scan All Topics for New Doubts</strong> above to check for new gaps.</div>';
      return;
    }

    window._pendingDoubtsMap = {};
    pending.forEach(q => { window._pendingDoubtsMap[q.id] = q; });
    list.innerHTML = pending.map((q) => `
      <div style="padding:14px; background:#ffffff; border:1px solid #e2e8f0; border-left:4px solid #f59e0b; border-radius:10px; display:grid; gap:10px; cursor:pointer;" onclick="if(event.target.tagName!=='BUTTON' && event.target.tagName!=='TEXTAREA' && event.target.tagName!=='I') goToTrainAgentWithDoubt('${escapeHtml(q.id)}')">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
          <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
            <span style="font-size:11.5px; font-weight:700; padding:2px 8px; border-radius:999px; background:#fef3c7; color:#92400e;">${escapeHtml(q.topic_title || 'General')}</span>
            <span style="font-size:11px; font-weight:600; padding:2px 8px; border-radius:999px; background:#e0e7ff; color:#3730a3;">${q.source === 'autonomous_24_agent_scan' ? '🤝 24-Agent Knowledge & Call Scan' : (q.source === 'proactive_audit' ? '📞 From Call Recording Audit' : '📄 From Training Topic')}</span>
          </div>
          <span style="font-size:11px; color:#64748b;">Tap to answer by Voice</span>
        </div>
        <div style="font-size:15px; font-weight:700; color:#0f172a;">${escapeHtml(q.question_te || '')}</div>
        ${q.context_snippet ? `<div style="font-size:12.5px; color:#475569;">${escapeHtml(q.context_snippet)}</div>` : ''}
        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
          <button type="button" class="btn btn-sm btn-primary" onclick="goToTrainAgentWithDoubt('${escapeHtml(q.id)}')"><i class="fas fa-microphone"></i> Go to Train AI Agents (Voice)</button>
          <button type="button" class="btn btn-sm btn-outline" onclick="skipAiDoubt('${escapeHtml(q.id)}')"><i class="fas fa-forward"></i> Skip</button>
          <button type="button" class="btn btn-sm btn-outline" style="color:#64748b;" onclick="dismissAiDoubt('${escapeHtml(q.id)}')"><i class="fas fa-check-circle"></i> Not Needed</button>
        </div>
      </div>
    `).join('');
  } catch (e) { console.warn('loadAiDoubtsQueue error:', e); }
}

async function generateNewAiDoubts() {
  const btn = document.getElementById('generate-doubts-btn');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Scanning Topics...'; }
  try {
    const token = localStorage.getItem('gcm_admin_token') || '';
    const res = await fetch('/api/admin/gcm-ai/doubts/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { 'Authorization': `Bearer ${token}` } : {}) },
      body: '{}'
    });
    const d = await res.json();
    await loadAiDoubtsQueue();
    if (!d.success) alert(d.error || 'Could not scan topics');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-wand-magic-sparkles"></i> Scan All Topics for New Doubts'; }
  }
}

async function answerAiDoubt(id) {
  const el = document.getElementById(`doubt-ans-${id}`);
  const answer = (el?.value || '').trim();
  if (!answer) return alert('Please type an answer first.');
  const token = localStorage.getItem('gcm_admin_token') || '';
  const res = await fetch(`/api/admin/gcm-ai/doubts/${encodeURIComponent(id)}/answer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { 'Authorization': `Bearer ${token}` } : {}) },
    body: JSON.stringify({ answer })
  });
  const d = await res.json();
  if (!d.success) return alert(d.error || 'Failed to save answer');
  await loadAiDoubtsQueue();
  if (typeof loadGcmAiStudio === 'function') loadGcmAiStudio();
}

async function skipAiDoubt(id) {
  const token = localStorage.getItem('gcm_admin_token') || '';
  await fetch(`/api/admin/gcm-ai/doubts/${encodeURIComponent(id)}/skip`, {
    method: 'POST',
    headers: token ? { 'Authorization': `Bearer ${token}` } : {}
  });
  loadAiDoubtsQueue();
}

async function dismissAiDoubt(id) {
  const token = localStorage.getItem('gcm_admin_token') || '';
  await fetch(`/api/admin/gcm-ai/doubts/${encodeURIComponent(id)}/dismiss`, {
    method: 'POST',
    headers: token ? { 'Authorization': `Bearer ${token}` } : {}
  });
  loadAiDoubtsQueue();
}

function onEstSubtypeChange() {
  const st = document.getElementById('est-subtype')?.value;
  const gstBox = document.getElementById('est-is-gst');
  if (st === 'supply_only' && gstBox) {
    gstBox.checked = true;
  }
}

async function loadGcmDocsReference() {
  try {
    const token = localStorage.getItem('gcm_admin_token') || '';
    const res = await fetch('/api/admin/gcm-ai/gcm-docs-reference', {
      headers: token ? { 'Authorization': `Bearer ${token}` } : {}
    });
    const d = await res.json();
    if (!d.success) return;
    const sum = document.getElementById('gcm-docs-ref-summary');
    if (sum) {
      sum.innerHTML = `Synced <strong>${d.non_turnkey_count}</strong> Non-Turnkey docs from <code>gcm.enterprises</code> (Excluded <strong>${d.excluded_turnkey_count}</strong> Turnkey projects) &bull; Estimations: <strong>${d.by_type?.estimation || 0}</strong>, Tax Invoices: <strong>${d.by_type?.tax_invoice || 0}</strong>, Cash Bills: <strong>${d.by_type?.bill || 0}</strong>`;
    }
    const termsEl = document.getElementById('est-terms');
    if (termsEl && !termsEl.value.trim() && Array.isArray(d.top_terms)) {
      termsEl.value = d.top_terms.slice(0, 5).map(t => t.term).join('\n');
    }
    const list = document.getElementById('gcm-docs-ref-list');
    if (list) {
      list.innerHTML = (d.docs || []).slice(0, 25).map((doc) => `
        <div style="padding:10px 12px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; font-size:12.5px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <strong>${escapeHtml(doc.id)} (${escapeHtml(doc.type)})</strong>
            <span style="color:#059669; font-weight:700;">₹${Number(doc.grand_total || 0).toLocaleString('en-IN')} ${doc.is_gst ? '(GST)' : '(Cash)'}</span>
          </div>
          <div style="color:#475569; margin:3px 0;">${escapeHtml(doc.customer_name || '')} &bull; ${escapeHtml(doc.subtype || 'normal')}</div>
          <div style="color:#64748b;">${(doc.items || []).map(i => `${escapeHtml(i.description)} (${i.qty} ${escapeHtml(i.unit)} @ ₹${i.rate})`).join(', ')}</div>
          <div style="margin-top:6px; display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
            <a href="${escapeHtml(doc.view_url)}" target="_blank" style="color:#2563eb; font-weight:600;">Open in gcm.enterprises &rarr;</a>
            <button type="button" class="btn btn-sm btn-green" onclick="shareExistingGcmDoc('${escapeHtml(doc.id)}', '${escapeHtml(doc.customer_phone || '')}')"><i class="fab fa-whatsapp"></i> Send Official PDF on WhatsApp</button>
          </div>
        </div>
      `).join('');
    }
  } catch (e) { console.warn('loadGcmDocsReference error:', e); }
}

async function createAndShareGcmDoc() {
  const btn = document.getElementById('est-create-btn');
  const box = document.getElementById('est-result-box');
  const name = document.getElementById('est-cust-name')?.value.trim();
  const phone = document.getElementById('est-cust-phone')?.value.trim();
  const desc = document.getElementById('est-item-desc')?.value.trim();
  const qty = Number(document.getElementById('est-item-qty')?.value || 0);
  const rate = Number(document.getElementById('est-item-rate')?.value || 0);
  if (!name || !desc || qty <= 0 || rate <= 0) {
    return alert('Please enter Customer Name, Product Description, Qty, and Rate.');
  }
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Creating...'; }
  try {
    const token = localStorage.getItem('gcm_admin_token') || '';
    const termsRaw = document.getElementById('est-terms')?.value || '';
    const res = await fetch('/api/admin/gcm-ai/create-and-share-doc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { 'Authorization': `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        doc_type: document.getElementById('est-doc-type')?.value || 'estimation',
        estimation_subtype: document.getElementById('est-subtype')?.value || 'supply_installation',
        is_gst: Boolean(document.getElementById('est-is-gst')?.checked),
        part_payment_amount: Number(document.getElementById('est-part-payment')?.value || 0),
        send_whatsapp: Boolean(document.getElementById('est-send-wa')?.checked),
        customer: {
          name,
          phone,
          address: document.getElementById('est-cust-address')?.value.trim() || 'Hyderabad, Telangana',
          gstin: document.getElementById('est-cust-gstin')?.value.trim() || ''
        },
        items: [{
          description: desc,
          qty,
          unit: document.getElementById('est-item-unit')?.value.trim() || 'SQFT',
          rate
        }],
        terms: termsRaw.split('\n').map(s => s.trim()).filter(Boolean)
      })
    });
    const d = await res.json();
    if (!d.success) return alert(d.error || 'Failed to create document');
    if (box) {
      box.style.display = 'block';
      box.innerHTML = `
        <div><strong>Created in gcm.enterprises:</strong> <code>${escapeHtml(d.doc_id)}</code> &bull; Grand Total: <strong>₹${Number(d.grand_total || 0).toLocaleString('en-IN')}</strong> ${d.is_gst ? '(Incl. GST)' : '(Cash Bill)'}</div>
        ${d.part_payment_amount > 0 ? `<div>Part Paid: ₹${Number(d.part_payment_amount).toLocaleString('en-IN')} &bull; Balance Due: <strong>₹${Number(d.balance_due).toLocaleString('en-IN')}</strong></div>` : ''}
        <div>WhatsApp Status: <strong>${d.whatsapp_sent ? 'Sent Successfully' : (d.whatsapp_error || 'Not Sent')}</strong></div>
        <div style="margin-top:6px;"><a href="${escapeHtml(d.view_url)}" target="_blank" style="color:#059669; font-weight:700;">View Official Document</a> &bull; <a href="${escapeHtml(d.pdf_url)}" target="_blank" style="color:#2563eb; font-weight:700;">Print / PDF</a></div>
      `;
    }
    loadGcmDocsReference();
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fab fa-whatsapp"></i> Create in gcm.enterprises &amp; Share'; }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  setTimeout(() => {
    if (typeof loadAiDoubtsQueue === 'function') loadAiDoubtsQueue();
  }, 1200);
});


// ── Progressive Splash & Siri/Gemini Active Aura Controller (v47) ────────
(function initSplashAndSiriAura() {
  const fill = document.getElementById('gcm-splash-fill');
  const status = document.getElementById('gcm-splash-status');
  const overlay = document.getElementById('gcm-splash-overlay');
  if (overlay && fill) {
    setTimeout(() => { fill.style.width = '48%'; if (status) status.textContent = 'Connecting GCM AI Brain & Voice Engine...'; }, 220);
    setTimeout(() => { fill.style.width = '85%'; if (status) status.textContent = 'Syncing 24 AI agents & rules...'; }, 650);
    setTimeout(() => { fill.style.width = '100%'; if (status) status.textContent = 'Enterprise AI ready'; }, 1050);
    setTimeout(() => { overlay.classList.add('hidden'); }, 1400);
  }
  setInterval(() => {
    const dictBtn = document.getElementById('coach-dictate-btn');
    const playBtn = document.getElementById('coach-play-pause-btn');
    const chatBox = document.getElementById('coach-chat-messages');
    const isRec = typeof _coachDictating !== 'undefined' && _coachDictating;
    const isPlay = typeof _coachAudio !== 'undefined' && _coachAudio && !_coachAudio.paused;
    if (dictBtn) dictBtn.classList.toggle('gcm-siri-active', Boolean(isRec));
    if (playBtn) playBtn.classList.toggle('gcm-siri-active', Boolean(isPlay));
    if (chatBox) chatBox.classList.toggle('gcm-siri-active', Boolean(isRec || isPlay));
  }, 350);
})();


// ── Web 2-Hour Auto-Logout & Logged-In Devices Security (v48) ────────────
async function signOutAdmin(reason) {
  try {
    const token = localStorage.getItem('gcm_admin_token') || '';
    if (token) {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      }).catch(() => {});
    }
  } finally {
    localStorage.removeItem('gcm_admin_token');
    localStorage.removeItem('gcm_admin_user');
    localStorage.removeItem('gcm_admin_expires_at');
    if (reason) alert(reason);
    window.location.href = '/login.html';
  }
}

(function enforceWebTwoHourSession() {
  const token = localStorage.getItem('gcm_admin_token');
  if (!token) {
    window.location.href = '/login.html';
    return;
  }
  setInterval(() => {
    const exp = Number(localStorage.getItem('gcm_admin_expires_at') || 0);
    const now = Math.floor(Date.now() / 1000);
    if (exp > 0 && now > exp) {
      signOutAdmin('Web session expired after 2 hours. Please sign in with Email OTP.');
    }
  }, 15000);
})();

async function openLoggedDevicesModal() {
  const token = localStorage.getItem('gcm_admin_token') || '';
  const res = await fetch('/api/admin/devices', {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  if (res.status === 401) return signOutAdmin('Session expired. Please sign in again.');
  const d = await res.json();
  const list = d.devices || [];
  let modal = document.getElementById('gcm-devices-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'gcm-devices-modal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:99998;background:rgba(15,23,42,0.65);display:flex;align-items:center;justify-content:center;padding:16px;';
    document.body.appendChild(modal);
  }
  modal.style.display = 'flex';
  modal.innerHTML = `
    <div style="background:#fff;border-radius:16px;max-width:620px;width:100%;padding:20px;max-height:80vh;overflow-y:auto;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <h3 style="margin:0;"><i class="fas fa-shield-halved" style="color:#2563eb;"></i> Logged-in Devices (${list.length})</h3>
        <button class="btn btn-sm btn-outline" onclick="document.getElementById('gcm-devices-modal').style.display='none'">Close</button>
      </div>
      <div style="display:grid;gap:8px;margin-bottom:14px;">
        ${list.map(dev => `
          <div style="padding:10px 12px;border:1px solid #e2e8f0;border-radius:10px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div style="font-size:12.5px;">
              <strong>${escapeHtml(dev.username)}</strong> &bull; <span class="badge">${escapeHtml((dev.platform || 'web').toUpperCase())}</span><br>
              <span style="color:#475569;">${escapeHtml(dev.device_label || 'Unknown')} &bull; IP: ${escapeHtml(dev.ip_address || '-')}</span><br>
              <span style="color:#64748b;">${dev.expires_at ? 'Web 2h Auto-Logout' : 'Mobile Permanent Session'}</span>
            </div>
            <button class="btn btn-sm btn-danger" onclick="revokeDevice('${escapeHtml(dev.token_hash)}')">Revoke</button>
          </div>
        `).join('') || '<div>No active sessions.</div>'}
      </div>
      <button class="btn btn-danger" style="width:100%;" onclick="revokeAllDevices()">Logout All Devices (Require OTP Everywhere)</button>
    </div>
  `;
}

async function revokeDevice(hash) {
  const token = localStorage.getItem('gcm_admin_token') || '';
  await fetch('/api/admin/devices/revoke', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ token_hash: hash })
  });
  openLoggedDevicesModal();
}

async function revokeAllDevices() {
  const token = localStorage.getItem('gcm_admin_token') || '';
  await fetch('/api/admin/devices/revoke', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ all: true })
  });
  signOutAdmin('All devices logged out. OTP will be required on next login.');
}

async function sendTestApprovalNotification() {
  const token = localStorage.getItem('gcm_admin_token') || '';
  const res = await fetch('/api/admin/gcm-ai/approvals/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({})
  });
  const d = await res.json();
  if (d.success) {
    if (typeof loadApprovals === 'function') loadApprovals();
    alert('Test Approval Sent! Check both Web Toast & Android Phone Notification.');
  } else {
    alert(d.error || 'Failed to send test approval');
  }
}

let _profileOtpChallenge = '';
function openProfileSecurityModal() {
  const user = JSON.parse(localStorage.getItem('gcm_admin_user') || '{}');
  let modal = document.getElementById('gcm-profile-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'gcm-profile-modal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:99998;background:rgba(2,6,23,0.72);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px;';
    document.body.appendChild(modal);
  }
  modal.style.display = 'flex';
  modal.innerHTML = `
    <div style="background:#fff;border-radius:20px;max-width:460px;width:100%;padding:24px;box-shadow:0 24px 60px rgba(0,0,0,0.35);border:2px solid #e2e8f0;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <h3 style="margin:0;color:#0f172a;"><i class="fas fa-user-shield" style="color:#2563eb;"></i> Profile &amp; Password</h3>
        <button class="btn btn-sm btn-outline" onclick="document.getElementById('gcm-profile-modal').style.display='none'">Close</button>
      </div>
      <div style="font-size:13px;background:#f8fafc;border:1px solid #e2e8f0;padding:10px 14px;border-radius:12px;margin-bottom:14px;">
        <strong>Current Username:</strong> <code>${escapeHtml(user.username || 'gopichand')}</code> &bull; <strong>Name:</strong> ${escapeHtml(user.displayName || 'Owner')}
      </div>
      <div style="display:grid;gap:10px;">
        <label style="font-size:12px;font-weight:700;color:#334155;">New Username (optional)</label>
        <input id="prof-new-uname" class="form-control" placeholder="Leave blank to keep current username">
        <label style="font-size:12px;font-weight:700;color:#334155;">New Password (min 6 characters)</label>
        <input id="prof-new-pass" class="form-control" type="password" placeholder="Enter new password">
        <button type="button" class="btn btn-green" style="margin-top:6px;padding:11px;font-weight:700;" onclick="updateProfilePassword()">
          <i class="fas fa-check-circle"></i> Update Username / Password
        </button>
      </div>
    </div>
  `;
}

async function updateProfilePassword() {
  const new_username = document.getElementById('prof-new-uname')?.value.trim();
  const new_password = document.getElementById('prof-new-pass')?.value.trim();
  if (!new_username && !new_password) return showGcmToast('Enter a new username or new password.', 'error');
  const token = localStorage.getItem('gcm_admin_token') || '';
  const res = await fetch('/api/admin/profile/update-credentials', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ new_username, new_password })
  });
  const d = await res.json();
  if (!d.success) return showGcmToast(d.error || 'Update failed', 'error');
  const user = JSON.parse(localStorage.getItem('gcm_admin_user') || '{}');
  user.username = d.username || user.username;
  localStorage.setItem('gcm_admin_user', JSON.stringify(user));
  showGcmToast(d.message || 'Credentials updated successfully!', 'success');
  document.getElementById('gcm-profile-modal').style.display = 'none';
}

let _activeTrainingDoubtId = null;
function goToTrainAgentWithDoubt(id) {
  const q = (window._pendingDoubtsMap || {})[id];
  if (!q) return;
  _activeTrainingDoubtId = id;
  switchGcmAiSubtab('lessons', document.getElementById('train-ai-agents-tab-btn'));
  const chatBox = document.getElementById('coach-chat-messages');
  if (chatBox) {
    chatBox.innerHTML = `
      <div style="background:#fef3c7; border:1px solid #f59e0b; color:#92400e; padding:12px 14px; border-radius:10px; align-self:flex-start; max-width:92%;">
        <strong>Doubt Topic (${escapeHtml(q.topic_title || 'Policy')}):</strong><br>
        <div style="font-size:15px; font-weight:700; margin-top:4px; color:#0f172a;">${escapeHtml(q.question_te || '')}</div>
        <div style="font-size:12px; margin-top:6px; color:#475569;">Click <strong>Start Dictating Training</strong> below and explain your answer in Telugu/English by voice!</div>
      </div>
    `;
  }
  const inp = document.getElementById('coach-input');
  if (inp) {
    inp.value = `[Doubt: ${q.question_te}]\nMy Answer: `;
    inp.focus();
  }
  if (typeof speakCoachReply === 'function' && q.question_te) {
    speakCoachReply(q.question_te);
  }
  // Auto-mark doubt answered once saved in Train AI Agents
  fetch(`/api/admin/gcm-ai/doubts/${encodeURIComponent(id)}/answer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${localStorage.getItem('gcm_admin_token') || ''}` },
    body: JSON.stringify({ answer: 'Opened in Train AI Agents for voice coaching.' })
  }).then(() => { if (typeof loadAiDoubtsQueue === 'function') loadAiDoubtsQueue(); }).catch(() => {});
}


// ── Share Existing gcm.enterprises Doc as Official PDF on WhatsApp ──
window.shareExistingGcmDoc = async function(docId, existingPhone) {
  let phone = String(existingPhone || '').replace(/\D/g, '');
  if (phone.length < 10) {
    const entered = prompt('Enter Customer WhatsApp Number (10 digits) to send PDF:', '');
    if (!entered) return;
    phone = entered.replace(/\D/g, '');
  }
  const box = document.getElementById('est-result-box');
  try {
    const r = await fetch('/api/admin/gcm-ai/share-existing-doc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doc_id: docId, phone })
    });
    const d = await r.json();
    if (!d.success) return alert(d.error || 'Failed to share PDF');
    if (box) {
      box.style.display = 'block';
      box.innerHTML = `✅ <strong>Official PDF sent on WhatsApp!</strong> Doc: <code>${escapeHtml(d.doc_id)}</code> &bull; To: <strong>${escapeHtml(d.phone)}</strong>`;
    } else {
      alert(`Official PDF (${d.doc_id}) sent on WhatsApp to ${d.phone}!`);
    }
  } catch (e) {
    alert('Error sharing PDF: ' + (e.message || e));
  }
};

// ── Dedicated Left-Sidebar Call Recordings & Error Highlights Page ──
window.loadDedicatedCallRecordingsPage = async function() {
  const listEl = document.getElementById('rec-page-list');
  const statsEl = document.getElementById('rec-page-stats-bar');
  const zeroToggle = document.getElementById('rec-show-zero-toggle');
  const includeZero = Boolean(zeroToggle && zeroToggle.checked);
  if (!listEl) return;
  listEl.innerHTML = '<div style="color:#64748b; padding:12px;">Loading recordings &amp; error highlights...</div>';

  try {
    const [recResp, impResp] = await Promise.all([
      fetch(`/api/admin/gcm-ai/call-recordings-detailed?include_zero=${includeZero ? '1' : '0'}`),
      fetch('/api/admin/gcm-ai/autonomous-improvements')
    ]);
    const recData = await recResp.json();
    const impData = await impResp.json();

    const zeroSpan = document.getElementById('rec-zero-count');
    if (zeroSpan) zeroSpan.textContent = String(recData.zero_pings_hidden || 0);

    const st = impData?.stats || {};
    const recs = recData?.recordings || [];
    const issueCallsCount = recs.filter(r => (r.issues || []).length > 0).length;

    const sbErrBadge = document.getElementById('sidebar-recordings-err-badge');
    if (sbErrBadge) {
      sbErrBadge.textContent = String(issueCallsCount);
      sbErrBadge.style.display = issueCallsCount > 0 ? 'inline-block' : 'none';
    }

    if (statsEl) {
      statsEl.innerHTML = `🎙️ <strong>Recordings Audited:</strong> ${st.audited_count || 0} / ${st.auditable_recordings || 0} (Pending: <strong>${st.pending_count || 0}</strong>) &bull; ⚠️ <strong>Calls with Errors/Gaps:</strong> <span style="color:#dc2626; font-weight:700;">${issueCallsCount}</span> &bull; 👻 <strong>0s Empty SIP Pings Hidden:</strong> ${recData.zero_pings_hidden || 0}`;
    }

    if (!recs.length) {
      listEl.innerHTML = '<div style="color:#64748b; padding:12px;">No recorded calls found.</div>';
      return;
    }

    listEl.innerHTML = recs.map((r) => {
      const durSec = r.duration_ms ? Math.round(r.duration_ms / 1000) : 0;
      const durFmt = `${Math.floor(durSec / 60)}m ${durSec % 60}s`;
      const callerLabel = r.caller_name ? `${escapeHtml(r.caller_name)} • ${escapeHtml(r.phone || 'SIP')}` : escapeHtml(r.phone || 'SIP-Inbound');
      const callsBadge = (r.caller_call_count || 0) > 1 ? `<span class="badge badge-blue">${r.caller_call_count} Calls</span>` : '';
      const issues = r.issues || [];
      const errBadges = issues.length
        ? issues.map(iss => `<span class="badge badge-danger" style="font-size:11px;">${escapeHtml(iss)}</span>`).join(' ')
        : `<span class="badge badge-green" style="font-size:11px;">✅ Smooth</span>`;
      return `<div onclick="inspectDedicatedRecording('${escapeHtml(r.session_id)}')" style="padding:12px; background:#ffffff; border:1px solid ${issues.length ? '#fca5a5' : '#e2e8f0'}; border-left:4px solid ${issues.length ? '#ef4444' : '#10b981'}; border-radius:10px; cursor:pointer; display:grid; gap:6px;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='#ffffff'">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
          <strong style="color:#0f172a; font-size:13.5px;">${callerLabel}</strong>
          <div style="display:flex; gap:4px; align-items:center;">${callsBadge}<span class="badge badge-amber">${escapeHtml(r.assigned_agent_name || 'Lalitha')}</span></div>
        </div>
        <div style="font-size:12px; color:#475569;">
          ⏱️ <strong>${durFmt}</strong> &bull; 💬 <strong>${r.turn_count || 0} turns</strong> &bull; 📅 ${escapeHtml(r.started_utc || '')}
        </div>
        ${r.preview_topic ? `<div style="font-size:12px; color:#334155;">📝 ${escapeHtml(r.preview_topic)}</div>` : ''}
        <div style="display:flex; gap:5px; flex-wrap:wrap;">${errBadges}</div>
      </div>`;
    }).join('');

    // Auto-load first real call into inspector
    if (recs[0]) inspectDedicatedRecording(recs[0].session_id);
  } catch (e) {
    listEl.innerHTML = `<div style="color:#ef4444; padding:12px;">Error loading recordings: ${escapeHtml(e.message || e)}</div>`;
  }
};

window.inspectDedicatedRecording = async function(sessionId) {
  const box = document.getElementById('rec-page-detail-box');
  if (!box) return;
  box.innerHTML = '<div style="color:#64748b;">Loading call audio, caller details &amp; error timeline...</div>';
  try {
    const r = await fetch(`/api/admin/gcm-ai/call-audits/${encodeURIComponent(sessionId)}`);
    const d = await r.json();
    if (!d.success) {
      box.innerHTML = `<div style="color:#ef4444;">${escapeHtml(d.error || 'Failed to load')}</div>`;
      return;
    }
    const sess = d.session || {};
    const turns = d.turns || [];
    const hasAudio = String(sess.source_audio_sha256 || '').endsWith('.wav');
    const audioHtml = hasAudio
      ? `<div style="margin-bottom:12px;"><audio controls style="width:100%;" src="/api/admin/gcm-ai/call-audits/${encodeURIComponent(sessionId)}/audio"></audio></div>`
      : `<div style="margin-bottom:10px; font-size:12px; color:#94a3b8;">(No WAV file attached to this session)</div>`;

    const diag = d.audioDiagnostics;
    let diagHtml = '';
    if (diag) {
      const issuesHtml = (diag.detected_issues || []).length
        ? diag.detected_issues.map(iss => `<span class="badge badge-danger" style="margin:2px;">${escapeHtml(iss)}</span>`).join(' ')
        : `<span class="badge badge-green">✅ No Major Audio Silence/Loop Errors</span>`;
      const gapRows = (diag.gaps || []).slice(0, 15).map(g => {
        const sev = g.duration_s >= 5 ? '#ef4444' : '#f59e0b';
        return `<tr><td style="padding:4px 6px; font-family:monospace;">${g.start_s}s → ${g.end_s}s</td><td style="padding:4px 6px; color:${sev}; font-weight:700;">${g.duration_s}s</td><td style="padding:4px 6px;">${escapeHtml(g.reason)}</td></tr>`;
      }).join('');
      diagHtml = `<div style="margin-bottom:12px; padding:10px; background:#fff7ed; border:1px solid #fed7aa; border-radius:8px;">
        <div style="font-weight:700; color:#9a3412; font-size:13px; margin-bottom:6px;">📊 Audio Gap &amp; Interruption Analysis (${diag.duration_s}s total &bull; ${diag.silence_pct}% silence)</div>
        <div style="margin-bottom:6px;">${issuesHtml}</div>
        ${gapRows ? `<table style="width:100%; font-size:12px; border-collapse:collapse; background:#fff;"><thead><tr style="background:#ffedd5;"><th style="padding:4px 6px; text-align:left;">Time</th><th style="padding:4px 6px; text-align:left;">Gap</th><th style="padding:4px 6px; text-align:left;">Cause</th></tr></thead><tbody>${gapRows}</tbody></table>` : ''}
      </div>`;
    }

    const fmt = (ms) => {
      const sec = Math.max(0, Math.round((ms || 0) / 1000));
      return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
    };
    const turnsHtml = turns.length
      ? turns.map((t, i) => {
          const prev = i > 0 ? turns[i - 1] : null;
          const gapS = prev ? Math.round(((t.start_ms || 0) - (prev.end_ms || prev.start_ms || 0)) / 1000) : 0;
          const isDelay = gapS >= 5 && prev && prev.channel === 'customer' && t.channel === 'ai';
          const isMissed = prev && prev.channel === 'customer' && t.channel === 'customer';
          const flagHtml = (isDelay ? `<span class="badge badge-danger">⏸️ ${gapS}s AI Delay</span> ` : '')
            + (isMissed ? `<span class="badge badge-amber">🔊 Noise/Interrupted</span> ` : '')
            + (t.issue_span_flag && t.issue_span_flag !== 'none' ? `<span class="badge badge-danger">⚠️ ${escapeHtml(t.issue_span_flag)}</span>` : '');
          const bg = t.channel === 'customer' ? '#eff6ff' : (isDelay ? '#fef2f2' : '#f8fafc');
          return `<div style="padding:8px 10px; border-radius:8px; background:${bg}; border:1px solid #e2e8f0; margin-bottom:6px; font-size:12.5px;">
            <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:3px;">
              <strong>${t.channel === 'customer' ? '👤 Customer' : '🤖 AI Agent'}</strong>
              <span style="color:#64748b; font-family:monospace;">${fmt(t.start_ms)} – ${fmt(t.end_ms)}</span>
            </div>
            ${flagHtml ? `<div style="margin-bottom:4px;">${flagHtml}</div>` : ''}
            <div style="color:#0f172a;">${escapeHtml(t.transcript || '')}</div>
          </div>`;
        }).join('')
      : '<div style="color:#64748b;">No speech turns recorded in this session.</div>';

    box.innerHTML = `
      <div style="padding:10px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; margin-bottom:10px; font-size:12.5px;">
        <strong>📞 Phone:</strong> ${escapeHtml(sess.phone || 'SIP-Inbound')} &bull; <strong>🤖 Agent:</strong> ${escapeHtml(sess.assigned_agent_name || 'Lalitha')} &bull; <strong>📅 Started:</strong> ${escapeHtml(sess.started_utc || '')}
      </div>
      ${audioHtml}
      ${diagHtml}
      <div style="max-height:48vh; overflow-y:auto;">${turnsHtml}</div>
    `;
  } catch (e) {
    box.innerHTML = `<div style="color:#ef4444;">Error loading timeline: ${escapeHtml(e.message || e)}</div>`;
  }
};


// ── Global Topbar Notification Bell Refresh & Modal ──
window.refreshGlobalNotifBell = async function() {
  try {
    const r = await fetch('/api/admin/gcm-ai/notifications');
    const d = await r.json();
    const n = Number(d?.unread_count ?? (d?.notifications || []).filter(x => x.state === 'unread' || x.state === 'reopened').length);
    const el = document.getElementById('global-notif-count');
    if (el) el.textContent = String(n);
  } catch {}
};
setTimeout(() => { if (typeof refreshGlobalNotifBell === 'function') refreshGlobalNotifBell(); }, 1500);

window.openGlobalNotificationModal = async function() {
  let modal = document.getElementById('global-notif-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'global-notif-modal';
    modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:9999; display:flex; justify-content:flex-end;';
    modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
    document.body.appendChild(modal);
  }
  modal.style.display = 'flex';
  modal.innerHTML = `<div style="width:min(460px, 95vw); height:100%; background:#ffffff; padding:18px; overflow-y:auto; box-shadow:-8px 0 30px rgba(0,0,0,0.18);">
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
      <h3 style="margin:0; font-size:17px;">🔔 Notification Center</h3>
      <button class="btn btn-sm btn-outline" onclick="document.getElementById('global-notif-modal').style.display='none'">Close</button>
    </div>
    <div id="global-notif-list">Loading live notifications...</div>
  </div>`;
  try {
    const r = await fetch('/api/admin/gcm-ai/autonomous-improvements');
    const d = await r.json();
    const items = d?.notifications || [];
    const el = document.getElementById('global-notif-count');
    if (el) el.textContent = String(items.length);
    const listEl = document.getElementById('global-notif-list');
    if (!items.length) {
      listEl.innerHTML = '<div style="padding:14px; background:#f8fafc; border-radius:8px; color:#475569;">No active alerts right now.</div>';
      return;
    }
    listEl.innerHTML = items.map(n => `<div style="padding:12px; border:1px solid #e2e8f0; border-left:4px solid ${n.type==='doubt'?'#f59e0b':(n.type==='resource'?'#ef4444':'#6366f1')}; border-radius:8px; margin-bottom:10px;">
      <div style="font-weight:700; font-size:13px; color:#0f172a;">${escapeHtml(n.title || n.type)}</div>
      <div style="font-size:12.5px; color:#334155; margin-top:4px;">${escapeHtml(n.body || '')}</div>
      <div style="margin-top:8px; display:flex; gap:8px;">
        ${n.type==='doubt' ? `<button class="btn btn-sm btn-primary" onclick="document.getElementById('global-notif-modal').style.display='none'; document.getElementById('sidebar-doubts-nav')?.click();">Answer Doubt</button>` : ''}
        <button class="btn btn-sm btn-outline" onclick="document.getElementById('global-notif-modal').style.display='none'; document.getElementById('sidebar-recordings-nav')?.click();">Open Recordings</button>
      </div>
    </div>`).join('');
  } catch (e) {
    document.getElementById('global-notif-list').innerHTML = `<div style="color:#ef4444;">Failed: ${escapeHtml(e.message || e)}</div>`;
  }
};

// ── System Health Page ──
window.loadSystemHealthPage = async function() {
  const el = document.getElementById('sys-health-body');
  if (!el) return;
  el.innerHTML = 'Loading real runtime diagnostics...';
  try {
    const r = await fetch('/api/admin/gcm-ai/system-health');
    const d = await r.json();
    if (!d.success) throw new Error(d.error || 'Failed');
    const v = d.vps || {};
    const c = d.checks || {};
    const w = d.worker || {};
    const hb = w.last_heartbeat;
    const badge = (ok, yes='OPERATIONAL', no='MISSING / DOWN') => `<span class="badge badge-${ok?'green':'danger'}">${ok?yes:no}</span>`;
    el.innerHTML = `
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:12px;">
        <div class="studio-panel-card"><strong>🖥️ VPS Compute</strong><div style="margin-top:6px; font-size:13px;">CPUs: <strong>${v.cpus}</strong> &bull; Load(1m): <strong>${v.load_1m}</strong><br>RAM Free: <strong>${v.free_mem_mb} MB</strong> / ${v.total_mem_mb} MB</div></div>
        <div class="studio-panel-card"><strong>💾 Disk Storage</strong><div style="margin-top:6px; font-size:13px;">Available: <strong>${v.disk?.avail}</strong> / ${v.disk?.total} (${v.disk?.use_pct} used)</div></div>
        <div class="studio-panel-card"><strong>⚙️ Background Worker</strong><div style="margin-top:6px; font-size:13px;">${escapeHtml(w.name)}<br>Last Heartbeat: <strong>${hb ? escapeHtml(hb.at) : 'Awaiting next 15m cycle'}</strong></div></div>
        <div class="studio-panel-card"><strong>🎙️ Audit Queue</strong><div style="margin-top:6px; font-size:13px;">Audited: <strong>${w.recordings_audited}</strong> &bull; Pending: <strong>${w.recordings_pending}</strong><br>Pending Doubts: <strong>${w.pending_doubts}</strong></div></div>
      </div>
      <div class="studio-panel-card">
        <h4 style="margin:0 0 10px;">Live Component Verification (Checked ${escapeHtml(d.checked_at)})</h4>
        <div style="display:grid; gap:8px; font-size:13px;">
          <div>SQLite Database (${c.lessons_count} lessons): ${badge(c.sqlite_db === 'OPERATIONAL')}</div>
          <div>Gemini AI Key Configured: ${badge(c.gemini_api_key_configured, 'CONFIGURED', 'MISSING')}</div>
          <div>FFprobe Audio Inspector: ${badge(c.ffprobe_installed, 'INSTALLED', 'MISSING')}</div>
          <div>gcm.enterprises Billing Bridge: ${badge(c.gcm_enterprises_bridge, 'CONFIGURED', 'MISSING')}</div>
          <div>WhatsApp Cloud Token: ${badge(c.whatsapp_configured, 'CONFIGURED', 'MISSING')}</div>
        </div>
      </div>`;
  } catch (e) {
    el.innerHTML = `<div style="color:#ef4444;">Health check failed: ${escapeHtml(e.message || e)}</div>`;
  }
};

// ── Implementation & Verification Status Page ──
window._implReqsCache = [];
window.loadImplementationStatusPage = async function(filterStatus = 'ALL') {
  const sumEl = document.getElementById('impl-status-summary');
  const filEl = document.getElementById('impl-status-filters');
  const tblEl = document.getElementById('impl-status-table');
  if (!tblEl) return;
  try {
    if (!window._implReqsCache.length || filterStatus === 'ALL') {
      const r = await fetch('/api/admin/gcm-ai/implementation-status');
      const d = await r.json();
      if (!d.success) throw new Error(d.error || 'Failed');
      window._implReqsCache = d.requirements || [];
      window._implCountsCache = d.counts || {};
      window._implTotalCache = d.total || 0;
    }
    const c = window._implCountsCache || {};
    if (sumEl) {
      sumEl.innerHTML = `<div style="display:flex; gap:10px; flex-wrap:wrap; font-size:13px; background:#f8fafc; padding:12px; border-radius:10px; border:1px solid #e2e8f0;">
        <span>Total Tracked: <strong>${window._implTotalCache}</strong></span>
        ${Object.entries(c).map(([k, v]) => `<span><strong>${escapeHtml(k)}:</strong> ${v}</span>`).join(' &bull; ')}
      </div>`;
    }
    const statuses = ['ALL', 'VERIFIED IN PRODUCTION', 'PARTIALLY IMPLEMENTED', 'IMPLEMENTED BUT NOT TESTED', 'IN PROGRESS', 'NOT IMPLEMENTED', 'BLOCKED'];
    if (filEl) {
      filEl.innerHTML = statuses.map(st => `<button type="button" class="btn btn-sm ${filterStatus===st?'btn-primary':'btn-outline'}" onclick="loadImplementationStatusPage('${st}')">${st}</button>`).join('');
    }
    const rows = filterStatus === 'ALL' ? window._implReqsCache : window._implReqsCache.filter(x => x.current_status === filterStatus);
    tblEl.innerHTML = `<table style="width:100%; border-collapse:collapse; font-size:12.5px;">
      <thead><tr style="background:#f1f5f9; text-align:left;"><th style="padding:8px;">ID</th><th style="padding:8px;">Requirement</th><th style="padding:8px;">Status</th><th style="padding:8px;">Evidence</th></tr></thead>
      <tbody>${rows.map(x => `<tr style="border-top:1px solid #e2e8f0;">
        <td style="padding:8px; font-weight:700; white-space:nowrap;">${escapeHtml(x.id)}</td>
        <td style="padding:8px;">${escapeHtml(x.description)}</td>
        <td style="padding:8px; white-space:nowrap;"><span class="badge badge-${x.current_status==='VERIFIED IN PRODUCTION'?'green':(x.current_status==='BLOCKED'?'danger':'amber')}">${escapeHtml(x.current_status)}</span></td>
        <td style="padding:8px; color:#475569;">${escapeHtml(x.evidence)}</td>
      </tr>`).join('')}</tbody>
    </table>`;
  } catch (e) {
    tblEl.innerHTML = `<div style="padding:12px; color:#ef4444;">Failed: ${escapeHtml(e.message || e)}</div>`;
  }
};

window.exportImplStatus = function(mode) {
  const rows = window._implReqsCache || [];
  if (mode === 'pending') {
    const txt = rows.filter(r => r.current_status !== 'VERIFIED IN PRODUCTION').map(r => `${r.id} [${r.current_status}]: ${r.description}`).join('\n');
    navigator.clipboard?.writeText(txt);
    return alert('Copied pending requirements to clipboard!');
  }
  const content = mode === 'json'
    ? JSON.stringify(rows, null, 2)
    : ['ID,Parent,Status,Description,Evidence', ...rows.map(r => [r.id, r.parent, r.current_status, r.description, r.evidence].map(v => `"${String(v||'').replace(/"/g,'""')}"`).join(','))].join('\n');
  const blob = new Blob([content], { type: mode === 'json' ? 'application/json' : 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `chatgcm_status.${mode}`;
  a.click();
};


// ── Audio Seek Helpers (-5s, +5s, Speed, Jump to Issue -5s) ──
window.seekRecAudio = function(deltaSec) {
  const a = document.getElementById('rec-detail-audio');
  if (!a) return;
  a.currentTime = Math.max(0, (a.currentTime || 0) + deltaSec);
  a.play?.().catch(()=>{});
};
window.jumpToRecIssue = function(startSec) {
  const a = document.getElementById('rec-detail-audio');
  if (!a) return;
  a.currentTime = Math.max(0, Number(startSec || 0) - 5);
  a.play?.().catch(()=>{});
};
window.setRecSpeed = function(rate) {
  const a = document.getElementById('rec-detail-audio');
  if (a) a.playbackRate = Number(rate || 1);
};

// Override inspectDedicatedRecording with -5s/+5s/Speed, Clickable Issue Seek, & Customer Journey Timeline
window.inspectDedicatedRecording = async function(sessionId) {
  const box = document.getElementById('rec-page-detail-box');
  if (!box) return;
  box.innerHTML = '<div style="color:#64748b;">Loading call audio, caller journey &amp; error timeline...</div>';
  try {
    const r = await fetch(`/api/admin/gcm-ai/call-audits/${encodeURIComponent(sessionId)}`);
    const d = await r.json();
    if (!d.success) {
      box.innerHTML = `<div style="color:#ef4444;">${escapeHtml(d.error || 'Failed to load')}</div>`;
      return;
    }
    const sess = d.session || {};
    const turns = d.turns || [];
    const hasAudio = String(sess.source_audio_sha256 || '').endsWith('.wav');
    const audioHtml = hasAudio
      ? `<div style="margin-bottom:10px;">
          <audio id="rec-detail-audio" controls style="width:100%;" src="/api/admin/gcm-ai/call-audits/${encodeURIComponent(sessionId)}/audio"></audio>
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:6px;">
            <button type="button" class="btn btn-xs btn-outline" onclick="seekRecAudio(-5)">⏪ -5s</button>
            <button type="button" class="btn btn-xs btn-outline" onclick="seekRecAudio(5)">⏩ +5s</button>
            <button type="button" class="btn btn-xs btn-outline" onclick="setRecSpeed(1)">1x</button>
            <button type="button" class="btn btn-xs btn-outline" onclick="setRecSpeed(1.25)">1.25x</button>
            <button type="button" class="btn btn-xs btn-outline" onclick="setRecSpeed(1.5)">1.5x</button>
          </div>
        </div>`
      : `<div style="margin-bottom:10px; font-size:12px; color:#94a3b8;">(Streaming-only / No WAV file on disk for this session)</div>`;

    const diag = d.audioDiagnostics;
    let diagHtml = '';
    if (diag) {
      const issuesHtml = (diag.detected_issues || []).length
        ? diag.detected_issues.map(iss => `<span class="badge badge-danger" style="margin:2px;">${escapeHtml(iss)}</span>`).join(' ')
        : `<span class="badge badge-green">✅ Reviewed Audio Metrics Ready</span>`;
      const gapRows = (diag.gaps || []).slice(0, 15).map(g => {
        const sev = g.duration_s >= 5 ? '#ef4444' : '#f59e0b';
        return `<tr style="cursor:pointer;" onclick="jumpToRecIssue(${g.start_s})" title="Click to play 5s before this gap">
          <td style="padding:4px 6px; font-family:monospace; color:#2563eb; text-decoration:underline;">▶ ${g.start_s}s → ${g.end_s}s</td>
          <td style="padding:4px 6px; color:${sev}; font-weight:700;">${g.duration_s}s</td>
          <td style="padding:4px 6px;">${escapeHtml(g.reason)}</td>
        </tr>`;
      }).join('');
      diagHtml = `<div style="margin-bottom:12px; padding:10px; background:#fff7ed; border:1px solid #fed7aa; border-radius:8px;">
        <div style="font-weight:700; color:#9a3412; font-size:13px; margin-bottom:6px;">📊 Measurable Quality Report (${diag.duration_s}s &bull; Speech ${diag.speech_pct}% &bull; Silence ${diag.silence_pct}% &bull; Max Gap ${diag.max_gap_s}s)</div>
        <div style="margin-bottom:6px;">${issuesHtml}</div>
        ${gapRows ? `<table style="width:100%; font-size:12px; border-collapse:collapse; background:#fff;"><thead><tr style="background:#ffedd5;"><th style="padding:4px 6px; text-align:left;">Click to Seek (-5s)</th><th style="padding:4px 6px; text-align:left;">Gap</th><th style="padding:4px 6px; text-align:left;">Cause</th></tr></thead><tbody>${gapRows}</tbody></table>` : ''}
      </div>`;
    }

    const fmt = (ms) => {
      const sec = Math.max(0, Math.round((ms || 0) / 1000));
      return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
    };
    const turnsHtml = turns.length
      ? turns.map((t, i) => {
          const prev = i > 0 ? turns[i - 1] : null;
          const gapS = prev ? Math.round(((t.start_ms || 0) - (prev.end_ms || prev.start_ms || 0)) / 1000) : 0;
          const isDelay = gapS >= 5 && prev && prev.channel === 'customer' && t.channel === 'ai';
          const isMissed = prev && prev.channel === 'customer' && t.channel === 'customer';
          const flagHtml = (isDelay ? `<span class="badge badge-danger">⏸️ ${gapS}s AI Delay</span> ` : '')
            + (isMissed ? `<span class="badge badge-amber">🔊 Noise/Interrupted</span> ` : '')
            + (t.issue_span_flag && t.issue_span_flag !== 'none' ? `<span class="badge badge-danger">⚠️ ${escapeHtml(t.issue_span_flag)}</span>` : '');
          const bg = t.channel === 'customer' ? '#eff6ff' : (isDelay ? '#fef2f2' : '#f8fafc');
          const startSec = Math.round((t.start_ms || 0) / 1000);
          return `<div onclick="jumpToRecIssue(${startSec})" style="cursor:pointer; padding:8px 10px; border-radius:8px; background:${bg}; border:1px solid #e2e8f0; margin-bottom:6px; font-size:12.5px;">
            <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:3px;">
              <strong>${t.channel === 'customer' ? '👤 Customer' : '🤖 AI Agent'}</strong>
              <span style="color:#2563eb; font-family:monospace;">▶ ${fmt(t.start_ms)} – ${fmt(t.end_ms)}</span>
            </div>
            ${flagHtml ? `<div style="margin-bottom:4px;">${flagHtml}</div>` : ''}
            <div style="color:#0f172a;">${escapeHtml(t.transcript || '')}</div>
          </div>`;
        }).join('')
      : '<div style="color:#64748b;">No speech turns recorded in this session.</div>';

    box.innerHTML = `
      <div style="padding:10px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; margin-bottom:10px; font-size:12.5px;">
        <strong>📞 Phone:</strong> ${escapeHtml(sess.phone || 'SIP-Inbound')} &bull; <strong>🤖 Agent:</strong> ${escapeHtml(sess.assigned_agent_name || 'Lalitha')} &bull; <strong>📅 Started:</strong> ${escapeHtml(sess.started_utc || '')}
      </div>
      ${audioHtml}
      ${diagHtml}
      <div id="rec-journey-box" style="margin-bottom:10px; font-size:12px; color:#475569;"></div>
      <div style="max-height:44vh; overflow-y:auto;">${turnsHtml}</div>
    `;

    // Fetch Customer Journey Timeline
    const phoneDigits = String(sess.phone || '').replace(/\D/g, '');
    if (phoneDigits.length >= 10) {
      fetch(`/api/admin/gcm-ai/customer-journey/${encodeURIComponent(phoneDigits)}`)
        .then(jr => jr.json())
        .then(jd => {
          const jb = document.getElementById('rec-journey-box');
          if (!jb || !jd.success) return;
          jb.innerHTML = `<div style="padding:8px 10px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px;">
            <strong>🧭 Customer Journey (${escapeHtml(jd.phone_normalized)}):</strong>
            Leads: <strong>${(jd.leads||[]).length}</strong> &bull;
            Calls: <strong>${(jd.calls||[]).length}</strong> &bull;
            WhatsApp: <strong>${(jd.whatsapp_conversations||[]).length}</strong> &bull;
            Quotations: <strong>${(jd.quotations||[]).length}</strong>
          </div>`;
        }).catch(()=>{});
    }
  } catch (e) {
    box.innerHTML = `<div style="color:#ef4444;">Error loading timeline: ${escapeHtml(e.message || e)}</div>`;
  }
};

// ── Agents & Collaboration Page ──
window.loadAgentsCollabPage = async function() {
  const el = document.getElementById('agents-collab-body');
  if (!el) return;
  el.innerHTML = 'Loading 24-agent registry &amp; collaboration records...';
  try {
    const [regR, colR] = await Promise.all([
      fetch('/api/admin/gcm-ai/agents-registry'),
      fetch('/api/admin/gcm-ai/collaboration-activity')
    ]);
    const reg = await regR.json();
    const col = await colR.json();
    const regional = reg.regional_agents || [];
    const roles = reg.logical_review_roles || [];
    const reviews = col.reviews || [];
    el.innerHTML = `
      <div class="studio-panel-card">
        <h4 style="margin:0 0 8px;">Regional Voice Agents (${regional.length} Configured)</h4>
        <div style="overflow-x:auto;"><table style="width:100%; border-collapse:collapse; font-size:12.5px;">
          <thead><tr style="background:#f1f5f9; text-align:left;"><th style="padding:6px;">Name</th><th style="padding:6px;">Language</th><th style="padding:6px;">Voice</th><th style="padding:6px;">Reviewed</th><th style="padding:6px;">Status</th></tr></thead>
          <tbody>${regional.map(a => `<tr style="border-top:1px solid #e2e8f0;"><td style="padding:6px; font-weight:600;">${escapeHtml(a.name)}</td><td style="padding:6px;">${escapeHtml(a.language || '')}</td><td style="padding:6px;">${escapeHtml(a.voice_name || '')}</td><td style="padding:6px;">${a.recordings_reviewed || 0}</td><td style="padding:6px;"><span class="badge badge-${a.active_status==='ACTIVE'?'green':'amber'}">${escapeHtml(a.active_status)}</span></td></tr>`).join('')}</tbody>
        </table></div>
      </div>
      <div class="studio-panel-card">
        <h4 style="margin:0 0 8px;">14 Specialized Logical Review Roles</h4>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">${roles.map(r => `<span class="badge badge-blue">${escapeHtml(r.name)}</span>`).join('')}</div>
      </div>
      <div class="studio-panel-card">
        <h4 style="margin:0 0 8px;">Structured Post-Call Collaboration Records (${reviews.length})</h4>
        <div style="display:grid; gap:8px;">${reviews.map(rv => `<div style="padding:10px; border:1px solid #e2e8f0; border-radius:8px; font-size:12.5px;">
          <strong>${escapeHtml(rv.id)}</strong> &bull; Session: <code>${escapeHtml(rv.session_id)}</code> &bull; Agent: <strong>${escapeHtml(rv.call_agent_name || 'Lalitha')}</strong> &bull; <span class="badge badge-green">${escapeHtml(rv.status)}</span>
          ${rv.peer_discussion ? `<div style="margin-top:4px; color:#334155; white-space:pre-line;">${escapeHtml(rv.peer_discussion)}</div>` : ''}
          ${rv.self_learned_rule ? `<div style="margin-top:4px; color:#15803d;"><strong>Rule:</strong> ${escapeHtml(rv.self_learned_rule)}</div>` : ''}
        </div>`).join('') || 'No collaboration reviews yet.'}</div>
      </div>`;
  } catch (e) {
    el.innerHTML = `<div style="color:#ef4444;">Failed: ${escapeHtml(e.message || e)}</div>`;
  }
};

// ── 50-Area Knowledge Coverage Page ──
window.loadKnowledgeCoveragePage = async function() {
  const el = document.getElementById('knowledge-coverage-body');
  if (!el) return;
  el.innerHTML = 'Evaluating 50 business knowledge areas...';
  try {
    const r = await fetch('/api/admin/gcm-ai/knowledge-coverage');
    const d = await r.json();
    const m = d.matrix || [];
    el.innerHTML = `
      <div style="padding:12px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; font-size:13px;">
        <strong>Formula:</strong> <code>${escapeHtml(d.formula)}</code><br>
        Total Areas: <strong>${d.total_areas}</strong> &bull; Covered (&ge;75%): <strong style="color:#15803d;">${d.covered}</strong> &bull; Partial: <strong style="color:#b45309;">${d.partial}</strong> &bull; Missing: <strong style="color:#dc2626;">${d.missing}</strong>
      </div>
      <div class="studio-panel-card" style="overflow-x:auto;">
        <table style="width:100%; border-collapse:collapse; font-size:12.5px;">
          <thead><tr style="background:#f1f5f9; text-align:left;"><th style="padding:6px;">Business Area</th><th style="padding:6px;">Lessons</th><th style="padding:6px;">Rates</th><th style="padding:6px;">Open Doubts</th><th style="padding:6px;">Coverage</th><th style="padding:6px;">Status</th></tr></thead>
          <tbody>${m.map(x => `<tr style="border-top:1px solid #e2e8f0;"><td style="padding:6px; font-weight:600;">${escapeHtml(x.area)}</td><td style="padding:6px;">${x.approved_lessons}</td><td style="padding:6px;">${x.pricing_rules}</td><td style="padding:6px;">${x.open_doubts}</td><td style="padding:6px;"><strong>${x.coverage_pct}%</strong></td><td style="padding:6px;"><span class="badge badge-${x.status==='COVERED'?'green':(x.status==='PARTIAL'?'amber':'danger')}">${x.status}</span></td></tr>`).join('')}</tbody>
        </table>
      </div>`;
  } catch (e) {
    el.innerHTML = `<div style="color:#ef4444;">Failed: ${escapeHtml(e.message || e)}</div>`;
  }
};


// ── Phase 3: 17-Filter Call Recordings + Recording Diagnostics ──
window._activeRecFilter = 'real';
window.loadDedicatedCallRecordingsPage = async function(filterArg) {
  if (filterArg) window._activeRecFilter = filterArg;
  const f = window._activeRecFilter || 'real';
  const listEl = document.getElementById('rec-page-list');
  const statsEl = document.getElementById('rec-page-stats-bar');
  const filEl = document.getElementById('rec-17-filters');
  if (!listEl) return;
  listEl.innerHTML = '<div style="color:#64748b; padding:12px;">Loading recordings...</div>';
  try {
    const [recR, diagR, impR] = await Promise.all([
      fetch(`/api/admin/gcm-ai/call-recordings-detailed?filter=${encodeURIComponent(f)}`),
      fetch('/api/admin/gcm-ai/recording-diagnostics'),
      fetch('/api/admin/gcm-ai/autonomous-improvements')
    ]);
    const recD = await recR.json();
    const diagD = await diagR.json();
    const impD = await impR.json();
    const fc = recD.filter_counts || {};
    if (filEl) {
      const labels = [
        ['real','Real Calls'],['all','All'],['incoming','Incoming'],['outgoing','Outgoing'],
        ['ai_handled','AI Handled'],['human_handled','Human'],['transferred','Transferred'],
        ['conference','Conference'],['missed','Missed'],['failed','Failed'],
        ['incomplete','Incomplete/No WAV'],['pending_review','Pending Review'],['reviewed','Reviewed'],
        ['with_issues','With Issues'],['owner_attention','Owner Attention'],['repeat_callers','Repeat Callers'],
        ['test_calls','Test Calls'],['archived','Archived']
      ];
      filEl.innerHTML = labels.map(([k, lbl]) => `<button type="button" class="btn btn-xs ${f===k?'btn-primary':'btn-outline'}" onclick="loadDedicatedCallRecordingsPage('${k}')">${lbl} (${fc[k] ?? '—'})</button>`).join('');
    }
    const c = diagD.categories || {};
    const st = impD.stats || {};
    if (statsEl) {
      statsEl.innerHTML = `🎙️ <strong>Audited:</strong> ${st.audited_count||0}/${st.auditable_recordings||0} (Pending: ${st.pending_count||0}) &bull; 📀 <strong>WAVs on Disk:</strong> ${diagD.total_wav_files_on_disk||0} (Unmatched: ${diagD.orphaned_wavs_on_disk||0}) &bull; ✅ Valid WAV+Turns: <strong>${c.valid_wav_with_turns||0}</strong> &bull; 🌐 Streaming-Only: <strong>${c.streaming_only_with_turns||0}</strong> &bull; 👻 &lt;4s Pings: <strong>${c.empty_ping_wav_under_4s||0}</strong>`;
    }
    const recs = recD.recordings || [];
    if (!recs.length) {
      listEl.innerHTML = '<div style="color:#64748b; padding:12px;">No recordings match this filter.</div>';
      return;
    }
    listEl.innerHTML = recs.map((r) => {
      const durSec = r.duration_ms ? Math.round(r.duration_ms / 1000) : 0;
      const durFmt = `${Math.floor(durSec / 60)}m ${durSec % 60}s`;
      const callerLabel = r.caller_name ? `${escapeHtml(r.caller_name)} • ${escapeHtml(r.phone || 'SIP')}` : escapeHtml(r.phone || 'SIP-Inbound');
      const callsBadge = (r.caller_call_count || 0) > 1 ? `<span class="badge badge-blue">${r.caller_call_count} Calls</span>` : '';
      const issues = r.issues || [];
      const errBadges = issues.length ? issues.map(iss => `<span class="badge badge-danger" style="font-size:11px;">${escapeHtml(iss)}</span>`).join(' ') : `<span class="badge badge-amber" style="font-size:11px;">${r.audit_status ? 'Reviewed' : 'Pending Audit'}</span>`;
      return `<div onclick="inspectDedicatedRecording('${escapeHtml(r.session_id)}')" style="padding:10px; background:#fff; border:1px solid ${issues.length?'#fca5a5':'#e2e8f0'}; border-left:4px solid ${issues.length?'#ef4444':'#6366f1'}; border-radius:8px; cursor:pointer; display:grid; gap:4px;">
        <div style="display:flex; justify-content:space-between; gap:6px; flex-wrap:wrap;"><strong>${callerLabel}</strong><div>${callsBadge} <span class="badge badge-amber">${escapeHtml(r.assigned_agent_name||'Lalitha')}</span></div></div>
        <div style="font-size:12px; color:#475569;">⏱️ ${durFmt} &bull; 💬 ${r.turn_count||0} turns &bull; ${r.has_wav?'🎵 WAV':'🌐 Stream-only'} &bull; ${escapeHtml(r.started_utc||'')}</div>
        ${r.preview_topic ? `<div style="font-size:12px; color:#334155;">📝 ${escapeHtml(r.preview_topic)}</div>` : ''}
        <div style="display:flex; gap:4px; flex-wrap:wrap;">${errBadges}</div>
      </div>`;
    }).join('');
    if (recs[0]) inspectDedicatedRecording(recs[0].session_id);
  } catch (e) {
    listEl.innerHTML = `<div style="color:#ef4444; padding:12px;">Error: ${escapeHtml(e.message || e)}</div>`;
  }
};

// ── Phase 3: Persistent Notification Actions (NOTIFY-004) ──
window.openGlobalNotificationModal = async function() {
  let modal = document.getElementById('global-notif-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'global-notif-modal';
    modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:9999; display:flex; justify-content:flex-end;';
    modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
    document.body.appendChild(modal);
  }
  modal.style.display = 'flex';
  modal.innerHTML = `<div style="width:min(480px, 95vw); height:100%; background:#fff; padding:18px; overflow-y:auto;">
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;"><h3 style="margin:0;">🔔 Persistent Notification Center</h3><button class="btn btn-sm btn-outline" onclick="document.getElementById('global-notif-modal').style.display='none'">Close</button></div>
    <div id="global-notif-list">Loading...</div>
  </div>`;
  const r = await fetch('/api/admin/gcm-ai/notifications');
  const d = await r.json();
  const items = d.notifications || [];
  const el = document.getElementById('global-notif-count');
  if (el) el.textContent = String(items.filter(i => i.state === 'unread' || i.state === 'reopened').length);
  document.getElementById('global-notif-list').innerHTML = items.map(n => `<div style="padding:10px; border:1px solid #e2e8f0; border-radius:8px; margin-bottom:8px; background:${n.state==='unread'?'#fffbeb':'#fff'};">
    <div style="display:flex; justify-content:space-between;"><strong>${escapeHtml(n.title)}</strong><span class="badge badge-${n.state==='resolved'?'green':'amber'}">${escapeHtml(n.state)}</span></div>
    <div style="font-size:12.5px; color:#334155; margin:4px 0;">${escapeHtml(n.body||'')}</div>
    <div style="display:flex; gap:4px; flex-wrap:wrap; margin-top:6px;">
      <button class="btn btn-xs btn-outline" onclick="notifAction('${escapeHtml(n.id)}','read')">Read</button>
      <button class="btn btn-xs btn-outline" onclick="notifAction('${escapeHtml(n.id)}','snooze')">Snooze</button>
      <button class="btn btn-xs btn-green" onclick="notifAction('${escapeHtml(n.id)}','resolve')">Resolve</button>
      <button class="btn btn-xs btn-outline" onclick="notifAction('${escapeHtml(n.id)}','reopen')">Reopen</button>
    </div>
  </div>`).join('') || 'No notifications.';
};
window.notifAction = async function(id, action) {
  await fetch(`/api/admin/gcm-ai/notifications/${encodeURIComponent(id)}/action`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ action }) });
  openGlobalNotificationModal();
};

// ── Phase 3: Resource Requests, Sales Pipeline (19), Missed Opportunities ──
window.loadResourceRequestsPage = async function() {
  const el = document.getElementById('resource-requests-body');
  if (!el) return;
  const r = await fetch('/api/admin/gcm-ai/resource-requests');
  const d = await r.json();
  el.innerHTML = (d.requests || []).map(q => `<div class="studio-panel-card">
    <div style="display:flex; justify-content:space-between; align-items:center;"><strong>${escapeHtml(q.title)}</strong><div><span class="badge badge-${q.status==='resolved'||'provided'===q.status?'green':'amber'}">${escapeHtml(q.status)}</span> <span class="badge badge-outline">${escapeHtml(q.approval_status||'pending_review')}</span></div></div>
    <div style="font-size:12.5px; color:#475569; margin:4px 0;">Category: <b>${escapeHtml(q.category||'general')}</b> &bull; Priority: <b>${escapeHtml(q.priority||'high')}</b> &bull; Assigned: <b>${escapeHtml(q.assigned_to||'owner')}</b><br>Agent: ${escapeHtml(q.requesting_agent)} &bull; Call: <code>${escapeHtml(q.triggering_session_id)}</code><br>${escapeHtml(q.missing_info)}${q.owner_response?`<br><b>Response:</b> ${escapeHtml(q.owner_response)}`:``}${q.attachment_ref?` <a href="/api/admin/gcm-ai/resource-requests/attachments/${encodeURIComponent(q.attachment_ref)}" target="_blank">[View Attachment]</a>`:``}</div>
    <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:8px;">
      <label class="btn btn-xs btn-outline" style="cursor:pointer;">Upload PDF/Img/Audio <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.txt,.docx,.webm,.wav,.mp3,.m4a,.ogg" style="display:none;" onchange="resReqUploadFile('${escapeHtml(q.id)}', this.files[0])"></label>
      <button class="btn btn-xs btn-outline" onclick="resReqAction('${escapeHtml(q.id)}','provide_text')">Enter Text</button>
      <button class="btn btn-xs btn-outline" onclick="resReqRecordVoice('${escapeHtml(q.id)}')">Record Voice (TE)</button>
      <button class="btn btn-xs btn-green" onclick="resReqAction('${escapeHtml(q.id)}','mark_provided')">Mark Provided</button>
      <button class="btn btn-xs btn-primary" onclick="resReqAction('${escapeHtml(q.id)}','approve_knowledge')">Approve Knowledge</button>
      <button class="btn btn-xs btn-outline" onclick="resReqAction('${escapeHtml(q.id)}','clarify')">Clarify</button>
      <button class="btn btn-xs btn-outline" onclick="resReqAction('${escapeHtml(q.id)}','assign')">Assign</button>
      <button class="btn btn-xs btn-outline" onclick="resReqAction('${escapeHtml(q.id)}','reject')">Reject</button>
      <button class="btn btn-xs btn-outline" onclick="resReqAction('${escapeHtml(q.id)}','reopen')">Reopen</button>
    </div>
  </div>`).join('') || 'No resource requests.';
};
window.resReqUploadFile = async function(id, file) {
  if (!file) return;
  const b64 = await new Promise((res, rej) => { const rd = new FileReader(); rd.onload = () => res(String(rd.result||'').split(',')[1]||''); rd.onerror = rej; rd.readAsDataURL(file); });
  await fetch(`/api/admin/gcm-ai/resource-requests/${encodeURIComponent(id)}/upload`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ filename: file.name, content_base64: b64 }) });
  loadResourceRequestsPage();
};
window.resReqRecordVoice = async function(id) {
  if (!navigator.mediaDevices?.getUserMedia) return alert('Microphone not available');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const rec = new MediaRecorder(stream); const chunks = [];
  rec.ondataavailable = e => chunks.push(e.data);
  rec.onstop = async () => { stream.getTracks().forEach(t=>t.stop()); const blob = new Blob(chunks, { type:'audio/webm' }); await resReqUploadFile(id, new File([blob], `voice-${Date.now()}.webm`)); };
  rec.start(); setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, 5000);
};
window.resReqAction = async function(id, action) {
  let owner_response = null, assigned_to = null, rejection_reason = null;
  if (action === 'provide_text') owner_response = prompt('Enter resource explanation:');
  else if (action === 'assign') assigned_to = prompt('Assign to:', 'owner');
  else if (action === 'reject') rejection_reason = prompt('Rejection reason:');
  await fetch(`/api/admin/gcm-ai/resource-requests/${encodeURIComponent(id)}/action`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ action, owner_response, assigned_to, rejection_reason }) });
  loadResourceRequestsPage();
};

window.loadSalesPipelinePage = async function() {
  const el = document.getElementById('sales-pipeline-body');
  if (!el) return;
  const r = await fetch('/api/admin/gcm-ai/sales-pipeline');
  const d = await r.json();
  el.innerHTML = `<div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(170px, 1fr)); gap:8px;">` +
    (d.stages || []).map(st => `<div class="studio-panel-card" style="padding:10px;"><div style="font-size:11.5px; color:#475569; text-transform:uppercase;">${escapeHtml(st.replace(/_/g,' '))}</div><div style="font-size:20px; font-weight:800; color:#0f172a;">${d.counts?.[st]||0}</div></div>`).join('') + `</div>`;
};

window.loadMissedOpportunitiesPage = async function() {
  const el = document.getElementById('missed-opportunities-body');
  if (!el) return;
  const r = await fetch('/api/admin/gcm-ai/missed-opportunities');
  const d = await r.json();
  el.innerHTML = (d.missed_opportunities || []).map(m => `<div class="studio-panel-card">
    <strong>📞 ${escapeHtml(m.phone || m.session_id)}</strong> &bull; Agent: ${escapeHtml(m.call_agent_name||'Lalitha')} &bull; ${escapeHtml(m.started_utc||'')}
    <div style="font-size:12.5px; color:#dc2626; margin-top:4px;">Mistakes: ${escapeHtml(m.mistakes_found_json)}</div>
    <div style="font-size:12.5px; color:#15803d; margin-top:4px;">Correction: ${escapeHtml(m.self_learned_rule || 'Pending')}</div>
  </div>`).join('') || 'No missed opportunities logged.';
};



// ── P0 FIX: Authenticated Fetch + Blob Evidence Downloader, Health Table & Preview ──
window._getAuthHeaders = function() {
  const tok = localStorage.getItem('chatgcm_token') || localStorage.getItem('gcm_admin_token') || localStorage.getItem('admin_token') || '';
  return tok ? { 'Authorization': `Bearer ${tok}` } : {};
};

window.downloadAuthenticatedBlob = async function(url, filename) {
  const fb = document.getElementById('impl-evidence-feedback');
  if (fb) { fb.style.display = 'block'; fb.style.color = '#1d4ed8'; fb.textContent = `⏳ Downloading ${filename}...`; }
  try {
    const r = await fetch(url, { headers: window._getAuthHeaders(), credentials: 'include' });
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    if (!r.ok) {
      let errMsg = `HTTP ${r.status}`;
      try { const j = await r.json(); errMsg = j.error || errMsg; } catch {}
      throw new Error(errMsg);
    }
    if (ct.includes('text/html')) throw new Error('Session expired (received HTML login instead of file). Please sign in again.');
    const blob = await r.blob();
    if (!blob || blob.size === 0) throw new Error('Downloaded file is empty (0 bytes).');
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
    if (fb) { fb.style.color = '#15803d'; fb.textContent = `✅ Downloaded ${filename} (${(blob.size/1024).toFixed(1)} KB)`; }
  } catch (e) {
    if (fb) {
      fb.style.color = '#dc2626';
      fb.innerHTML = `❌ Download failed for <strong>${escapeHtml(filename)}</strong>: ${escapeHtml(e.message || e)} <button class="btn btn-xs btn-outline" onclick="downloadAuthenticatedBlob('${escapeHtml(url)}','${escapeHtml(filename)}')">Retry</button>`;
    }
  }
};

window.previewAuthenticatedEvidence = async function(filename) {
  try {
    const r = await fetch(`/api/admin/gcm-ai/evidence?file=${encodeURIComponent(filename)}`, { headers: window._getAuthHeaders(), credentials: 'include' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const txt = await r.text();
    let modal = document.getElementById('evidence-preview-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'evidence-preview-modal';
      modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.6); z-index:9999; display:flex; align-items:center; justify-content:center; padding:16px;';
      modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
      document.body.appendChild(modal);
    }
    modal.style.display = 'flex';
    modal.innerHTML = `<div style="width:min(820px,95vw); max-height:85vh; background:#fff; border-radius:12px; padding:16px; display:flex; flex-direction:column; gap:10px;">
      <div style="display:flex; justify-content:space-between; align-items:center;"><strong>👁️ Preview: ${escapeHtml(filename)}</strong><button class="btn btn-xs btn-outline" onclick="document.getElementById('evidence-preview-modal').style.display='none'">Close</button></div>
      <pre style="margin:0; overflow:auto; background:#f8fafc; padding:12px; border-radius:8px; border:1px solid #e2e8f0; font-size:11.5px; white-space:pre-wrap;">${escapeHtml(txt.slice(0, 12000))}</pre>
    </div>`;
  } catch (e) {
    alert('Preview failed: ' + (e.message || e));
  }
};

window.renderEvidenceHealthSection = async function() {
  const sumEl = document.getElementById('impl-status-summary');
  if (!sumEl) return;
  let box = document.getElementById('impl-evidence-downloads');
  if (!box) {
    box = document.createElement('div');
    box.id = 'impl-evidence-downloads';
    box.style.cssText = 'margin-top:12px; padding:12px; background:#fff; border:1px solid #e2e8f0; border-radius:10px;';
    sumEl.appendChild(box);
  }
  box.innerHTML = '<div style="font-size:12.5px; color:#64748b;">Checking evidence file health...</div>';
  try {
    const r = await fetch('/api/admin/gcm-ai/evidence-status', { headers: window._getAuthHeaders(), credentials: 'include' });
    const d = await r.json();
    if (!d.success) throw new Error(d.error || 'Failed to load evidence status');
    const today = new Date().toISOString().slice(0, 10);
    const zipName = `ChatGCM_Phase6_Final_Evidence_${today}.zip`;
    box.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
        <div><strong>🔐 Authenticated Evidence Downloads (Redacted)</strong> &bull; Available: <strong>${d.available_count}/${d.total}</strong></div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <button type="button" class="btn btn-xs btn-primary" onclick="downloadAuthenticatedBlob('/api/admin/gcm-ai/evidence-zip', '${zipName}')">📦 Download All Evidence (ZIP)</button>
          <button type="button" class="btn btn-xs btn-outline" onclick="renderEvidenceHealthSection()">🔄 Refresh File Status</button>
        </div>
      </div>
      <div id="impl-evidence-feedback" style="display:none; font-size:12.5px; font-weight:600; margin-bottom:8px;"></div>
      <div style="overflow-x:auto;">
        <table style="width:100%; border-collapse:collapse; font-size:12px;">
          <thead><tr style="background:#f1f5f9; text-align:left;"><th style="padding:6px;">File Name</th><th style="padding:6px;">Size</th><th style="padding:6px;">Generated</th><th style="padding:6px;">Status</th><th style="padding:6px;">Actions</th></tr></thead>
          <tbody>${(d.files || []).map(f => `<tr style="border-top:1px solid #e2e8f0;">
            <td style="padding:6px; font-family:monospace;">${escapeHtml(f.filename)}</td>
            <td style="padding:6px;">${f.size_bytes ? (f.size_bytes/1024).toFixed(1) + ' KB' : '0 B'}</td>
            <td style="padding:6px;">${f.generated_at ? escapeHtml(f.generated_at.replace('T',' ').slice(0,19)) : '—'}</td>
            <td style="padding:6px;"><span class="badge badge-${f.status==='Available'?'green':'danger'}">${escapeHtml(f.status)}</span></td>
            <td style="padding:6px; display:flex; gap:4px;">
              <button type="button" class="btn btn-xs btn-primary" ${f.status!=='Available'?'disabled':''} onclick="downloadAuthenticatedBlob('/api/admin/gcm-ai/evidence?file=${encodeURIComponent(f.filename)}', '${escapeHtml(f.filename)}')">⬇ Download</button>
              <button type="button" class="btn btn-xs btn-outline" ${f.status!=='Available'?'disabled':''} onclick="previewAuthenticatedEvidence('${escapeHtml(f.filename)}')">👁️ Preview</button>
            </td>
          </tr>`).join('')}</tbody>
        </table>
      </div>`;
  } catch (e) {
    box.innerHTML = `<div style="color:#dc2626; font-size:12.5px;">Failed to load evidence status: ${escapeHtml(e.message || e)}</div>`;
  }
};

(function(){
  const baseLoad = window.loadImplementationStatusPage;
  window.loadImplementationStatusPage = async function(filterStatus = 'ALL') {
    if (baseLoad) await baseLoad(filterStatus);
    await window.renderEvidenceHealthSection();
  };
})();

window.loadDevMonitorPage = async function() {
  const box = document.getElementById('dev-monitor-body');
  if (!box) return;
  box.innerHTML = '<div style="padding:14px; color:#64748b;">Loading real-time development &amp; deployment status...</div>';
  try {
    const r = await fetch('/api/admin/dev-monitor');
    const d = await r.json();
    if (!d.success) throw new Error(d.error || 'Failed to load monitor');
    const badgeColor = (st) => {
      if (st === 'GREEN') return 'background:#dcfce7; color:#166534; border:1px solid #86efac;';
      if (st === 'YELLOW') return 'background:#fef9c3; color:#854d0e; border:1px solid #fde047;';
      if (st === 'RED') return 'background:#fee2e2; color:#991b1b; border:1px solid #fca5a5;';
      return 'background:#f1f5f9; color:#475569; border:1px solid #cbd5e1;';
    };
    const ind = d.indicators || {};
    const v = d.versions || {};
    const t = d.tracker || {};
    box.innerHTML = `
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:10px;">
        ${Object.entries(ind).map(([k, val]) => `
          <div style="background:#fff; border:1px solid #e2e8f0; border-radius:10px; padding:12px;">
            <div style="font-size:11.5px; color:#64748b; text-transform:uppercase;">${escapeHtml(k)}</div>
            <div style="margin-top:6px;"><span style="padding:3px 10px; border-radius:999px; font-size:12px; font-weight:700; ${badgeColor(val)}">${escapeHtml(val)}</span></div>
          </div>
        `).join('')}
      </div>
      <div style="background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:14px;">
        <h3 style="margin:0 0 10px; font-size:15px;">GitHub &amp; Build Version Reconciliation</h3>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:8px; font-size:12.5px;">
          <div><strong>Branch:</strong> <code>${escapeHtml(v.currentBranch || 'unavailable')}</code></div>
          <div><strong>Current Commit:</strong> <code>${escapeHtml(v.currentBranchCommit || 'unavailable')}</code></div>
          <div><strong>Main Commit:</strong> <code>${escapeHtml(v.latestMainCommit || 'unavailable')}</code></div>
          <div><strong>Uncommitted Changes:</strong> ${v.uncommittedChanges === null ? 'unavailable' : v.uncommittedChanges}</div>
          <div><strong>Staging Commit:</strong> <code>${escapeHtml(v.stagingCommit || 'not deployed')}</code></div>
          <div><strong>Production Commit:</strong> <code>${escapeHtml(v.productionBackendCommit || 'not deployed')}</code></div>
          <div><strong>Android Version:</strong> ${escapeHtml(v.androidVersionName || 'N/A')} (code ${escapeHtml(String(v.androidVersionCode ?? 'N/A'))})</div>
          <div><strong>Android Checksum:</strong> <code>${escapeHtml(v.androidReleaseChecksum || 'pending CI artifact')}</code></div>
        </div>
      </div>
      <div style="background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:14px;">
        <h3 style="margin:0 0 10px; font-size:15px;">Master Issue &amp; Requirements Tracker (${t.totalItems || 0} items)</h3>
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:10px; font-size:12px;">
          ${Object.entries(t.counts || {}).map(([k, cnt]) => `<span style="background:#f8fafc; border:1px solid #e2e8f0; padding:4px 10px; border-radius:999px;"><strong>${escapeHtml(k)}:</strong> ${cnt}</span>`).join('')}
        </div>
        <div style="max-height:320px; overflow:auto;">
          <table style="width:100%; border-collapse:collapse; font-size:12px;">
            <thead><tr style="background:#f8fafc; text-align:left;"><th style="padding:6px;">ID</th><th style="padding:6px;">Category</th><th style="padding:6px;">Status</th><th style="padding:6px;">Description</th></tr></thead>
            <tbody>${(t.items || []).map((it) => `
              <tr style="border-top:1px solid #e2e8f0;">
                <td style="padding:6px; font-weight:700;">${escapeHtml(it.id)}</td>
                <td style="padding:6px;">${escapeHtml(it.category)}</td>
                <td style="padding:6px;"><strong>${escapeHtml(it.status)}</strong></td>
                <td style="padding:6px;">${escapeHtml(it.description)}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  } catch (err) {
    box.innerHTML = `<div style="color:#dc2626; padding:12px;">Failed to load Development Monitor: ${escapeHtml(err.message || err)}</div>`;
  }
};
