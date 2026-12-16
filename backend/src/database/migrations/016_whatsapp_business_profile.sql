-- Migration 016: WhatsApp Business Profile Storage
CREATE TABLE IF NOT EXISTS whatsapp_business_profiles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  business_id INT NOT NULL,
  whatsapp_account_id INT NULL,
  phone_number_id VARCHAR(128) NULL,
  about VARCHAR(139) DEFAULT '',
  address VARCHAR(256) DEFAULT '',
  description VARCHAR(256) DEFAULT '',
  email VARCHAR(128) DEFAULT '',
  vertical VARCHAR(64) DEFAULT 'OTHER',
  websites JSON NULL,
  profile_picture_url MEDIUMTEXT NULL,
  last_synced_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_biz_wa_profile (business_id, whatsapp_account_id),
  INDEX idx_wbp_business (business_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
