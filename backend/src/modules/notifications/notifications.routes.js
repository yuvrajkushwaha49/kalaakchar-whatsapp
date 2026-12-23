import { Router } from 'express';
import notificationsController from './notifications.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { getVapidPublicKey, savePushSubscription, sendWebPushToTenant } from './webPush.service.js';

const router = Router();

// Secure all notification endpoints with JWT auth
router.use(authenticate);

router.get('/vapid-public-key', async (req, res, next) => {
  try {
    const publicKey = await getVapidPublicKey();
    res.json({ success: true, data: { publicKey } });
  } catch (err) {
    next(err);
  }
});

router.post('/push-subscribe', async (req, res, next) => {
  try {
    const businessId = req.user?.businessId || req.user?.business_id;
    const result = await savePushSubscription({
      businessId,
      userId: req.user?.id,
      subscription: req.body?.subscription
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.post('/push-test', async (req, res, next) => {
  try {
    const businessId = req.user?.businessId || req.user?.business_id;
    const result = await sendWebPushToTenant(businessId, {
      title: 'Pragati AI — Push Notification Test',
      body: 'Real Chrome Web Push is working even in background!',
      url: '/inbox'
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.get('/', notificationsController.getNotifications);
router.post('/read-all', notificationsController.markAllAsRead);
router.delete('/', notificationsController.clearAll);
router.patch('/:id/read', notificationsController.markAsRead);
router.delete('/:id', notificationsController.deleteNotification);

export default router;

