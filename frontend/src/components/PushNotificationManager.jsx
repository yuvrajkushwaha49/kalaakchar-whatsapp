import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { getSocket, initSocket } from '../services/socket';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(784, ctx.currentTime); // G5
    osc.frequency.setValueAtTime(1046.5, ctx.currentTime + 0.08); // C6
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch (_) {}
}

export default function PushNotificationManager() {
  const navigate = useNavigate();
  const swRegRef = useRef(null);
  const webPushSubscribedRef = useRef(false);
  const seenPushTagsRef = useRef(new Set());

  const [permission, setPermission] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [promptDismissed, setPromptDismissed] = useState(() =>
    typeof window !== 'undefined' ? localStorage.getItem('maitri_push_prompt_dismissed') === '1' : true
  );

  const subscribeToWebPush = async (reg) => {
    try {
      if (!reg || !reg.pushManager || Notification.permission !== 'granted') return;
      if (!localStorage.getItem('cf_token')) return;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const keyRes = await api.get('/notifications/vapid-public-key');
        const publicKey = keyRes.data?.data?.publicKey;
        if (!publicKey) return;
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey)
        });
      }
      if (sub) {
        await api.post('/notifications/push-subscribe', { subscription: sub.toJSON() });
        webPushSubscribedRef.current = true;
      }
    } catch (err) {
      webPushSubscribedRef.current = false;
      console.warn('[WebPush] Subscribe notice:', err?.message);
    }
  };

  // Register Service Worker & auto-prompt permission on first user interaction if 'default'
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          reg.update().catch(() => {});
          return navigator.serviceWorker.ready;
        })
        .then((reg) => {
          swRegRef.current = reg;
          if ('Notification' in window && Notification.permission === 'granted') {
            subscribeToWebPush(reg);
          }
        })
        .catch(() => {});
    }

    if ('Notification' in window && Notification.permission === 'default') {
      const onFirstClick = () => {
        if (Notification.permission === 'default') {
          Notification.requestPermission()
            .then((res) => {
              setPermission(res);
              if (res !== 'default') setPromptDismissed(true);
              if (res === 'granted' && swRegRef.current) {
                subscribeToWebPush(swRegRef.current);
              }
            })
            .catch(() => {});
        }
        window.removeEventListener('pointerdown', onFirstClick);
      };
      window.addEventListener('pointerdown', onFirstClick, { once: true });
      return () => window.removeEventListener('pointerdown', onFirstClick);
    }
  }, []);

  const requestBrowserPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== 'default') {
        setPromptDismissed(true);
      }
      if (result === 'granted') {
        showPush({
          title: 'Push Notifications Enabled',
          body: 'You will now receive instant alerts for new WhatsApp messages & notifications.',
          link: '/inbox'
        });
      }
    } catch (_) {}
  };

  const showPush = async ({ title, body, link = '/inbox', tag }) => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const iconUrl = `${window.location.origin}/app-icon-192.png`;
    const uniqueTag = tag || `maitri_${Date.now()}`;

    if (seenPushTagsRef.current.has(uniqueTag)) return;
    seenPushTagsRef.current.add(uniqueTag);
    if (seenPushTagsRef.current.size > 200) {
      const first = seenPushTagsRef.current.values().next().value;
      seenPushTagsRef.current.delete(first);
    }

    // Only use ServiceWorker showNotification if SW is already active (never await .ready which can hang forever)
    try {
      const reg = swRegRef.current;
      if (reg && reg.active && reg.showNotification) {
        await reg.showNotification(title, {
          body: body || '',
          icon: iconUrl,
          tag: uniqueTag,
          data: { url: link },
          actions: [{ action: 'close', title: 'Close' }]
        });
        return;
      }
    } catch (swErr) {
      console.warn('[PushNotification] SW showNotification fallback:', swErr?.message);
    }

    // Immediate native Chrome / Windows Desktop Notification
    try {
      const n = new Notification(title, {
        body: body || '',
        icon: iconUrl,
        tag: uniqueTag
      });
      n.onclick = () => {
        window.focus();
        if (link) navigate(link);
        n.close();
      };
    } catch (err) {
      console.warn('[PushNotification] Direct Notification failed:', err?.message);
    }
  };

  // Allow 1-click "Test Desktop Push" from the Header Bell dropdown
  useEffect(() => {
    const onTest = async () => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      let perm = Notification.permission;
      if (perm === 'default') {
        perm = await Notification.requestPermission();
        setPermission(perm);
        setPromptDismissed(true);
      }
      if (perm === 'denied') return;
      if (perm === 'granted') {
        playNotificationChime();
        const reg = swRegRef.current || ('serviceWorker' in navigator ? await navigator.serviceWorker.ready.catch(() => null) : null);
        if (reg) await subscribeToWebPush(reg);
        const testRes = await api.post('/notifications/push-test').catch(() => null);
        const sentCount = Number(testRes?.data?.data?.sent ?? 0);
        if (sentCount === 0) {
          await showPush({
            title: 'Pragati AI — New Message',
            body: 'Desktop Push Notifications are active!',
            link: '/inbox',
            tag: `maitri_test_${Date.now()}`
          });
        }
      }
    };
    window.addEventListener('maitri:test_desktop_push', onTest);
    return () => window.removeEventListener('maitri:test_desktop_push', onTest);
  }, []);

  // Subscribe to global Socket.IO events for Messages and Notifications
  useEffect(() => {
    let socket = getSocket();
    if (!socket) {
      socket = initSocket();
    }
    if (!socket) return;

    const handleNewMessage = (payload = {}) => {
      const msg = payload.message || payload;
      const conv = payload.conversation || {};
      const dir = String(msg.direction || '').toLowerCase();
      // Only notify for inbound customer messages
      if (dir && dir !== 'inbound') return;
      if (msg.is_outbound) return;

      const senderName =
        conv.contact?.name ||
        conv.contact_name ||
        conv.contactName ||
        conv.contact?.phone ||
        payload.contactName ||
        msg.from_phone ||
        conv.contact_phone ||
        'New WhatsApp Message';
      const bodyText =
        msg.message_body ||
        msg.body ||
        msg.text ||
        (msg.message_type && msg.message_type !== 'text' ? `[${msg.message_type}]` : 'Sent a new message');

      playNotificationChime();
      // If Web Push is subscribed, the Service Worker already shows the single Chrome notification
      if (!webPushSubscribedRef.current) {
        showPush({
          title: `Pragati AI • ${senderName}`,
          body: bodyText,
          link: '/inbox',
          tag: `wa_msg_${conv.id || 'c'}_${msg.id || Date.now()}`
        });
      }
    };

    const handleNewNotification = (payload = {}) => {
      const notif = payload.notification || payload;
      if (!notif?.title && !notif?.message) return;

      playNotificationChime();
      if (!webPushSubscribedRef.current) {
        showPush({
          title: notif.title || 'Pragati AI Notification',
          body: notif.message || '',
          link: notif.link || '/dashboard',
          tag: `notif_${notif.id || Date.now()}`
        });
      }
      window.dispatchEvent(new CustomEvent('notifications:updated'));
    };

    socket.on('inbox:new_message', handleNewMessage);
    socket.on('notification:new', handleNewNotification);

    return () => {
      socket.off('inbox:new_message', handleNewMessage);
      socket.off('notification:new', handleNewNotification);
    };
  }, [navigate]);

  // Polling fallback (every 8s) in case Socket.IO is blocked by proxy or impersonating
  const lastUnreadRef = useRef(null);
  const lastNotifIdRef = useRef(null);
  useEffect(() => {
    const checkUpdates = async () => {
      if (!localStorage.getItem('cf_token')) return;
      try {
        const [statsRes, notifRes] = await Promise.all([
          api.get('/whatsapp/inbox/stats?accountId=all').catch(() => null),
          api.get('/notifications').catch(() => null)
        ]);
        const unreadMsgs = Number(statsRes?.data?.data?.unreadMessages ?? 0);
        if (lastUnreadRef.current !== null && unreadMsgs > lastUnreadRef.current) {
          window.dispatchEvent(new CustomEvent('inbox:unread_count_changed'));
        }
        lastUnreadRef.current = unreadMsgs;

        const latestNotif = notifRes?.data?.data?.notifications?.[0];
        if (latestNotif?.id) {
          if (lastNotifIdRef.current !== null && Number(latestNotif.id) > Number(lastNotifIdRef.current) && !latestNotif.is_read) {
            window.dispatchEvent(new CustomEvent('notifications:updated'));
          }
          lastNotifIdRef.current = latestNotif.id;
        }
      } catch (_) {}
    };

    checkUpdates();
    const timer = setInterval(checkUpdates, 8000);
    return () => clearInterval(timer);
  }, []);

  return (
    <>

      {/* One-Click Browser Push Permission Pill */}
      {permission === 'default' && !promptDismissed && (
        <div
          className="bg-white rounded-4 p-3 shadow-lg d-flex align-items-center gap-3"
          style={{
            position: 'fixed',
            bottom: 20,
            left: 20,
            zIndex: 10040,
            border: '1px solid #BFDBFE',
            maxWidth: 370
          }}
        >
          <div
            className="rounded-3 d-flex align-items-center justify-content-center text-white flex-shrink-0"
            style={{
              width: 38,
              height: 38,
              background: 'linear-gradient(135deg, #0048FF 0%, #0088FF 55%, #00D4FF 100%)'
            }}
          >
            <i className="bi bi-bell-fill"></i>
          </div>
          <div className="flex-grow-1">
            <div className="fw-bold small text-dark">Enable Push Notifications</div>
            <div className="text-muted" style={{ fontSize: 11.5 }}>
              Get instant alerts for new WhatsApp messages &amp; notifications.
            </div>
          </div>
          <div className="d-flex flex-column gap-1">
            <button
              type="button"
              className="btn btn-sm border-0 rounded-3 text-white fw-semibold px-2 py-1"
              style={{ fontSize: 11.5, background: '#0066FF' }}
              onClick={requestBrowserPermission}
            >
              Allow
            </button>
            <button
              type="button"
              className="btn btn-sm btn-link p-0 text-muted text-decoration-none"
              style={{ fontSize: 11 }}
              onClick={() => {
                localStorage.setItem('maitri_push_prompt_dismissed', '1');
                setPromptDismissed(true);
              }}
            >
              Later
            </button>
          </div>
        </div>
      )}
    </>
  );
}
