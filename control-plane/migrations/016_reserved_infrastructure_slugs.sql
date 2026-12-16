-- Separate control-plane registry only; preserve existing immutable migration history.
-- Reject infrastructure names at the durable request boundary, not only in the UI.
-- The operator's transaction owns both the DDL and migration-evidence write.
ALTER TABLE public.workspace_request
 ADD CONSTRAINT workspace_request_infrastructure_slug_reserved
 CHECK (slug NOT IN ('origin','saas','ci','dist'));
