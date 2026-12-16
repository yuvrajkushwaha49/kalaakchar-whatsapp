-- Migration 015: Deactivate Free Trial and update paid subscription plan prices (INR)
UPDATE subscription_plans SET is_active = FALSE WHERE id = 1 OR slug = 'free';
UPDATE subscription_plans SET monthly_price = 1299.00 WHERE id = 2 OR slug = 'starter';
UPDATE subscription_plans SET monthly_price = 2999.00 WHERE id = 3 OR slug = 'pro';
UPDATE subscription_plans SET monthly_price = 5999.00 WHERE id = 4 OR slug = 'enterprise';
