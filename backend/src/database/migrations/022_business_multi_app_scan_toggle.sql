-- Migration 022: Add per-business allow_multi_app_scan toggle
ALTER TABLE businesses
  ADD COLUMN allow_multi_app_scan BOOLEAN NOT NULL DEFAULT FALSE AFTER allow_whatsapp_connect;
