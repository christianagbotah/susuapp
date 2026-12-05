/** Legacy direct-post/reversal is retained solely for disposable release-regression fixtures.
 * No deployed institution or preview database is eligible, even when demo seeding is enabled.
 * A production maker/checker, approved accounting policy and source-linked correction path are required.
 */
export function syntheticDirectJournalAllowed(env:Record<string,string|undefined>){
 return env.NODE_ENV!=='production'&&env.CI==='true'&&env.GITHUB_ACTIONS==='true'&&env.ISUSU_ALLOW_DEMO_SEED==='1'&&[
  'file:/tmp/isusu-ci.db',
  'postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusu_ci?schema=public',
  'postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusu_ci_transfer?schema=public',
 ].includes(env.DATABASE_URL??'');
}
