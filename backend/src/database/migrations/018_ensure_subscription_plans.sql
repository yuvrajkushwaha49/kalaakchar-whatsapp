-- Migration 018: Ensure subscription_plans rows exist so foreign keys on subscriptions never fail
INSERT INTO subscription_plans (id, name, slug, monthly_price, max_contacts, max_campaigns_per_month, max_messages_per_month, max_team_members, features, is_active)
VALUES
(1, 'Free Trial', 'free', 0.00, 250, 2, 500, 1, '{"ai_copy_generator": false, "ai_monthly_limit": 0, "scheduled_campaigns": false, "keyword_auto_replies": false, "max_auto_reply_rules": 0, "shared_team_inbox": true, "agent_assignment": false, "custom_tags_attributes": false, "webhooks": false, "api_access": false, "analytics_level": "basic", "support_level": "community", "export_reports": false}', FALSE),
(2, 'Starter Growth', 'starter', 1299.00, 2500, 15, 10000, 3, '{"ai_copy_generator": true, "ai_monthly_limit": 10, "scheduled_campaigns": true, "keyword_auto_replies": true, "max_auto_reply_rules": 5, "shared_team_inbox": true, "agent_assignment": true, "custom_tags_attributes": true, "webhooks": false, "api_access": false, "analytics_level": "standard", "support_level": "email", "export_reports": true}', TRUE),
(3, 'Pro Automation', 'pro', 2999.00, 15000, 50, 75000, 10, '{"ai_copy_generator": true, "ai_monthly_limit": 99999, "scheduled_campaigns": true, "keyword_auto_replies": true, "max_auto_reply_rules": 25, "shared_team_inbox": true, "agent_assignment": true, "custom_tags_attributes": true, "webhooks": true, "api_access": true, "analytics_level": "advanced", "support_level": "priority_whatsapp", "export_reports": true}', TRUE),
(4, 'Enterprise Scale', 'enterprise', 5999.00, 100000, 9999, 500000, 50, '{"ai_copy_generator": true, "ai_monthly_limit": 99999, "scheduled_campaigns": true, "keyword_auto_replies": true, "max_auto_reply_rules": 999, "shared_team_inbox": true, "agent_assignment": true, "custom_tags_attributes": true, "webhooks": true, "api_access": true, "analytics_level": "custom", "support_level": "dedicated_sla", "export_reports": true}', TRUE)
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  monthly_price = VALUES(monthly_price),
  is_active = VALUES(is_active);
