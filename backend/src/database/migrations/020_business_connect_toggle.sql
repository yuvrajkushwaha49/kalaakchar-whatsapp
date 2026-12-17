-- Migration 020: Add per-business allow_whatsapp_connect toggle
ALTER TABLE businesses
  ADD COLUMN allow_whatsapp_connect BOOLEAN NOT NULL DEFAULT TRUE AFTER enforce_number_matrix;
