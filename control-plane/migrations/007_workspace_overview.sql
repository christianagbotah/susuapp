-- Internal read-only SaaS inventory. Never a financial data or activation endpoint.
CREATE VIEW workspace_rehearsal_overview AS
SELECT w.id AS workspace_request_id,w.slug,w.plan_id,w.hosting,w.requested_branches,w.created_at,
       COALESCE(s.status,'not_requested') AS subscription_status,
       d.hostname,
       a.release_sha,
       COALESCE(e.verified_stages,0)::integer AS verified_stages,
       CASE WHEN a.id IS NULL THEN 'allocation_pending'
            WHEN e.needs_review THEN 'review_required'
            WHEN e.has_unresolved THEN 'attempt_unresolved'
            WHEN e.verified_stages=6 THEN 'rehearsal_complete'
            ELSE 'rehearsal_pending' END AS rehearsal_status,
       false AS activation_allowed
FROM workspace_request w
LEFT JOIN subscription_proposal s ON s.workspace_request_id=w.id
LEFT JOIN workspace_dns_intent d ON d.workspace_request_id=w.id
LEFT JOIN workspace_allocation a ON a.workspace_request_id=w.id
LEFT JOIN LATERAL (
 SELECT count(*) FILTER (WHERE r.outcome='verified_fixture') AS verified_stages,
        bool_or(r.outcome='review_required') AS needs_review,
        bool_or(r.attempt_id IS NULL) AS has_unresolved
 FROM workspace_rehearsal_attempt t LEFT JOIN workspace_rehearsal_result r ON r.attempt_id=t.id
 WHERE t.allocation_id=a.id
) e ON true;
REVOKE ALL ON workspace_rehearsal_overview FROM PUBLIC;
COMMENT ON VIEW workspace_rehearsal_overview IS 'Private control-plane inventory, synthetic evidence only; grant read access only to a dedicated authorized reporting role.';
