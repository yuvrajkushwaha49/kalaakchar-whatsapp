import fs from 'fs';
import path from 'path';
import { executeQuery, isUsingFallback, getMemoryStore, saveMemoryStore } from '../../database/db.js';

export const MEDIA_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'media');
if (!fs.existsSync(MEDIA_UPLOAD_DIR)) {
  fs.mkdirSync(MEDIA_UPLOAD_DIR, { recursive: true });
}

let tableEnsured = false;

export async function ensureMediaLibraryTable() {
  if (tableEnsured || isUsingFallback()) return;
  await executeQuery(`
    CREATE TABLE IF NOT EXISTS media_library (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      business_id INT UNSIGNED NOT NULL,
      title VARCHAR(200) NOT NULL,
      original_name VARCHAR(255) NOT NULL,
      filename VARCHAR(255) NOT NULL,
      media_type ENUM('image', 'video', 'document') NOT NULL DEFAULT 'image',
      mime_type VARCHAR(120) NOT NULL,
      size_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
      url_path VARCHAR(500) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_media_biz_type (business_id, media_type)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  tableEnsured = true;
}

export function detectMediaType(mimeType = '', ext = '') {
  const m = String(mimeType).toLowerCase();
  const e = String(ext).toLowerCase();
  if (m.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.webp'].includes(e)) return 'image';
  if (m.startsWith('video/') || ['.mp4', '.3gp'].includes(e)) return 'video';
  return 'document';
}

function formatRecord(row, baseUrl = '') {
  if (!row) return null;
  const cleanBase = String(baseUrl || '').replace(/\/+$/, '');
  const servedPath = row.filename ? `/api/media/file/${encodeURIComponent(row.filename)}` : row.url_path;
  return {
    ...row,
    size_bytes: Number(row.size_bytes || 0),
    url: `${cleanBase}${servedPath}`
  };
}

export async function listMedia(businessId, { type = '', search = '', baseUrl = '' } = {}) {
  await ensureMediaLibraryTable();
  const numBiz = Number(businessId);
  const cleanType = String(type || '').toLowerCase();
  const cleanSearch = String(search || '').trim().toLowerCase();

  if (isUsingFallback()) {
    const store = getMemoryStore();
    let rows = (store.media_library || []).filter((m) => Number(m.business_id) === numBiz);
    if (['image', 'video', 'document'].includes(cleanType)) {
      rows = rows.filter((m) => m.media_type === cleanType);
    }
    if (cleanSearch) {
      rows = rows.filter(
        (m) =>
          String(m.title || '').toLowerCase().includes(cleanSearch) ||
          String(m.original_name || '').toLowerCase().includes(cleanSearch)
      );
    }
    return rows.sort((a, b) => Number(b.id) - Number(a.id)).map((r) => formatRecord(r, baseUrl));
  }

  let sql = 'SELECT * FROM media_library WHERE business_id = ?';
  const params = [numBiz];
  if (['image', 'video', 'document'].includes(cleanType)) {
    sql += ' AND media_type = ?';
    params.push(cleanType);
  }
  if (cleanSearch) {
    sql += ' AND (LOWER(title) LIKE ? OR LOWER(original_name) LIKE ?)';
    params.push(`%${cleanSearch}%`, `%${cleanSearch}%`);
  }
  sql += ' ORDER BY id DESC';

  const rows = await executeQuery(sql, params);
  return (rows || []).map((r) => formatRecord(r, baseUrl));
}

export async function createMediaRecord(businessId, { title, file, baseUrl = '' }) {
  await ensureMediaLibraryTable();
  const numBiz = Number(businessId);
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mediaType = detectMediaType(file.mimetype, ext);
  const cleanTitle = String(title || file.originalname || 'Untitled Media').trim().slice(0, 200);
  const urlPath = `/api/media/file/${file.filename}`;

  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.media_library) store.media_library = [];
    const nextId = (store.media_library.reduce((m, r) => Math.max(m, Number(r.id || 0)), 0) || 0) + 1;
    const rec = {
      id: nextId,
      business_id: numBiz,
      title: cleanTitle,
      original_name: file.originalname,
      filename: file.filename,
      media_type: mediaType,
      mime_type: file.mimetype,
      size_bytes: file.size || 0,
      url_path: urlPath,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    store.media_library.push(rec);
    saveMemoryStore();
    return formatRecord(rec, baseUrl);
  }

  const ins = await executeQuery(
    `INSERT INTO media_library (business_id, title, original_name, filename, media_type, mime_type, size_bytes, url_path)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [numBiz, cleanTitle, file.originalname, file.filename, mediaType, file.mimetype, file.size || 0, urlPath]
  );
  const rows = await executeQuery('SELECT * FROM media_library WHERE id = ? LIMIT 1', [ins.insertId]);
  return formatRecord(rows[0], baseUrl);
}

export async function updateMediaTitle(businessId, mediaId, { title, baseUrl = '' }) {
  await ensureMediaLibraryTable();
  const numBiz = Number(businessId);
  const numId = Number(mediaId);
  const cleanTitle = String(title || '').trim().slice(0, 200);
  if (!cleanTitle) {
    const err = new Error('Title is required');
    err.statusCode = 400;
    throw err;
  }

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const rec = (store.media_library || []).find((m) => Number(m.id) === numId && Number(m.business_id) === numBiz);
    if (!rec) return null;
    rec.title = cleanTitle;
    rec.updated_at = new Date().toISOString();
    saveMemoryStore();
    return formatRecord(rec, baseUrl);
  }

  await executeQuery('UPDATE media_library SET title = ?, updated_at = NOW() WHERE id = ? AND business_id = ?', [
    cleanTitle,
    numId,
    numBiz
  ]);
  const rows = await executeQuery('SELECT * FROM media_library WHERE id = ? AND business_id = ? LIMIT 1', [numId, numBiz]);
  return rows[0] ? formatRecord(rows[0], baseUrl) : null;
}

export async function deleteMedia(businessId, mediaId) {
  await ensureMediaLibraryTable();
  const numBiz = Number(businessId);
  const numId = Number(mediaId);

  let record = null;
  if (isUsingFallback()) {
    const store = getMemoryStore();
    const idx = (store.media_library || []).findIndex((m) => Number(m.id) === numId && Number(m.business_id) === numBiz);
    if (idx === -1) return false;
    record = store.media_library[idx];
    store.media_library.splice(idx, 1);
    saveMemoryStore();
  } else {
    const rows = await executeQuery('SELECT * FROM media_library WHERE id = ? AND business_id = ? LIMIT 1', [
      numId,
      numBiz
    ]);
    if (!rows || rows.length === 0) return false;
    record = rows[0];
    await executeQuery('DELETE FROM media_library WHERE id = ? AND business_id = ?', [numId, numBiz]);
  }

  if (record?.filename) {
    const filePath = path.join(MEDIA_UPLOAD_DIR, record.filename);
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch {
      // Ignore disk unlink errors
    }
  }
  return true;
}
