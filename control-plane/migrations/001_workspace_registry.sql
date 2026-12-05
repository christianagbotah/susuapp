-- Separate control-plane database only. Never apply in an institution database.
-- Initial request registry: no financial records, merchant credentials or activation authority.
CREATE TABLE workspace_request (
  id uuid PRIMARY KEY,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z][a-z0-9-]{1,21}[a-z0-9]$' AND position('--' in slug)=0 AND slug NOT IN ('www','api','admin','demo','billing','support','mail','auth','login','app','apps','status','portal','assets','static','cdn','plans','localhost','isusupro','lightworld','root','postgres','system','test','staging')),
  plan_id text NOT NULL CHECK (plan_id IN ('free','starter','growth','professional','enterprise')),
  catalog_version text NOT NULL CHECK (catalog_version='proposal-2026-11-30-v1'),
  requested_branches integer NOT NULL CHECK (requested_branches BETWEEN 1 AND 10000),
  hosting text NOT NULL CHECK (hosting IN ('managed','client')),
  instance_code text GENERATED ALWAYS AS (replace(slug,'-','_')) STORED UNIQUE,
  database_name text GENERATED ALWAYS AS ('isusupro_'||replace(slug,'-','_')) STORED UNIQUE,
  status text NOT NULL DEFAULT 'requested' CHECK (status='requested'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (requested_branches <= CASE plan_id WHEN 'free' THEN 1 WHEN 'starter' THEN 3 WHEN 'growth' THEN 5 WHEN 'professional' THEN 10 ELSE 10000 END),
  CHECK (hosting='managed' OR plan_id='enterprise')
);
COMMENT ON TABLE workspace_request IS 'Non-activating request registry foundation. No public endpoint or provisioning worker in this migration.';
