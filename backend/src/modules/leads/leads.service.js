import { executeQuery, isUsingFallback, getMemoryStore, saveMemoryStore } from '../../database/db.js';

let leadTablesReady = false;

export async function ensureLeadTables() {
  if (leadTablesReady || isUsingFallback()) return;
  await executeQuery(`
    CREATE TABLE IF NOT EXISTS leads (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      business_id BIGINT UNSIGNED NOT NULL,
      name VARCHAR(150) NOT NULL DEFAULT 'Unnamed',
      phone VARCHAR(40) NOT NULL,
      email VARCHAR(180) NULL,
      status VARCHAR(60) NOT NULL DEFAULT 'New Lead',
      source VARCHAR(60) NOT NULL DEFAULT 'Manual',
      campaign_name VARCHAR(150) NULL,
      assigned_to BIGINT UNSIGNED NULL,
      state VARCHAR(100) NULL,
      district VARCHAR(100) NULL,
      company VARCHAR(150) NULL,
      dl_number VARCHAR(100) NULL,
      gst_number VARCHAR(60) NULL,
      notes TEXT NULL,
      next_followup_at DATETIME NULL,
      created_by BIGINT UNSIGNED NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_leads_biz (business_id),
      INDEX idx_leads_status (business_id, status),
      INDEX idx_leads_phone (business_id, phone)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await executeQuery(`
    CREATE TABLE IF NOT EXISTS lead_activities (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      lead_id BIGINT UNSIGNED NOT NULL,
      business_id BIGINT UNSIGNED NOT NULL,
      activity_type VARCHAR(50) NOT NULL DEFAULT 'note',
      title VARCHAR(255) NOT NULL,
      description TEXT NULL,
      created_by BIGINT UNSIGNED NULL,
      created_by_name VARCHAR(150) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_lead_act (lead_id, business_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await executeQuery(`
    CREATE TABLE IF NOT EXISTS lead_management_configs (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      business_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
      config_type ENUM('status', 'source', 'keyword') NOT NULL,
      name VARCHAR(120) NOT NULL,
      color VARCHAR(30) NULL DEFAULT '#0066FF',
      sort_order INT NOT NULL DEFAULT 0,
      is_locked TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_lead_cfg (business_id, config_type, sort_order)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  leadTablesReady = true;
}

export async function listLeads(businessId, filters = {}) {
  await ensureLeadTables();
  const numBiz = Number(businessId);

  const conditions = ['l.business_id = ?'];
  const params = [numBiz];

  const parseMulti = (val) => {
    if (!val || val === 'all') return [];
    const arr = Array.isArray(val) ? val : String(val).split(',');
    return [...new Set(arr.map(v => String(v).trim()).filter(v => v && v !== 'all'))];
  };

  if (filters.search) {
    const q = `%${String(filters.search).trim().toLowerCase()}%`;
    conditions.push('(LOWER(l.name) LIKE ? OR LOWER(l.phone) LIKE ? OR LOWER(COALESCE(l.email, "")) LIKE ? OR LOWER(COALESCE(l.company, "")) LIKE ?)');
    params.push(q, q, q, q);
  }

  const filterStatuses = parseMulti(filters.status);
  if (filterStatuses.length > 0) {
    conditions.push(`l.status IN (${filterStatuses.map(() => '?').join(',')})`);
    params.push(...filterStatuses);
  }

  const filterSources = parseMulti(filters.source);
  if (filterSources.length > 0) {
    conditions.push(`l.source IN (${filterSources.map(() => '?').join(',')})`);
    params.push(...filterSources);
  }

  const filterCampaigns = parseMulti(filters.campaign);
  if (filterCampaigns.length > 0) {
    conditions.push(`l.campaign_name IN (${filterCampaigns.map(() => '?').join(',')})`);
    params.push(...filterCampaigns);
  }

  const filterAssignees = parseMulti(filters.assignedTo);
  if (filterAssignees.length > 0) {
    const hasUnassigned = filterAssignees.includes('unassigned');
    const numericIds = filterAssignees.filter(a => a !== 'unassigned').map(Number).filter(n => Number.isFinite(n) && n > 0);
    if (hasUnassigned && numericIds.length > 0) {
      conditions.push(`(l.assigned_to IS NULL OR l.assigned_to IN (${numericIds.map(() => '?').join(',')}))`);
      params.push(...numericIds);
    } else if (hasUnassigned) {
      conditions.push('l.assigned_to IS NULL');
    } else if (numericIds.length > 0) {
      conditions.push(`l.assigned_to IN (${numericIds.map(() => '?').join(',')})`);
      params.push(...numericIds);
    }
  }

  const filterStates = parseMulti(filters.state);
  if (filterStates.length > 0) {
    conditions.push(`l.state IN (${filterStates.map(() => '?').join(',')})`);
    params.push(...filterStates);
  }

  const filterDistricts = parseMulti(filters.district);
  if (filterDistricts.length > 0) {
    conditions.push(`l.district IN (${filterDistricts.map(() => '?').join(',')})`);
    params.push(...filterDistricts);
  }
  if (filters.dateFrom) {
    conditions.push('DATE(l.created_at) >= ?');
    params.push(filters.dateFrom);
  }
  if (filters.dateTo) {
    conditions.push('DATE(l.created_at) <= ?');
    params.push(filters.dateTo);
  }

  const whereSql = conditions.join(' AND ');
  const leads = await executeQuery(
    `SELECT l.*,
            au.name AS assigned_to_name,
            cu.name AS created_by_name
     FROM leads l
     LEFT JOIN users au ON au.id = l.assigned_to
     LEFT JOIN users cu ON cu.id = l.created_by
     WHERE ${whereSql}
     ORDER BY l.created_at DESC
     LIMIT 500`,
    params
  );

  const [statsRow] = await executeQuery(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN status IN ('New Lead', 'Callback Requested') THEN 1 ELSE 0 END) AS newAndCallback,
       SUM(CASE WHEN status IN ('Qualified', 'Converted') THEN 1 ELSE 0 END) AS qualifiedAndConverted,
       SUM(CASE WHEN assigned_to IS NOT NULL THEN 1 ELSE 0 END) AS assigned
     FROM leads
     WHERE business_id = ?`,
    [numBiz]
  );

  const [metaRows, agentsRows] = await Promise.all([
    executeQuery(
      `SELECT DISTINCT campaign_name, state, district FROM leads WHERE business_id = ?`,
      [numBiz]
    ),
    executeQuery(
      `SELECT id, name, role FROM users WHERE business_id = ? AND status = 'active' ORDER BY name ASC`,
      [numBiz]
    ).catch(() => [])
  ]);

  const campaigns = [...new Set(metaRows.map(r => r.campaign_name).filter(Boolean))];
  const states = [...new Set(metaRows.map(r => r.state).filter(Boolean))];
  const districts = [...new Set(metaRows.map(r => r.district).filter(Boolean))];

  return {
    leads,
    stats: {
      total: Number(statsRow?.total || 0),
      newAndCallback: Number(statsRow?.newAndCallback || 0),
      qualifiedAndConverted: Number(statsRow?.qualifiedAndConverted || 0),
      assigned: Number(statsRow?.assigned || 0)
    },
    filterOptions: {
      campaigns,
      states,
      districts,
      agents: agentsRows
    }
  };
}

export async function getLeadById(businessId, leadId) {
  await ensureLeadTables();
  const rows = await executeQuery(
    `SELECT l.*,
            au.name AS assigned_to_name,
            cu.name AS created_by_name
     FROM leads l
     LEFT JOIN users au ON au.id = l.assigned_to
     LEFT JOIN users cu ON cu.id = l.created_by
     WHERE l.id = ? AND l.business_id = ?
     LIMIT 1`,
    [Number(leadId), Number(businessId)]
  );
  if (!rows[0]) return null;

  const activities = await executeQuery(
    `SELECT * FROM lead_activities
     WHERE lead_id = ? AND business_id = ?
     ORDER BY created_at DESC, id DESC`,
    [Number(leadId), Number(businessId)]
  );

  return { lead: rows[0], activities };
}

export async function createLead(businessId, user, payload) {
  await ensureLeadTables();
  const numBiz = Number(businessId);
  const name = String(payload.name || '').trim() || 'Unnamed';
  const phone = String(payload.phone || '').trim();
  const status = payload.status || 'New Lead';
  const source = payload.source || 'Manual';

  const res = await executeQuery(
    `INSERT INTO leads
      (business_id, name, phone, email, status, source, campaign_name, assigned_to, state, district, company, dl_number, gst_number, notes, next_followup_at, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      numBiz,
      name,
      phone,
      payload.email || null,
      status,
      source,
      payload.campaign_name || null,
      payload.assigned_to ? Number(payload.assigned_to) : null,
      payload.state || null,
      payload.district || null,
      payload.company || null,
      payload.dl_number || null,
      payload.gst_number || null,
      payload.notes || null,
      payload.next_followup_at || null,
      user?.id || null
    ]
  );

  await executeQuery(
    `INSERT INTO lead_activities (lead_id, business_id, activity_type, title, description, created_by, created_by_name)
     VALUES (?, ?, 'created', ?, ?, ?, ?)`,
    [
      res.insertId,
      numBiz,
      `Lead created as ${status} from ${source}`,
      payload.notes || `Added via ${source}`,
      user?.id || null,
      user?.name || 'System'
    ]
  );

  return getLeadById(numBiz, res.insertId);
}

export async function updateLead(businessId, leadId, user, payload) {
  await ensureLeadTables();
  const existingData = await getLeadById(businessId, leadId);
  if (!existingData) return null;
  const ex = existingData.lead;

  const next = {
    name: payload.name !== undefined ? (String(payload.name).trim() || 'Unnamed') : ex.name,
    phone: payload.phone !== undefined ? String(payload.phone).trim() : ex.phone,
    email: payload.email !== undefined ? (payload.email || null) : ex.email,
    status: payload.status !== undefined ? payload.status : ex.status,
    source: payload.source !== undefined ? payload.source : ex.source,
    campaign_name: payload.campaign_name !== undefined ? (payload.campaign_name || null) : ex.campaign_name,
    assigned_to: payload.assigned_to !== undefined ? (payload.assigned_to ? Number(payload.assigned_to) : null) : ex.assigned_to,
    state: payload.state !== undefined ? (payload.state || null) : ex.state,
    district: payload.district !== undefined ? (payload.district || null) : ex.district,
    company: payload.company !== undefined ? (payload.company || null) : ex.company,
    dl_number: payload.dl_number !== undefined ? (payload.dl_number || null) : ex.dl_number,
    gst_number: payload.gst_number !== undefined ? (payload.gst_number || null) : ex.gst_number,
    next_followup_at: payload.next_followup_at !== undefined ? (payload.next_followup_at || null) : ex.next_followup_at
  };

  await executeQuery(
    `UPDATE leads
     SET name = ?, phone = ?, email = ?, status = ?, source = ?, campaign_name = ?,
         assigned_to = ?, state = ?, district = ?, company = ?, dl_number = ?, gst_number = ?, next_followup_at = ?
     WHERE id = ? AND business_id = ?`,
    [
      next.name, next.phone, next.email, next.status, next.source, next.campaign_name,
      next.assigned_to, next.state, next.district, next.company, next.dl_number, next.gst_number, next.next_followup_at,
      Number(leadId), Number(businessId)
    ]
  );

  if (payload.status !== undefined && payload.status !== ex.status) {
    await executeQuery(
      `INSERT INTO lead_activities (lead_id, business_id, activity_type, title, description, created_by, created_by_name)
       VALUES (?, ?, 'status_change', ?, ?, ?, ?)`,
      [
        Number(leadId),
        Number(businessId),
        `Status changed from ${ex.status} to ${next.status}`,
        'Updated in Lead Manager',
        user?.id || null,
        user?.name || 'System'
      ]
    );
  } else if (payload.assigned_to !== undefined && Number(payload.assigned_to || 0) !== Number(ex.assigned_to || 0)) {
    await executeQuery(
      `INSERT INTO lead_activities (lead_id, business_id, activity_type, title, description, created_by, created_by_name)
       VALUES (?, ?, 'assigned', ?, ?, ?, ?)`,
      [
        Number(leadId),
        Number(businessId),
        next.assigned_to ? 'Lead owner updated' : 'Lead unassigned',
        'Assignment updated in Lead Manager',
        user?.id || null,
        user?.name || 'System'
      ]
    );
  }

  return getLeadById(businessId, leadId);
}

export async function addFollowup(businessId, leadId, user, { title, description, next_followup_at }) {
  await ensureLeadTables();
  const existingData = await getLeadById(businessId, leadId);
  if (!existingData) return null;

  await executeQuery(
    `INSERT INTO lead_activities (lead_id, business_id, activity_type, title, description, created_by, created_by_name)
     VALUES (?, ?, 'followup', ?, ?, ?, ?)`,
    [
      Number(leadId),
      Number(businessId),
      title || 'Follow-up added',
      description || '',
      user?.id || null,
      user?.name || 'System'
    ]
  );

  if (next_followup_at) {
    await executeQuery(
      `UPDATE leads SET next_followup_at = ? WHERE id = ? AND business_id = ?`,
      [next_followup_at, Number(leadId), Number(businessId)]
    );
  }

  return getLeadById(businessId, leadId);
}

export async function deleteLead(businessId, leadId) {
  await ensureLeadTables();
  await executeQuery('DELETE FROM lead_activities WHERE lead_id = ? AND business_id = ?', [Number(leadId), Number(businessId)]);
  const res = await executeQuery('DELETE FROM leads WHERE id = ? AND business_id = ?', [Number(leadId), Number(businessId)]);
  return res.affectedRows > 0;
}

const PLATFORM_DEFAULT_CONFIGS = [
  // Statuses
  { config_type: 'status', name: 'New Lead', color: '#2563EB', sort_order: 0, is_locked: 1 },
  { config_type: 'status', name: 'Grey Lead', color: '#94A3B8', sort_order: 1, is_locked: 1 },
  { config_type: 'status', name: 'Followup', color: '#F59E0B', sort_order: 2, is_locked: 0 },
  { config_type: 'status', name: 'Converted', color: '#10B981', sort_order: 3, is_locked: 1 },
  { config_type: 'status', name: 'Not Interested', color: '#EF4444', sort_order: 4, is_locked: 0 },
  { config_type: 'status', name: 'Dead Lead', color: '#475569', sort_order: 5, is_locked: 0 },
  { config_type: 'status', name: 'Callback Requested', color: '#F97316', sort_order: 6, is_locked: 1 },
  // Sources
  { config_type: 'source', name: 'Facebook', color: '#0066FF', sort_order: 0, is_locked: 0 },
  { config_type: 'source', name: 'WhatsApp', color: '#10B981', sort_order: 1, is_locked: 1 },
  { config_type: 'source', name: 'AI Agent', color: '#0284C7', sort_order: 2, is_locked: 0 },
  { config_type: 'source', name: 'Campaign', color: '#0048E8', sort_order: 3, is_locked: 0 },
  { config_type: 'source', name: 'Direct/Website', color: '#64748B', sort_order: 4, is_locked: 0 },
  // Capture Keywords
  { config_type: 'keyword', name: 'interested', color: '#0066FF', sort_order: 0, is_locked: 0 },
  { config_type: 'keyword', name: 'price', color: '#0066FF', sort_order: 1, is_locked: 0 },
  { config_type: 'keyword', name: 'rate', color: '#0066FF', sort_order: 2, is_locked: 0 },
  { config_type: 'keyword', name: 'quotation', color: '#0066FF', sort_order: 3, is_locked: 0 },
  { config_type: 'keyword', name: 'details', color: '#0066FF', sort_order: 4, is_locked: 0 },
  { config_type: 'keyword', name: 'call me', color: '#0066FF', sort_order: 5, is_locked: 0 },
  { config_type: 'keyword', name: 'helpful', color: '#0066FF', sort_order: 6, is_locked: 0 }
];

async function ensureDefaultConfigsForScope(targetBusinessId) {
  await ensureLeadTables();
  const numBiz = Number(targetBusinessId || 0);

  // Ensure platform defaults (business_id = 0) exist first
  const [defCountRow] = await executeQuery(
    'SELECT COUNT(*) AS cnt FROM lead_management_configs WHERE business_id = 0'
  );
  if (Number(defCountRow?.cnt || 0) === 0) {
    for (const item of PLATFORM_DEFAULT_CONFIGS) {
      await executeQuery(
        `INSERT INTO lead_management_configs (business_id, config_type, name, color, sort_order, is_locked)
         VALUES (0, ?, ?, ?, ?, ?)`,
        [item.config_type, item.name, item.color, item.sort_order, item.is_locked]
      );
    }
  }

  if (numBiz > 0) {
    const [bizCountRow] = await executeQuery(
      'SELECT COUNT(*) AS cnt FROM lead_management_configs WHERE business_id = ?',
      [numBiz]
    );
    if (Number(bizCountRow?.cnt || 0) === 0) {
      await executeQuery(
        `INSERT INTO lead_management_configs (business_id, config_type, name, color, sort_order, is_locked)
         SELECT ?, config_type, name, color, sort_order, is_locked
         FROM lead_management_configs
         WHERE business_id = 0`,
        [numBiz]
      );
    }
  }
}

export async function getLeadConfigs(targetBusinessId) {
  await ensureDefaultConfigsForScope(targetBusinessId);
  const rows = await executeQuery(
    `SELECT id, business_id, config_type, name, color, sort_order, is_locked
     FROM lead_management_configs
     WHERE business_id = ?
     ORDER BY config_type ASC, sort_order ASC, id ASC`,
    [Number(targetBusinessId || 0)]
  );
  return {
    statuses: rows.filter(r => r.config_type === 'status'),
    sources: rows.filter(r => r.config_type === 'source'),
    keywords: rows.filter(r => r.config_type === 'keyword')
  };
}

export async function createLeadConfig(targetBusinessId, { config_type, name, color = '#0066FF', sort_order }) {
  await ensureDefaultConfigsForScope(targetBusinessId);
  const numBiz = Number(targetBusinessId || 0);
  const cleanName = String(name || '').trim();
  if (!cleanName) {
    const err = new Error('Name is required');
    err.statusCode = 400;
    throw err;
  }

  let orderVal = sort_order !== undefined && sort_order !== '' ? Number(sort_order) : null;
  if (orderVal === null || Number.isNaN(orderVal)) {
    const [maxRow] = await executeQuery(
      'SELECT COALESCE(MAX(sort_order), -1) AS maxOrd FROM lead_management_configs WHERE business_id = ? AND config_type = ?',
      [numBiz, config_type]
    );
    orderVal = Number(maxRow?.maxOrd ?? -1) + 1;
  }

  const res = await executeQuery(
    `INSERT INTO lead_management_configs (business_id, config_type, name, color, sort_order, is_locked)
     VALUES (?, ?, ?, ?, ?, 0)`,
    [numBiz, config_type, cleanName, color || '#0066FF', orderVal]
  );
  const rows = await executeQuery('SELECT * FROM lead_management_configs WHERE id = ? LIMIT 1', [res.insertId]);
  return rows[0];
}

export async function updateLeadConfig(targetBusinessId, configId, { name, color, sort_order }) {
  await ensureLeadTables();
  const rows = await executeQuery(
    'SELECT * FROM lead_management_configs WHERE id = ? AND business_id = ? LIMIT 1',
    [Number(configId), Number(targetBusinessId || 0)]
  );
  if (!rows[0]) return null;
  const ex = rows[0];
  await executeQuery(
    `UPDATE lead_management_configs
     SET name = ?, color = ?, sort_order = ?
     WHERE id = ? AND business_id = ?`,
    [
      name !== undefined ? String(name).trim() : ex.name,
      color !== undefined ? color : ex.color,
      sort_order !== undefined && sort_order !== '' ? Number(sort_order) : ex.sort_order,
      Number(configId),
      Number(targetBusinessId || 0)
    ]
  );
  const updated = await executeQuery('SELECT * FROM lead_management_configs WHERE id = ? LIMIT 1', [Number(configId)]);
  return updated[0];
}

export async function deleteLeadConfig(targetBusinessId, configId) {
  await ensureLeadTables();
  const rows = await executeQuery(
    'SELECT * FROM lead_management_configs WHERE id = ? AND business_id = ? LIMIT 1',
    [Number(configId), Number(targetBusinessId || 0)]
  );
  if (!rows[0]) return { found: false };
  if (Number(rows[0].is_locked) === 1) {
    const err = new Error('This system item can be renamed but not deleted.');
    err.statusCode = 400;
    throw err;
  }
  await executeQuery('DELETE FROM lead_management_configs WHERE id = ? AND business_id = ?', [Number(configId), Number(targetBusinessId || 0)]);
  return { found: true, deleted: true };
}

export async function captureLeadByKeyword({ businessId, phone, contactName, messageText }) {
  if (!businessId || !phone || !messageText) return null;
  const text = String(messageText || '').trim();
  if (!text) return null;

  const { keywords, statuses, sources } = await getLeadConfigs(businessId);
  const escapeReg = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matchedKw = keywords.find(kw => {
    const term = String(kw.name || '').trim();
    if (!term) return false;
    const re = new RegExp(`\\b${escapeReg(term)}\\b`, 'i');
    return re.test(text);
  });
  if (!matchedKw) return null;

  const cleanPhone = String(phone).trim();
  const existing = await executeQuery(
    'SELECT id FROM leads WHERE business_id = ? AND phone = ? LIMIT 1',
    [Number(businessId), cleanPhone]
  );
  if (existing && existing.length > 0) return null;

  const greyStatus = statuses.find(s => s.sort_order === 1)?.name || 'Grey Lead';
  const waSource = sources.find(s => s.name.toLowerCase().includes('whatsapp'))?.name || 'WhatsApp';

  return createLead(businessId, { id: null, name: 'WhatsApp Auto-Capture' }, {
    name: contactName || `Lead ${cleanPhone.slice(-4)}`,
    phone: cleanPhone,
    status: greyStatus,
    source: waSource,
    notes: `Auto-captured via keyword "${matchedKw.name}" from WhatsApp reply: "${text.slice(0, 120)}"`
  });
}
