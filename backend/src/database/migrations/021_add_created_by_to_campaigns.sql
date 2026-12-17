-- Migration 021: Add created_by column to campaigns table for scheduler & creator tracking
ALTER TABLE campaigns
  ADD COLUMN created_by BIGINT UNSIGNED NULL AFTER template_id,
  ADD INDEX idx_campaigns_created_by (business_id, created_by);
