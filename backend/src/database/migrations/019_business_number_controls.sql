-- Migration 019: Add per-business max_whatsapp_numbers override and enforce_number_matrix toggle
ALTER TABLE businesses
  ADD COLUMN max_whatsapp_numbers INT NULL DEFAULT NULL AFTER allowed_phone_numbers,
  ADD COLUMN enforce_number_matrix BOOLEAN NOT NULL DEFAULT FALSE AFTER max_whatsapp_numbers;
