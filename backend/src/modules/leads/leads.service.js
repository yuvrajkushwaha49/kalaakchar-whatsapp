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

  leadTablesReady = true;
}

export async function listLeads(businessId, filters = {}) {
  await ensureLeadTables();
  const numBiz = Number(businessId);

  const conditions = ['l.business_id = ?'];
  const params = [numBiz];

  if (filters.search) {
    const q = `%${String(filters.search).trim().toLowerCase()}%`;
    conditions.push('(LOWER(l.name) LIKE ? OR LOWER(l.phone) LIKE ? OR LOWER(COALESCE(l.email, "")) LIKE ? OR LOWER(COALESCE(l.company, "")) LIKE ?)');
    params.push(q, q, q, q);
  }
  if (filters.status && filters.status !== 'all') {
    conditions.push('l.status = ?');
    params.push(filters.status);
  }
  if (filters.source && filters.source !== 'all') {
    conditions.push('l.source = ?');
    params.push(filters.source);
  }
  if (filters.campaign && filters.campaign !== 'all') {
    conditions.push('l.campaign_name = ?');
    params.push(filters.campaign);
  }
  if (filters.assignedTo && filters.assignedTo !== 'all') {
    if (filters.assignedTo === 'unassigned') {
      conditions.push('l.assigned_to IS NULL');
    } else {
      conditions.push('l.assigned_to = ?');
      params.push(Number(filters.assignedTo));
    }
  }
  if (filters.state && filters.state !== 'all') {
    conditions.push('l.state = ?');
    params.push(filters.state);
  }
  if (filters.district && filters.district !== 'all') {
    conditions.push('l.district = ?');
    params.push(filters.district);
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
