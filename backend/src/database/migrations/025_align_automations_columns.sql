-- Migration 025: Align existing automations table with Phase 10 WhatsApp Automation Engine schema
ALTER TABLE automations
  ADD COLUMN whatsapp_account_id INT NULL AFTER business_id,
  ADD COLUMN purpose VARCHAR(500) NULL AFTER name,
  ADD COLUMN template_type VARCHAR(60) NOT NULL DEFAULT 'blank' AFTER purpose,
  ADD COLUMN published_version_id BIGINT UNSIGNED NULL AFTER status,
  ADD COLUMN starts_with_summary VARCHAR(255) NULL AFTER published_version_id,
  ADD COLUMN draft_config_json JSON NULL AFTER starts_with_summary,
  ADD COLUMN total_conversations INT UNSIGNED NOT NULL DEFAULT 0 AFTER draft_config_json,
  ADD COLUMN total_callbacks INT UNSIGNED NOT NULL DEFAULT 0 AFTER total_conversations,
  ADD COLUMN created_by INT NULL AFTER total_callbacks,
  MODIFY COLUMN status ENUM('draft', 'published', 'paused', 'archived') NOT NULL DEFAULT 'draft';
