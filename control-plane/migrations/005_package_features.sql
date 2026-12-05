-- Versioned feature catalog for proposed packages only; no entitlement issuance.
CREATE TABLE package_feature_revision (
 catalog_version text NOT NULL,
 plan_id text NOT NULL,
 feature text NOT NULL CHECK(feature IN ('core_savings','rotating_susu','basic_reports','audit_security','data_export','loans','field_agents','advanced_accounting','sms','payroll','multi_branch_reporting','offline_capture','custom_domain','client_hosting')),
 PRIMARY KEY(catalog_version,plan_id,feature),
 FOREIGN KEY(catalog_version,plan_id) REFERENCES package_revision(catalog_version,plan_id)
);
INSERT INTO package_feature_revision(catalog_version,plan_id,feature)
SELECT p.catalog_version,p.plan_id,f.feature FROM package_revision p
CROSS JOIN LATERAL unnest(ARRAY['core_savings','rotating_susu','basic_reports','audit_security','data_export','offline_capture']) f(feature)
WHERE p.catalog_version='proposal-2026-11-30-v1';
INSERT INTO package_feature_revision SELECT p.catalog_version,p.plan_id,f.feature FROM package_revision p
CROSS JOIN LATERAL unnest(ARRAY['loans','field_agents']) f(feature)
WHERE p.catalog_version='proposal-2026-11-30-v1' AND p.plan_id IN ('starter','growth','professional','enterprise');
INSERT INTO package_feature_revision SELECT p.catalog_version,p.plan_id,f.feature FROM package_revision p
CROSS JOIN LATERAL unnest(ARRAY['advanced_accounting','sms','multi_branch_reporting']) f(feature)
WHERE p.catalog_version='proposal-2026-11-30-v1' AND p.plan_id IN ('growth','professional','enterprise');
INSERT INTO package_feature_revision SELECT catalog_version,plan_id,'payroll' FROM package_revision WHERE catalog_version='proposal-2026-11-30-v1' AND plan_id IN ('professional','enterprise');
INSERT INTO package_feature_revision SELECT p.catalog_version,p.plan_id,f.feature FROM package_revision p
CROSS JOIN LATERAL unnest(ARRAY['custom_domain','client_hosting']) f(feature)
WHERE p.catalog_version='proposal-2026-11-30-v1' AND p.plan_id='enterprise';
CREATE TRIGGER immutable_package_feature BEFORE INSERT OR UPDATE OR DELETE ON package_feature_revision FOR EACH ROW EXECUTE FUNCTION reject_package_revision_mutation();
CREATE VIEW proposed_workspace_entitlements AS
SELECT w.id AS workspace_request_id,w.slug,w.hosting,w.requested_branches,p.catalog_version,p.plan_id,p.max_branches,p.monthly_p,
       s.status AS subscription_status, array_agg(f.feature ORDER BY f.feature) AS proposed_features,
       false AS activation_allowed
FROM workspace_request w JOIN subscription_proposal s ON s.workspace_request_id=w.id
JOIN package_revision p ON p.catalog_version=s.catalog_version AND p.plan_id=s.plan_id
JOIN package_feature_revision f ON f.catalog_version=p.catalog_version AND f.plan_id=p.plan_id
GROUP BY w.id,w.slug,w.hosting,w.requested_branches,p.catalog_version,p.plan_id,p.max_branches,p.monthly_p,s.status;
REVOKE ALL ON package_feature_revision, proposed_workspace_entitlements FROM PUBLIC;
