# Atomic managed workspace registration

Use `registerManagedWorkspace(query,input)` from `control-plane/src/register-managed-workspace.mjs` with an independently authorized dedicated control-plane connection. The input is exactly workspaceId, proposalId, dnsIntentId, allocationId (four distinct persistent UUIDv4 values), slug, planId, branches, releaseSha, webPort and apiPort. Preserve those exact values for reconciliation or replay.

The implementation records the request, proposed subscription, DNS intent and reserved API/web ports in a single SQL statement. A conflict rolls back the entire statement. No partial request is left if a port is already reserved. An exact replay returns the same planned allocation; changed identity, package or release is denied. The existing SQL functions and catalog remain authoritative. There is no subscription activation, DNS write, actual database creation or service installation.

Before submitting a real institutional request, the authorized operator must verify installed migration provenance, the accepted and permanently published release, external host/port availability and the request's authorization. The read-only reporting role intentionally cannot run these functions. This module does not grant privileges or expose a public endpoint. A registered allocation is not an installed institution. Never treat a lost response as a new request; reconcile the exact four IDs first.

The embedded PostgreSQL test runs the exact statement against all fifteen migrations and tests replay, conflicting requests, occupied port rollback, and two separate planned allocations. Hosted CI runs the same test; real production use still requires commissioning the authorized writer connection.
