/**
 * Offline tests for the user-manual content + PDF exporter.
 * Run: bun scripts/test-manual-pdf.ts
 *
 * Images are skipped offline (relative fetch fails) — page counts in the
 * browser build will be slightly larger, which is fine for this smoke test.
 */
import { buildManualPdf } from '../src/lib/manual/pdf-export';
import {
  MANUAL_GROUPS,
  searchManual,
  manualStats,
  getDocForPage,
} from '../src/lib/manual';
import { existsSync, statSync } from 'fs';

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = '') {
  if (cond) {
    pass++;
    console.log(`  ok  ${name}`);
  } else {
    fail++;
    console.error(`FAIL  ${name} ${detail}`);
  }
}

async function main() {
  const stats = manualStats();
  console.log('Manual stats:', stats);

  check('at least 12 chapters', stats.groups >= 12, `got ${stats.groups}`);
  check('at least 60 documented pages', stats.pages >= 60, `got ${stats.pages}`);
  check('at least 150 documented buttons', stats.buttons >= 150, `got ${stats.buttons}`);

  // Every screenshot path must point at a real file in public/ (guards against
  // path typos — one shipped silently before)
  {
    const { resolve } = await import('path');
    let shots = 0;
    for (const g of MANUAL_GROUPS) {
      for (const d of g.pages) {
        if (!d.screenshot) continue;
        shots++;
        const file = resolve('/home/z/my-project/public', `.${d.screenshot}`);
        const ok = existsSync(file) && statSync(file).size > 15_000;
        check(`screenshot exists: ${d.screenshot}`, ok);
      }
    }
    check('at least 10 screenshots', shots >= 10, `got ${shots}`);
  }

  // Every portal group documents every nav page id
  const navPages: Record<string, string[]> = {
    customer: ['dashboard', 'susu', 'loans', 'wallet', 'transfers', 'budgeting', 'airtime', 'bills', 'ussd', 'referrals', 'transactions', 'settings'],
    agent: ['dashboard', 'collections', 'customers', 'commissions', 'settings'],
    treasurer: ['dashboard', 'groups', 'payouts', 'members', 'reports', 'settings'],
    teller: ['dashboard', 'counter', 'reconciliation', 'vault', 'settings'],
    'loan-officer': ['dashboard', 'pipeline', 'appraisals', 'portfolio', 'settings'],
    'branch-manager': ['dashboard', 'staff', 'loan-approvals', 'targets', 'settings'],
    'field-supervisor': ['dashboard', 'agents', 'routes', 'spot-checks', 'settings'],
    accountant: ['dashboard', 'ledger', 'statements', 'reconciliation', 'settings'],
    'compliance-officer': ['dashboard', 'aml-alerts', 'str-reports', 'bog-returns', 'settings'],
    admin: ['dashboard', 'users', 'loans', 'agents', 'susu-groups', 'payroll', 'ssnit', 'tax', 'analytics', 'kyc-verification', 'compliance', 'settings'],
  };
  for (const [portal, ids] of Object.entries(navPages)) {
    const group = MANUAL_GROUPS.find((g) => g.id === portal);
    check(`${portal} chapter exists`, !!group);
    if (!group) continue;
    for (const id of ids) {
      const doc = group.pages.find((d) => d.id === id);
      check(`${portal}/${id} documented`, !!doc);
      if (doc) {
        check(`${portal}/${id} has overview`, doc.overview.length > 0);
        check(`${portal}/${id} has summary`, doc.summary.length > 10);
      }
    }
  }

  // getDocForPage lookups used by the AI Page Guide
  check('guide lookup customer/loans', getDocForPage('customer', 'loans')?.doc.title === 'Loans');
  check('guide lookup teller/reconciliation', getDocForPage('teller', 'reconciliation')?.doc.title === 'Reconcile');
  check('guide lookup admin/kyc-verification', !!getDocForPage('admin', 'kyc-verification'));
  check('guide lookup unknown page → undefined', getDocForPage('customer', 'nope') === undefined);

  // Search
  const r1 = searchManual('payout');
  check('search "payout" has results', r1.length > 0, `got ${r1.length}`);
  check('search "payout" ranks a payouts page top-3', r1.slice(0, 3).some((r) => r.doc.title.toLowerCase().includes('payout')));
  const r2 = searchManual('STR');
  check('search "STR" finds compliance pages', r2.some((r) => r.group.id === 'compliance-officer'));
  const r3 = searchManual('Post Journal Entry');
  check('search button label finds ledger page', r3.some((r) => r.doc.id === 'ledger'));
  const r4 = searchManual('quick deposit');
  check('search "quick deposit" finds wallet page', r4.some((r) => r.doc.id === 'wallet'));
  const r5 = searchManual('zzzqqq');
  check('search garbage → empty', r5.length === 0);

  // PDF build (offline: no screenshots)
  const t0 = Date.now();
  const pdf = await buildManualPdf({ scope: 'full', portal: 'customer' });
  const pages = pdf.getNumberOfPages();
  console.log(`Full manual PDF: ${pages} pages in ${Date.now() - t0}ms`);
  check('full PDF has 30+ pages', pages >= 30, `got ${pages}`);
  // Offline build skips the 10 dashboard screenshots (~110mm each ≈ +6-8 pages
  // in the browser build), so 40+ offline ≈ 50+ with images.
  check('full PDF has 40+ pages (comprehensive)', pages >= 40, `got ${pages}`);

  const pdf2 = await buildManualPdf({ scope: 'portal', portal: 'customer' });
  const pages2 = pdf2.getNumberOfPages();
  console.log(`Customer chapter PDF: ${pages2} pages`);
  check('chapter PDF smaller than full', pages2 < pages, `chapter ${pages2} vs full ${pages}`);
  check('chapter PDF has 8+ pages', pages2 >= 8, `got ${pages2}`);

  const pdf3 = await buildManualPdf({ scope: 'full', portal: 'customer' });
  check('PDF build is deterministic', pdf3.getNumberOfPages() === pages);

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('test crashed:', err);
  process.exit(1);
});
