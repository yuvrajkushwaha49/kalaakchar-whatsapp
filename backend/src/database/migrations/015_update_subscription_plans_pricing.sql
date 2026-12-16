-- Migration 015: Update Starter Growth and Pro Automation subscription plan prices (INR)
UPDATE subscription_plans SET monthly_price = 1299.00 WHERE id = 2 OR slug = 'starter';
UPDATE subscription_plans SET monthly_price = 2999.00 WHERE id = 3 OR slug = 'pro';
