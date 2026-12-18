-- Migration 024: WhatsApp Automation Engine, Product Library, Versioning, Triggers, Sessions & Callbacks

-- 1. Product Library (used by Product Enquiry & Product Catalogue + Call Back automations)
CREATE TABLE IF NOT EXISTS automation_products (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  business_id INT NOT NULL,
  name VARCHAR(150) NOT NULL,
  sku VARCHAR(80) NULL,
  price DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  description TEXT NULL,
  image_url VARCHAR(500) NULL,
  product_url VARCHAR(500) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_auto_prod_biz (business_id, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Automations Master Table
CREATE TABLE IF NOT EXISTS automations (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  business_id INT NOT NULL,
  whatsapp_account_id INT NULL,
  name VARCHAR(100) NOT NULL,
  purpose VARCHAR(500) NULL,
  template_type VARCHAR(60) NOT NULL DEFAULT 'blank',
  status ENUM('draft', 'published', 'paused', 'archived') NOT NULL DEFAULT 'draft',
  published_version_id BIGINT UNSIGNED NULL,
  starts_with_summary VARCHAR(255) NULL,
  draft_config_json JSON NOT NULL,
  total_conversations INT UNSIGNED NOT NULL DEFAULT 0,
  total_callbacks INT UNSIGNED NOT NULL DEFAULT 0,
  created_by INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_automations_biz_status (business_id, status),
  INDEX idx_automations_updated (updated_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Immutable Published Automation Versions
CREATE TABLE IF NOT EXISTS automation_versions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  automation_id BIGINT UNSIGNED NOT NULL,
  business_id INT NOT NULL,
  version_number INT UNSIGNED NOT NULL DEFAULT 1,
  config_json JSON NOT NULL,
  published_by INT NULL,
  published_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_auto_ver (automation_id, version_number),
  INDEX idx_auto_ver_biz (business_id, automation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Automation Triggers (Keyword & Campaign Button)
CREATE TABLE IF NOT EXISTS automation_triggers (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  automation_id BIGINT UNSIGNED NOT NULL,
  business_id INT NOT NULL,
  whatsapp_account_id INT NULL,
  trigger_type ENUM('keyword', 'campaign_button') NOT NULL,
  keyword VARCHAR(100) NULL,
  button_set_id VARCHAR(100) NULL,
  button_id VARCHAR(120) NULL,
  button_title VARCHAR(150) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_trigger_biz_kw (business_id, trigger_type, keyword, is_active),
  INDEX idx_trigger_auto (automation_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Persistent Automation Execution Sessions
CREATE TABLE IF NOT EXISTS automation_sessions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  business_id INT NOT NULL,
  automation_id BIGINT UNSIGNED NOT NULL,
  version_id BIGINT UNSIGNED NOT NULL,
  whatsapp_account_id INT NULL,
  conversation_id BIGINT UNSIGNED NULL,
  contact_id INT NULL,
  customer_phone VARCHAR(32) NOT NULL,
  current_step_id VARCHAR(100) NULL,
  status ENUM('active', 'completed', 'handed_over', 'expired', 'stopped') NOT NULL DEFAULT 'active',
  unexpected_reply_count INT UNSIGNED NOT NULL DEFAULT 0,
  collected_data_json JSON NULL,
  callback_requested TINYINT(1) NOT NULL DEFAULT 0,
  assigned_user_id INT NULL,
  started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  last_interaction_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  completed_at TIMESTAMP NULL,
  INDEX idx_session_lookup (business_id, customer_phone, status),
  INDEX idx_session_auto (business_id, automation_id, started_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Callback Lead Requests (Idempotent per session)
CREATE TABLE IF NOT EXISTS automation_callbacks (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  business_id INT NOT NULL,
  automation_id BIGINT UNSIGNED NOT NULL,
  session_id BIGINT UNSIGNED NOT NULL,
  whatsapp_account_id INT NULL,
  conversation_id BIGINT UNSIGNED NULL,
  contact_id INT NULL,
  customer_name VARCHAR(150) NULL,
  customer_phone VARCHAR(32) NOT NULL,
  status ENUM('pending', 'contacted', 'resolved') NOT NULL DEFAULT 'pending',
  notes TEXT NULL,
  assigned_user_id INT NULL,
  requested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_callback_session (session_id),
  INDEX idx_callback_biz (business_id, status, requested_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Automation Session Execution Events
CREATE TABLE IF NOT EXISTS automation_session_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  business_id INT NOT NULL,
  session_id BIGINT UNSIGNED NOT NULL,
  automation_id BIGINT UNSIGNED NOT NULL,
  step_id VARCHAR(100) NULL,
  event_type VARCHAR(64) NOT NULL,
  payload_json JSON NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_auto_events_session (session_id, created_at ASC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
