-- Migration 023: Enterprise AI Security & 8-Layer Agent Architecture

-- 1. AI Agents Registry (Layer 1, 2, 6, 7)
CREATE TABLE IF NOT EXISTS ai_agents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tenant_id INT NOT NULL,
  name VARCHAR(150) NOT NULL,
  slug VARCHAR(150) NOT NULL,
  description TEXT,
  status ENUM('draft', 'published', 'disabled') DEFAULT 'draft',
  active_prompt_version INT DEFAULT 1,
  knowledge_version INT DEFAULT 1,
  model_tier ENUM('auto', 'lightweight', 'reasoning', 'tool_calling') DEFAULT 'auto',
  guardrail_policy JSON,
  channel_config JSON,
  allowed_tools JSON,
  service_role VARCHAR(50) DEFAULT 'agent',
  created_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_agent_tenant_slug (tenant_id, slug),
  INDEX idx_ai_agents_tenant (tenant_id),
  INDEX idx_ai_agents_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Versioned Agent System Prompts (Layer 2)
CREATE TABLE IF NOT EXISTS ai_agent_prompt_versions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  agent_id INT NOT NULL,
  tenant_id INT NOT NULL,
  version INT NOT NULL DEFAULT 1,
  agent_identity TEXT,
  business_identity TEXT,
  personality VARCHAR(255),
  tone VARCHAR(100) DEFAULT 'professional',
  language VARCHAR(50) DEFAULT 'auto',
  business_rules TEXT,
  allowed_actions JSON,
  restricted_actions JSON,
  fallback_behavior TEXT,
  handoff_instructions TEXT,
  system_prompt_compiled TEXT NOT NULL,
  is_published TINYINT(1) DEFAULT 0,
  created_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_agent_prompt_ver (agent_id, version),
  INDEX idx_prompt_tenant_agent (tenant_id, agent_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Tenant & Agent Scoped RAG Knowledge Sources (Layer 3)
CREATE TABLE IF NOT EXISTS ai_knowledge_sources (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tenant_id INT NOT NULL,
  agent_id INT NOT NULL,
  source_type ENUM('file', 'url', 'text', 'markdown') NOT NULL DEFAULT 'text',
  source_name VARCHAR(255) NOT NULL,
  source_uri VARCHAR(500),
  mime_type VARCHAR(100),
  file_size INT DEFAULT 0,
  content_hash VARCHAR(64),
  version INT NOT NULL DEFAULT 1,
  status ENUM('indexing', 'indexed', 'failed', 'deleted') DEFAULT 'indexing',
  chunk_count INT DEFAULT 0,
  qdrant_collection VARCHAR(150),
  last_synced_at TIMESTAMP NULL,
  error_message TEXT,
  created_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_ks_tenant_agent (tenant_id, agent_id),
  INDEX idx_ks_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. RAG Knowledge Chunks & Vector Metadata (Layer 3)
CREATE TABLE IF NOT EXISTS ai_knowledge_vectors_meta (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tenant_id INT NOT NULL,
  agent_id INT NOT NULL,
  source_id INT NOT NULL,
  chunk_index INT NOT NULL DEFAULT 0,
  chunk_text TEXT NOT NULL,
  embedding_json LONGTEXT,
  metadata JSON,
  qdrant_point_id VARCHAR(100),
  version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_kvm_tenant_agent (tenant_id, agent_id),
  INDEX idx_kvm_source (source_id),
  FULLTEXT INDEX ft_kvm_chunk_text (chunk_text)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. User-Delegated OAuth Connections (Layer 5)
CREATE TABLE IF NOT EXISTS oauth_connections (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tenant_id INT NOT NULL,
  user_id INT NOT NULL,
  provider VARCHAR(100) NOT NULL,
  scopes JSON,
  encrypted_access_token TEXT NOT NULL,
  encrypted_refresh_token TEXT,
  expires_at TIMESTAMP NULL,
  status ENUM('active', 'expired', 'revoked') DEFAULT 'active',
  last_refreshed_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_oauth_user_provider (tenant_id, user_id, provider),
  INDEX idx_oauth_tenant_user (tenant_id, user_id),
  INDEX idx_oauth_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. AI Tool Execution & Permission Audit Log (Layer 4 & 5)
CREATE TABLE IF NOT EXISTS ai_tool_executions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id VARCHAR(100) NOT NULL,
  tenant_id INT NOT NULL,
  agent_id INT,
  user_id INT,
  conversation_id INT,
  tool_name VARCHAR(120) NOT NULL,
  idempotency_key VARCHAR(150),
  input_args JSON,
  output_result JSON,
  permission_decision ENUM('allowed', 'denied') NOT NULL,
  permission_reason VARCHAR(255),
  confirmation_required TINYINT(1) DEFAULT 0,
  confirmation_status ENUM('none', 'pending', 'confirmed', 'rejected') DEFAULT 'none',
  status ENUM('success', 'failed', 'denied', 'pending_confirmation') NOT NULL,
  latency_ms INT DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_tool_idempotency (tenant_id, tool_name, idempotency_key),
  INDEX idx_tool_exec_tenant (tenant_id),
  INDEX idx_tool_exec_req (request_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Full 8-Layer Execution Traces (Layer 8)
CREATE TABLE IF NOT EXISTS ai_execution_traces (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id VARCHAR(100) NOT NULL,
  tenant_id INT NOT NULL,
  agent_id INT,
  user_id INT,
  conversation_id INT,
  channel VARCHAR(50) DEFAULT 'dashboard',
  agent_version INT DEFAULT 1,
  prompt_version INT DEFAULT 1,
  knowledge_version INT DEFAULT 1,
  retrieved_source_ids JSON,
  model_name VARCHAR(100),
  provider VARCHAR(50) DEFAULT 'google_gemini',
  input_tokens INT DEFAULT 0,
  output_tokens INT DEFAULT 0,
  latency_ms INT DEFAULT 0,
  tool_calls JSON,
  guardrail_decisions JSON,
  cache_hit TINYINT(1) DEFAULT 0,
  cache_type VARCHAR(50),
  status VARCHAR(50) NOT NULL,
  error_code VARCHAR(100),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_trace_req (request_id),
  INDEX idx_trace_tenant (tenant_id),
  INDEX idx_trace_agent (agent_id),
  INDEX idx_trace_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Automated Security & Quality Evaluations (Layer 8)
CREATE TABLE IF NOT EXISTS ai_evaluations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tenant_id INT NOT NULL,
  agent_id INT,
  trigger_reason VARCHAR(100) NOT NULL,
  trigger_ref VARCHAR(150),
  total_cases INT NOT NULL DEFAULT 0,
  passed_cases INT NOT NULL DEFAULT 0,
  failed_cases INT NOT NULL DEFAULT 0,
  security_failed TINYINT(1) DEFAULT 0,
  publish_blocked TINYINT(1) DEFAULT 0,
  report JSON,
  created_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_eval_tenant_agent (tenant_id, agent_id),
  INDEX idx_eval_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Webhook Event Idempotency Store
CREATE TABLE IF NOT EXISTS webhook_events_processed (
  id INT AUTO_INCREMENT PRIMARY KEY,
  event_key VARCHAR(191) NOT NULL UNIQUE,
  source VARCHAR(50) DEFAULT 'meta_whatsapp',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_webhook_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
