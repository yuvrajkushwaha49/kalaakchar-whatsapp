import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { authenticate } from '../../middleware/auth.js';
import { requireTenant, requireRole } from '../../middleware/tenant.js';
import * as mediaService from './media.service.js';

const router = Router();

// Public file serving route (so <img>, <video>, and Meta Cloud API servers can fetch uploaded media without JWT)
router.get('/file/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename || '');
  if (!safeName) return res.status(400).send('Invalid filename');
  const fullPath = path.join(mediaService.MEDIA_UPLOAD_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    return res.status(404).json({ success: false, message: 'Media file not found' });
  }
  res.setHeader('Cache-Control', 'public, max-age=31536000');
  return res.sendFile(fullPath);
});

router.use(authenticate, requireTenant);

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, mediaService.MEDIA_UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `b${req.businessId}_${Date.now()}_${uuidv4().slice(0, 8)}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 16 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedExts = ['.jpg', '.jpeg', '.png', '.webp', '.mp4', '.3gp', '.pdf', '.doc', '.docx', '.xls', '.xlsx'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowedExts.includes(ext)) {
      const err = new Error(`Unsupported file type (${ext}). Allowed: JPG, PNG, WEBP, MP4, PDF, DOC, XLS.`);
      err.statusCode = 400;
      return cb(err, false);
    }
    cb(null, true);
  }
});

function resolveBaseUrl(req) {
  const envUrl = (process.env.BACKEND_URL || process.env.FRONTEND_URL || '').trim().replace(/\/+$/, '');
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const reqBase = req.get('host') ? `${proto}://${req.get('host')}` : '';
  return envUrl && !envUrl.includes('localhost') ? envUrl : (reqBase || envUrl);
}

router.get('/', async (req, res, next) => {
  try {
    const items = await mediaService.listMedia(req.businessId, {
      type: req.query.type || '',
      search: req.query.search || '',
      baseUrl: resolveBaseUrl(req)
    });
    res.json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRole(['owner', 'admin', 'marketer']), upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No media file uploaded.' });
    }
    const created = await mediaService.createMediaRecord(req.businessId, {
      title: req.body?.title || '',
      file: req.file,
      baseUrl: resolveBaseUrl(req)
    });
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireRole(['owner', 'admin', 'marketer']), async (req, res, next) => {
  try {
    const updated = await mediaService.updateMediaTitle(req.businessId, req.params.id, {
      title: req.body?.title,
      baseUrl: resolveBaseUrl(req)
    });
    if (!updated) return res.status(404).json({ success: false, message: 'Media not found' });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireRole(['owner', 'admin', 'marketer']), async (req, res, next) => {
  try {
    const ok = await mediaService.deleteMedia(req.businessId, req.params.id);
    if (!ok) return res.status(404).json({ success: false, message: 'Media not found' });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
