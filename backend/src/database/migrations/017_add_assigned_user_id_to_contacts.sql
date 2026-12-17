-- Migration 017: Add assigned_user_id column to contacts table for agent isolation
ALTER TABLE contacts
  ADD COLUMN assigned_user_id BIGINT UNSIGNED NULL AFTER status,
  ADD INDEX idx_contacts_assigned_user (business_id, assigned_user_id);
