#!/usr/bin/env python3
"""
iSusuPro Domain API test — proves the production money loop end-to-end
against the Prisma-backed NestJS API (http://localhost:4000/api/v1).

Flow: auth (bcrypt PIN + JWT) -> role guards -> customer applies (reviewed
product) -> officer pipeline advance x4 + 5C appraisal -> BM approval ->
admin approve -> admin disburse (wallet credit + double-entry journal +
audit) -> accountant reads balanced books -> instant loan disburses on
apply. Every step asserts server state.
"""
import json
import os
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import sys
import urllib.request

BASE = 'http://localhost:4000/api/v1'
passed = failed = 0


def call(method, path, token=None, body=None, expect=200):
    req = urllib.request.Request(BASE + path, method=method)
    req.add_header('Content-Type', 'application/json')
    if token:
        req.add_header('Authorization', f'Bearer {token}')
    data = json.dumps(body).encode() if body is not None else None
    try:
        with urllib.request.urlopen(req, data, timeout=15) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        payload = e.read().decode()
        try:
            payload = json.loads(payload)
        except Exception:
            pass
        return e.code, payload


def check(name, ok, extra=''):
    global passed, failed
    mark = 'OK' if ok else 'FAIL'
    passed += 1 if ok else 0
    failed += 0 if ok else 1
    print(f'{name}: {mark}' + (f'  {extra}' if extra and ok else (f'  {extra}' if extra else '')))


def login(phone, pin='123456'):
    status, body = call('POST', '/auth/login', body={'phone': phone, 'pin': pin})
    return status, body


# Every advertised demo identity must be backed by the actual synthetic seed.
# These assertions run against the disposable CI server, never a public tenant.
if os.environ.get('CI') == 'true' and os.environ.get('GITHUB_ACTIONS') == 'true':
    import pathlib
    import re
    root = pathlib.Path(__file__).resolve().parents[1]
    login_source = (root / 'src/components/pages/auth/login-page.tsx').read_text()
    seed_source = (root / 'mini-services/isusu-api/src/data/seed-db.ts').read_text()
    advertised = re.findall(
        r"\{ id: '[^']+', name: '([^']+)', role: '[^']+', portal: '([^']+)', phone: '(\d{10})', icon: \w+, live: true \}",
        login_source,
    )
    seed = re.findall(
        r"\{ id: 'usr-\d+', name: '([^']+)', email: '[^']+', phone: '(\d{10})', role: '([^']+)'",
        seed_source,
    )
    expected = {(name, role, phone) for name, phone, role in seed}
    actual = {(name, portal.replace('-', '_'), phone) for name, portal, phone in advertised}
    if len(advertised) != 11 or len(actual) != 11 or actual != expected:
        raise SystemExit('Advertised demo identities differ from the canonical seed')
    if "const DEMO_PIN = '123456';" not in login_source or "const DEMO_PIN = '123456';" not in seed_source:
        raise SystemExit('Demo fixture PIN contract changed')
    for name, portal, phone in advertised:
        status, result = login(phone)
        token = result.get('accessToken') if isinstance(result, dict) else None
        if status != 200 or not token:
            raise SystemExit(f'Advertised demo login failed: {portal}')
        try:
            s, profile = call('GET', '/auth/me', token)
            check('DEMO-ACCOUNT-' + name, s == 200 and profile.get('name') == name
                  and profile.get('role') == portal.replace('-', '_')
                  and result.get('user', {}).get('id') == profile.get('id'))
        finally:
            s, logout = call('POST', '/auth/logout', token, {})
            check('DEMO-LOGOUT-' + name, s == 200 and logout.get('revoked') is True)
            s, _ = call('GET', '/auth/me', token)
            check('DEMO-REVOKED-' + name, s == 401)
    if failed:
        raise SystemExit('Demo roster acceptance failed')

# 1 AUTH
s, ama = login('0241234567')
check('1 CUSTOMER-LOGIN', s == 200 and ama.get('accessToken') and ama['user']['role'] == 'customer', f"{ama['user']['name']}")
ama_token = ama['accessToken']
s, body = login('0241234567', pin='999999')
check('1b WRONG-PIN-401', s == 401, str(s))
s, efua = login('0201110002')
check('1c OFFICER-LOGIN', s == 200 and efua['user']['role'] == 'loan_officer', efua['user']['name'])
efua_token = efua['accessToken']
s, nana = login('0201110001')
check('1d BM-LOGIN', s == 200 and nana['user']['role'] == 'branch_manager', nana['user']['name'])
nana_token = nana['accessToken']
s, daniel = login('0278899001')
check('1e ADMIN-LOGIN', s == 200 and daniel['user']['role'] == 'admin', daniel['user']['name'])
daniel_token = daniel['accessToken']
s, kwesi = login('0201110005')
check('1f ACCOUNTANT-LOGIN', s == 200 and kwesi['user']['role'] == 'accountant', kwesi['user']['name'])
kwesi_token = kwesi['accessToken']
s,license_status=call('GET','/auth/subscription-status',daniel_token)
check('1g UNBOUND-LICENSE-NOT-COMMISSIONED',s==200 and license_status=={'state':'not_commissioned','access':'not_assessed'})
s,_=call('GET','/auth/subscription-status',ama_token);check('1h LICENSE-STATUS-NONADMIN-DENIED',s==403)
s,_=call('GET','/auth/subscription-status');check('1i LICENSE-STATUS-ANONYMOUS-DENIED',s==401)

# Quote preview uses the exact application calculation; no loan is created.
s,preview=call('GET','/loans/quote-preview?productId=lp-001&amount=500&term=3',ama_token)
check('2a SERVER-QUOTE-INDICATIVE',s==200 and preview.get('status')=='indicative_not_approved' and preview['quote']['principalP']==50000 and preview['quote']['rateBasis']=='flat_total_term')
s,_=call('GET','/loans/quote-preview?productId=lp-001&amount=1&term=3',ama_token)
check('2a INVALID-QUOTE-REJECTED',s==400)
s,_=call('GET','/loans/quote-preview?productId=lp-001&amount=500&term=3',kwesi_token)
check('2a STAFF-QUOTE-REJECTED',s==403)

# 2 APPLY (reviewed product -> pipeline application at stage 'new')
s, applied = call('POST', '/loans/apply', ama_token, {
    'type': 'personal', 'productId': 'lp-001', 'amount': 500, 'termMonths': 3,
    'purpose': 'Server-loop verification', 'disbursementMethod': 'momo', 'disbursementPhone': '0241234567',
}, expect=201)
check('2a PREVIEW-APPLICATION-IDENTICAL',s==201 and applied.get('quote')==preview.get('quote'))
loan = applied.get('loan', {})
app = applied.get('application', {})
check('2 APPLY-201', s == 201 and loan.get('status') == 'pending' and app.get('stage') == 'new',
      f"loan {loan.get('id')} · app {app.get('id')}")
loan_id = loan['id']
s, wallets = call('GET', '/wallets', ama_token)
main_balance = next(w['balance'] for w in wallets if w['type'] == 'main')
check('2b WALLET-UNCHANGED (no premature credit)', main_balance == 4520, f'₵{main_balance}')

# 3 ROLE GUARDS
s, _ = call('GET', '/loans/pipeline', ama_token)
check('3 CUSTOMER-BLOCKED-403', s == 403, str(s))
s, _ = call('GET', '/audit', efua_token)
check('3b OFFICER-BLOCKED-AUDIT-403', s == 403, str(s))

def check_ok(status, body):
    return status == 200


# 4 OFFICER PIPELINE
s, pipeline = call('GET', '/loans/pipeline', efua_token)
mine = next((a for a in pipeline if a['loanId'] == loan_id), None)
check('4 PIPELINE-SHOWS-APPLICATION', s == 200 and mine is not None, f'{len(pipeline)} apps · mine {mine["stage"] if mine else "???"}')

for stage in ['documents_pending', 'field_visit', 'appraisal']:
    s, adv = call('POST', f'/loans/{loan_id}/advance', efua_token, {'stage': stage})
    if not check_ok(s, adv):
        break
last_ok = s == 200
check('4b ADVANCE-X3', last_ok, '-> ' + (adv.get('stage') if isinstance(adv, dict) else str(s)))
# Read-only affordability uses stored quote, not supplied installments.
af=f'/loans/{loan_id}/affordability-preview';budget={'incomeP':100000,'essentialP':40000,'existingDebtP':10000,'reserveP':5000}
s,r=call('POST',af,efua_token,budget)
check('4b2 AFFORDABILITY-PREVIEW',s==200 and r['loanId']==loan_id and r['principalP']==50000 and r['authorization']=='not_authorized' and r['availableBeforeLoanP']==45000 and r['remainingP']==45000-r['monthlyDebtP'])
s,_=call('POST',af,ama_token,budget)
check('4b3 AFFORDABILITY-CUSTOMER-DENIED',s==403)
s,_=call('POST',af,efua_token,{**budget,'reserveP':-1})
check('4b4 AFFORDABILITY-INVALID-INPUT-DENIED',s==400)


s, body = call('POST', f'/loans/{loan_id}/advance', efua_token, {'stage': 'recommended'})
check('4c MISSING-APPRAISAL-DENIED', s == 400, str(s))
s,_=call('POST',f'/loans/{loan_id}/appraise',efua_token,{'character':4,'capacity':4,'capital':3,'collateral':3,'conditions':4,'recommendation':'reduce_amount','recommendedAmount':400,'businessLocation':'Synthetic','notes':'Revised amount requires new quote'})
check('4c2 REDUCED-AMOUNT-REVIEW-RECORDED',s==200)
s,_=call('POST',f'/loans/{loan_id}/advance',efua_token,{'stage':'recommended'})
check('4c3 REDUCED-AMOUNT-NO-ORIGINAL-QUOTE-APPROVAL',s==400)


s, appraisal = call('POST', f'/loans/{loan_id}/appraise', efua_token, {
    'character': 4, 'capacity': 4, 'capital': 3, 'collateral': 3, 'conditions': 4,
    'fieldVisitDate': '2026-11-28', 'businessLocation': 'Makola Market', 'notes': 'Verified stock',
    'recommendation': 'approve', 'recommendedAmount': 500,
})
check('4d APPRAISE-201', s in (200, 201) and appraisal.get('appraisal', {}).get('capacity') == 4, '5C saved')
s, adv=call('POST',f'/loans/{loan_id}/advance',efua_token,{'stage':'recommended'})
check('4e REVIEW-HANDOFF-AFTER-APPRAISAL',s==200 and adv.get('stage')=='recommended')
s,_=call('POST',f'/loans/{loan_id}/appraise',efua_token,{'character':5,'capacity':5,'capital':5,'collateral':5,'conditions':5,'recommendation':'approve','recommendedAmount':500,'businessLocation':'Synthetic','notes':'Invalid post-handoff change'})
check('4f APPRAISAL-FROZEN-AFTER-HANDOFF',s==400)

# 5 BM DECISION
s,queue=call('GET','/loans/approval-queue',nana_token)
check('5a AUTHORITATIVE-BRANCH-QUEUE',s==200 and any(r['loanId']==loan_id and r['appraisalScore']==72 and r['amount']==500 for r in queue))
s,_=call('GET','/loans/approval-queue',ama_token)
check('5a2 CUSTOMER-QUEUE-DENIED',s==403)
s, pipeline = call('GET', '/loans/pipeline', nana_token)
mine = next((a for a in pipeline if a['loanId'] == loan_id), None)
bm = mine.get('bmDecision') if mine else None
check('5 BM-REQUEST-CREATED', bm is not None and bm.get('status') == 'pending_bm' and bm.get('appraisalScore')==72,
      f"score {bm['appraisalScore'] if bm else '?'} grade {bm['creditGrade'] if bm else '?'}")
s, decided = call('POST', f'/loans/{loan_id}/bm-decision', nana_token, {'decision': 'approve'})
check('5b BM-APPROVE', s == 200 and decided.get('stage') == 'approved', decided.get('stage', str(s)))

# 6 ADMIN APPROVE + DISBURSE
s, approved = call('POST', f'/loans/{loan_id}/review', daniel_token, {'action': 'approve'})
check('6 ADMIN-APPROVE', s == 200 and approved.get('status') == 'approved', approved.get('status', str(s)))
# External payout review does not substitute for actual provider settlement.
ext_path=f'/loans/{loan_id}/external-payout-reviews'
ext_terms={'requestId':'qa-external-payout-0001','channel':'momo'}
s,_=call('POST',ext_path,ama_token,ext_terms)
check('6a EXTERNAL-REVIEW-CUSTOMER-DENIED',s==403)
s,ext=call('POST',ext_path,daniel_token,ext_terms)
check('6a EXTERNAL-REVIEW-PREPARED',s==201 and ext.get('authorization')=='not_authorized' and ext.get('status')=='pending')
ext_id=ext['id']
s,r=call('POST',ext_path,daniel_token,ext_terms)
check('6a EXTERNAL-REVIEW-IDEMPOTENT',s==201 and r.get('replayed') and r.get('id')==ext_id)
s,_=call('POST',ext_path,daniel_token,{**ext_terms,'requestId':'qa-external-payout-0002'})
check('6a EXTERNAL-DUPLICATE-REVIEW-DENIED',s==409)
s,_=call('POST',ext_path+'/'+ext_id+'/decision',daniel_token,{'decision':'reviewed'})
check('6a EXTERNAL-MAKER-REVIEW-DENIED',s==403)
s,r=call('POST',ext_path+'/'+ext_id+'/decision',kwesi_token,{'decision':'reviewed'})
check('6a EXTERNAL-INDEPENDENT-REVIEW',s==200 and r.get('authorization')=='not_authorized' and r.get('status')=='reviewed')
s,r=call('GET',ext_path,kwesi_token)
check('6a EXTERNAL-SOURCE-CURRENT',s==200 and r['rows'][0]['sourceCurrent'] and r['rows'][0]['independentReview'])
s, _ = call('POST', f'/loans/{loan_id}/disburse', daniel_token, {'method': 'momo', 'number': '0241234567'})
check('6a EXTERNAL-PAYOUT-NOT-SIMULATED', s == 400)
s, disb = call('POST', f'/loans/{loan_id}/disburse', daniel_token, {'method': 'wallet'})
check('6b DISBURSE', s == 200 and disb.get('loan', {}).get('status') == 'active' and disb.get('walletBalance') == 5020,
      f"wallet ₵{disb.get('walletBalance')} · JV {disb.get('journalEntryNos')}")
s, disb2 = call('POST', f'/loans/{loan_id}/disburse', daniel_token, {'method': 'wallet'})
check('6c DOUBLE-PAYOUT-BLOCKED-400', s == 400, str(s))

s,r=call('GET',ext_path,kwesi_token)
check('6d EXTERNAL-REVIEW-STALE-AFTER-INTERNAL-DISBURSE',s==200 and r['rows'][0]['sourceCurrent'] is False)

# 7 ACCOUNTANT BOOKS
s, journal = call('GET', '/journal?limit=10', kwesi_token)
balanced = all(
    abs(sum(l['debit'] for l in e['lines']) - sum(l['credit'] for l in e['lines'])) < 0.001
    for e in journal
) if isinstance(journal, list) else False
disb_entries = [e for e in journal if e.get('source') == 'loan_disbursement'] if isinstance(journal, list) else []
check('7 JOURNAL-BALANCED', s == 200 and balanced and len(disb_entries) >= 1,
      f'{len(disb_entries)} disbursement entry so far · all balanced={balanced}')

# 8 AUDIT TRAIL
s, audit = call('GET', '/audit?limit=50', daniel_token)
actions = [a['action'] for a in audit] if isinstance(audit, list) else []
need = {'loan.apply', 'loan.advance', 'loan.appraise', 'loan.bm_decision', 'loan.approve', 'loan.disburse'}
check('8 AUDIT-COMPLETE', s == 200 and need.issubset(set(actions)), f'{len(audit)} entries · actions: {sorted(set(actions))[:8]}')

# 9 INSTANT LOAN (auto-approve: disburses at apply)
s, instant = call('POST', '/loans/apply', ama_token, {
    'type': 'personal', 'productId': 'lp-006', 'amount': 100, 'termMonths': 10,
    'purpose': 'Instant loop', 'disbursementMethod': 'momo',
}, expect=201)
inst_wallet = instant.get('walletBalance')
check('9 INSTANT-REQUIRES-APPROVAL', s == 201 and instant.get('loan', {}).get('status') == 'pending' and inst_wallet is None and instant.get('application') is not None)
q=instant.get('quote',{})
check('9b QUOTE-FEE-AND-REPAYMENT', q.get('netP')==9800 and q.get('totalDueP')==10500 and sum(r['amountP'] for r in q.get('installments',[]))==10500)
s,wallets=call('GET','/wallets',ama_token)
check('9c NO-PREMATURE-WALLET-CREDIT',s==200 and next(w['balance'] for w in wallets if w['type']=='main')==5020)

# 10 OFFICER CANNOT DISBURSE
s, _ = call('POST', f'/loans/{loan_id}/disburse', efua_token, {'method': 'momo', 'number': '0241234567'})
check('10 OFFICER-BLOCKED-DISBURSE-403', s == 403, str(s))

# 11 MANUAL JOURNAL — accountant posts via the API; balance enforced server-side
s, posted = call('POST', '/journal', kwesi_token, {
    'memo': 'Daily banking — chest cash to GCB operation account',
    'lines': [
        {'account': '1030 GCB Bank — Operation Account', 'debit': 250, 'credit': 0},
        {'account': '1010 Cash on Hand — Teller Chest', 'debit': 0, 'credit': 250},
    ],
}, expect=201)
jv = posted.get('entryNo', '') if isinstance(posted, dict) else ''
check('11 MANUAL-JOURNAL-201', s == 201 and jv.startswith('JV-') and posted.get('postedBy') == 'Kwesi Nyarko',
      f'{jv} by {posted.get("postedBy")}')

# 11b unbalanced post -> 400 (never recorded)
s, err = call('POST', '/journal', kwesi_token, {
    'memo': 'Unbalanced attempt',
    'lines': [
        {'account': '1010 Cash on Hand — Teller Chest', 'debit': 100, 'credit': 0},
        {'account': '2010 Member Savings Deposits (Susu)', 'debit': 0, 'credit': 90},
    ],
})
check('11b UNBALANCED-400', s == 400, str(err)[:80] if isinstance(err, dict) else str(s))

# 11c customer cannot post to the books
s, _ = call('POST', '/journal', ama_token, {'memo': 'Nope', 'lines': [
    {'account': '1010 Cash on Hand — Teller Chest', 'debit': 1, 'credit': 0},
    {'account': '2010 Member Savings Deposits (Susu)', 'debit': 0, 'credit': 1},
]})
check('11c CUSTOMER-BLOCKED-403', s == 403, str(s))

# 12 REVERSAL — append-only mirrored entry, original stays in the books
s, rev = call('POST', f'/journal/{jv}/reverse', kwesi_token)
check('12 REVERSE-201', s == 201 and rev.get('source') == f'reversal:{jv}' and rev.get('entryNo') != jv,
      f'{rev.get("entryNo")} · source {rev.get("source")}')
s, err = call('POST', f'/journal/{jv}/reverse', kwesi_token)
check('12b REVERSING-A-REVERSAL-400', s == 400, str(s))
s, err = call('POST', '/journal/JV-99999/reverse', kwesi_token)
check('12c UNKNOWN-ENTRY-404', s == 404, str(s))

# 12d the books still balance after the manual post + reversal
s, journal = call('GET', '/journal?limit=50', kwesi_token)
balanced = all(
    abs(sum(l['debit'] for l in e['lines']) - sum(l['credit'] for l in e['lines'])) < 0.001
    for e in journal
) if isinstance(journal, list) else False
check('12d BOOKS-BALANCED-AFTER-MANUAL', s == 200 and balanced, f'{len(journal)} entries all balanced')

# Complete recorded journal arithmetic, independent of recent-list pagination.
from datetime import datetime, timezone
report_day=datetime.now(timezone.utc).date().isoformat()
s, tb=call('GET',f'/journal/trial-balance?from={report_day}&to={report_day}',kwesi_token)
check('12e TRIAL-BALANCE',s==200 and tb.get('status')=='recorded_journal_arithmetic_only' and tb.get('authorization')=='not_authorized' and tb.get('entryCount',0)>=2 and tb.get('totals',{}).get('debitP')==tb.get('totals',{}).get('creditP') and tb.get('totals',{}).get('closingDebitP')==tb.get('totals',{}).get('closingCreditP'))
check('12h CANDIDATE-MAPPING',s==200 and tb.get('mapping',{}).get('authorization')=='not_authorized' and len(tb.get('mapping',{}).get('rows',[]))==len(tb.get('accounts',[])))
check('12i CLASS-ARITHMETIC',s==200 and tb.get('classBreakdown',{}).get('authorization')=='not_authorized' and tb.get('classBreakdown',{}).get('total',{}).get('debitP')==tb.get('totals',{}).get('debitP') and sum(g['labelCount'] for g in tb.get('classBreakdown',{}).get('groups',[]))==len(tb.get('accounts',[])))
s,_=call('GET',f'/journal/trial-balance?from={report_day}&to={report_day}',ama_token)
check('12f TRIAL-BALANCE-ROLE',s==403)
s,_=call('GET','/journal/trial-balance?from=2026-02-30&to=2026-03-01',kwesi_token)
check('12g TRIAL-BALANCE-DATE',s==400)
from urllib.parse import urlencode
ledger_account=next(x for x in tb['accounts'] if x['debitP'] or x['creditP'])
ledger_path='/journal/account-ledger?'+urlencode({'account':ledger_account['account'],'from':report_day,'to':report_day})
s,detail=call('GET',ledger_path,kwesi_token)
check('12j ACCOUNT-LEDGER',s==200 and detail.get('authorization')=='not_authorized' and all(detail.get(k)==ledger_account[k] for k in ['openingP','debitP','creditP','closingP']) and len(detail.get('movements',[]))>0 and detail['movements'][-1]['runningP']==ledger_account['closingP'])
s,_=call('GET',ledger_path,ama_token)
check('12k ACCOUNT-LEDGER-ROLE',s==403)
s,_=call('GET','/journal/account-ledger?account=&from=2026-01-01&to=2026-01-02',kwesi_token)
check('12l ACCOUNT-LEDGER-INPUT',s==400)


# 13 COMPLIANCE READS THE AUDIT TRAIL (but cannot post journals)
s, gifty = login('0201110006')
check('13 COMPLIANCE-LOGIN', s == 200 and gifty['user']['role'] == 'compliance_officer', gifty['user']['name'])
gifty_token = gifty['accessToken']
s, audit = call('GET', '/audit?limit=100', gifty_token)
actions = [a['action'] for a in audit] if isinstance(audit, list) else []
check('13b COMPLIANCE-READS-AUDIT', s == 200 and {'loan.disburse', 'journal.post', 'journal.reverse'}.issubset(set(actions)),
      f'{len(audit)} entries · journal actions visible')
check('13ba COMPLIANCE-AUDIT-DETAIL-WITHHELD',s==200 and bool(audit) and all('detail' not in row and row.get('detailStatus')=='withheld' for row in audit))
for bad in ['-1','0','501','1.5','1e2','20junk','']:
    s,_=call('GET','/audit?limit='+bad,gifty_token)
    check('13bb AUDIT-LIMIT-INVALID-'+repr(bad),s==400)
s,rows=call('GET','/audit?limit=1',gifty_token)
check('13bc AUDIT-LIMIT-BOUNDED',s==200 and len(rows)==1)
s,_=call('GET','/audit?limit=1',ama_token)
check('13bd AUDIT-FOREIGN-ROLE-DENIED',s==403)
s, _ = call('POST', '/journal', gifty_token, {'memo': 'Read-only role', 'lines': [
    {'account': '1010 Cash on Hand — Teller Chest', 'debit': 1, 'credit': 0},
    {'account': '2010 Member Savings Deposits (Susu)', 'debit': 0, 'credit': 1},
]})
check('13c COMPLIANCE-BLOCKED-POST-403', s == 403, str(s))

# 14 AUDIT ACTOR — the manual journal's audit row carries the JWT-resolved identity
s, audit = call('GET', '/audit?limit=100', daniel_token)
jpost = next((a for a in audit if a['action'] == 'journal.post' and a['entityId'] == jv), None) if isinstance(audit, list) else None
jrev = next((a for a in audit if a['action'] == 'journal.reverse' and a['entityId'] == jv), None) if isinstance(audit, list) else None
check('14 AUDIT-JOURNAL-ACTOR', jpost is not None and jpost.get('actorName') == 'Kwesi Nyarko' and jpost.get('actorRole') == 'accountant'
      and jrev is not None and jrev.get('detail', {}).get('reversalEntryNo') == rev.get('entryNo'),
      f'post {jpost["actorName"]}/{jpost["actorRole"]} · reverse {jrev["actorName"]}' if jpost and jrev else 'missing')


# Transfer regression: no partial debit, paired records, and no self transfer.
def main_balance_for(token):
    status, wallets = call('GET', '/wallets', token)
    assert status == 200
    return round(next(w['balance'] for w in wallets if w['type'] == 'main') * 100)

s, kwame = login('0209876543')
assert s == 200
kt = kwame['accessToken']
from uuid import uuid4
a0, k0 = main_balance_for(ama_token), main_balance_for(kt)
transfer={'recipientPhone': '+233209876543', 'expectedRecipientName':kwame['user']['name'], 'amount': 10.25,'requestId':str(uuid4())}
for terms in [{k:v for k,v in transfer.items() if k!='expectedRecipientName'},{**transfer,'expectedRecipientName':'Synthetic wrong recipient'}]:
    s,_=call('POST','/transactions/transfer',ama_token,terms)
    check('15 CONFIRM-RECIPIENT-BEFORE-DEBIT',s==400 and main_balance_for(ama_token)==a0 and main_balance_for(kt)==k0)

s, result = call('POST', '/transactions/transfer', ama_token, transfer)
check('15 TRANSFER-CONSERVES-BALANCES', s == 201 and main_balance_for(ama_token) == a0 - 1025 and main_balance_for(kt) == k0 + 1025)
receipt=result['receipt']
check('15a TRANSFER-PRIVATE-RECEIPT',receipt['amountP']==1025 and receipt['senderAfterP']==a0-1025 and receipt['journalEntryNo'].startswith('JV-') and not any(k in receipt for k in ['recipientId','recipientBeforeP','recipientAfterP']))
s,r=call('POST','/transactions/transfer',ama_token,transfer)
check('15a2 TRANSFER-REPLAY',s==201 and r['replayed'] and r['receipt']['id']==receipt['id'] and main_balance_for(ama_token)==a0-1025 and main_balance_for(kt)==k0+1025)
s,r=call('POST','/transactions/transfer',ama_token,{k:v for k,v in transfer.items() if k!='expectedRecipientName'})
check('15a2b LEGACY-EXACT-RECEIPT-REPLAY',s==201 and r['replayed'] and r['receipt']['id']==receipt['id'] and main_balance_for(ama_token)==a0-1025 and main_balance_for(kt)==k0+1025)
s,_=call('POST','/transactions/transfer',ama_token,{**transfer,'expectedRecipientName':'Synthetic wrong recipient'})
check('15a2c RECIPIENT-CHANGED-TERMS-DENIED',s==409 and main_balance_for(ama_token)==a0-1025 and main_balance_for(kt)==k0+1025)
s,_=call('POST','/transactions/transfer',ama_token,{**transfer,'amount':10.26})
check('15a3 TRANSFER-CHANGED-TERMS-DENIED',s==409)
s,r=call('GET','/transactions/internal-transfers',kt)
check('15a4 TRANSFER-OTHER-OWNER-DENIED',s==200 and not any(x['id']==receipt['id'] for x in r['receipts']))
s,r=call('GET','/transactions/internal-transfers',ama_token)
check('15a5 TRANSFER-HISTORY',s==200 and any(x['id']==receipt['id'] for x in r['receipts']))
s,r=call('GET','/transactions/recorded-history?limit=100',ama_token)
check('15b RECORDED-HISTORY-OWNER-AND-AMOUNT',s==200 and r['scope']=='recent_recorded_transactions_only' and all(x['userId']==ama['user']['id'] for x in r['rows']) and any(x['reference']==receipt['reference'] and x['amountP']==1025 for x in r['rows']))
s,r=call('GET','/transactions/recorded-history?limit=100',kt)
check('15b2 RECORDED-HISTORY-RECIPIENT-ONLY',s==200 and all(x['userId']==kwame['user']['id'] for x in r['rows']) and any(x['reference']==receipt['reference']+'-C' for x in r['rows']) and not any(x['reference']==receipt['reference'] for x in r['rows']))
s,r=call('GET','/transactions/recorded-history?limit=1',ama_token)
check('15b3 RECORDED-HISTORY-BOUND',s==200 and len(r['rows'])==1 and isinstance(r['hasMore'],bool))
for bad in ['0','-1','101','1e2','1.5']:
    s,_=call('GET','/transactions/recorded-history?limit='+bad,ama_token);check('15b4 RECORDED-HISTORY-LIMIT-'+bad,s==400)
s,_=call('GET','/transactions/recorded-history',kwesi_token)
check('15b5 RECORDED-HISTORY-STAFF-DENIED',s==403)
s,_=call('GET','/transactions/recorded-history')
check('15b6 RECORDED-HISTORY-ANONYMOUS-DENIED',s==401)
s,_=call('POST','/transactions/transfer',kwesi_token,transfer)
check('15a6 TRANSFER-STAFF-DENIED',s==403)
s,j=call('GET','/journal?limit=200',kwesi_token)
lines=[e['lines'] for e in j if e['entryNo']==receipt['journalEntryNo']]
check('15a7 TRANSFER-JOURNAL',s==200 and len(lines)==1 and sum(x['debit'] for x in lines[0])==10.25 and sum(x['credit'] for x in lines[0])==10.25 and all(x['account'].startswith('2030') for x in lines[0]))
a1 = main_balance_for(ama_token)
for phone, label in [('0241234567', 'SELF'), ('0200000000', 'UNKNOWN'), ('0201110001', 'NO-WALLET')]:
    s, _ = call('POST', '/transactions/transfer', ama_token, {'recipientPhone': phone, 'amount': 1,'requestId':str(uuid4())})
    check('15b TRANSFER-' + label + '-ROLLBACK', s in (400, 404) and main_balance_for(ama_token) == a1)

# Journal invariants: balanced totals alone do not validate individual lines.
valid_lines = [{'account':'1030 GCB Bank — Operation Account','debit':1,'credit':0},{'account':'1010 Cash on Hand — Teller Chest','debit':0,'credit':1}]
for label, lines in [('DUAL-SIDED',[{'account':'1030 Bank','debit':1,'credit':1},{'account':'1010 Cash','debit':1,'credit':1}]),('SUB-PESEWA',[{'account':'1030 Bank','debit':1.001},{'account':'1010 Cash','credit':1.001}]),('ZERO-LINE',valid_lines+[{'account':'1010 Cash','debit':0,'credit':0}])]:
    s,_=call('POST','/journal',kwesi_token,{'memo':'Invalid fixture','lines':lines})
    check('16 JOURNAL-REJECT-'+label,s==400,str(s))
s,_=call('POST','/journal',kwesi_token,{'memo':'Reserved source fixture','source':'loan_disbursement','lines':valid_lines})
check('16b JOURNAL-SOURCE-RESERVED',s==400,str(s))
if disb_entries:
    s,_=call('POST','/journal/'+disb_entries[0]['entryNo']+'/reverse',kwesi_token)
    check('16c DOMAIN-REVERSAL-REQUIRES-DOMAIN',s==400,str(s))

for label,patch in [('FRACTIONAL-TERM',{'termMonths':2.5}),('FRACTIONAL-PESEWA',{'amount':500.001})]:
    s,_=call('POST','/loans/apply',ama_token,{'type':'personal','productId':'lp-001','amount':500,'termMonths':3,'purpose':'Validation fixture',**patch})
    check('17 LOAN-REJECT-'+label,s==400,str(s))

# Wallet repayment: exact allocation, replay safety, ownership and closing.
from uuid import uuid4
before=main_balance_for(ama_token)
resolution_path=f'/loans/{loan_id}/resolution-reviews'
s,rv=call('GET',resolution_path,daniel_token)
check('18r RESOLUTION-SOURCE-VERIFIED',s==200 and rv['source']['principalP']==50000 and rv['source']['interestP']==2500 and rv['source']['writeOffEligible']==False)
resolution_terms={'requestId':str(uuid4()),'kind':'negotiated_settlement','recoveryP':30000,'sourceHash':rv['source']['sourceHash'],'note':'Synthetic negotiated recovery evidence'}
s,_=call('POST',resolution_path,ama_token,resolution_terms)
check('18r2 CUSTOMER-PROPOSAL-DENIED',s==403)
s,_=call('POST',resolution_path,daniel_token,{**resolution_terms,'kind':'write_off','recoveryP':0})
check('18r3 ACTIVE-WRITEOFF-DENIED',s==400)
s,rp=call('POST',resolution_path,daniel_token,resolution_terms)
check('18r4 RESOLUTION-RECORDED',s==201 and rp['authorization']=='not_authorized' and main_balance_for(ama_token)==before)
resolution_id=rp['id']
s,rp=call('POST',resolution_path,daniel_token,resolution_terms)
check('18r5 RESOLUTION-REPLAY',s==201 and rp['replayed'] and rp['id']==resolution_id)
s,_=call('POST',resolution_path+'/'+resolution_id+'/decision',daniel_token,{'decision':'reviewed','note':'Synthetic self review'})
check('18r6 RESOLUTION-SELF-REVIEW-DENIED',s==403)
request={'amount':170.01,'requestId':str(uuid4())}
s,r=call('POST',f'/loans/{loan_id}/repay-wallet',ama_token,request)
receipt=r.get('receipt',{})
check('18 REPAY-ALLOCATED',s==200 and receipt.get('principalP')==16666 and receipt.get('interestP')==335 and receipt.get('remainingP')==35499 and main_balance_for(ama_token)==before-17001,str(s))
s,r=call('POST',f'/loans/{loan_id}/repay-wallet',ama_token,request)
check('18b REPLAY-NO-SECOND-DEBIT',s==200 and r.get('replayed') is True and r.get('receipt',{}).get('id')==receipt.get('id') and main_balance_for(ama_token)==before-17001)
s,r=call('GET',f'/loans/{loan_id}/repayments/'+request['requestId'],ama_token)
check('18ba REQUEST-RECEIPT-LOOKUP',s==200 and r['status']=='confirmed' and r['receipt']['id']==receipt['id'] and r['receipt']['requestId']==request['requestId'] and main_balance_for(ama_token)==before-17001)
s,r=call('GET',f'/loans/{loan_id}/repayments/'+str(uuid4()),ama_token)
check('18bb UNKNOWN-REQUEST-NOT-CANCELLED',s==200 and r=={'status':'not_found','receipt':None})
s,_=call('GET',f'/loans/{loan_id}/repayments/'+request['requestId'],kt)
check('18bc OTHER-CUSTOMER-RECEIPT-DENIED',s==404)
s,_=call('GET',f'/loans/{loan_id}/repayments/invalid',ama_token)
check('18bd INVALID-REQUEST-ID-DENIED',s==400)
s,_=call('POST',f'/loans/{loan_id}/repay-wallet',ama_token,{**request,'amount':170.02})
check('18c REPLAY-AMOUNT-CONFLICT',s==400)
s,_=call('POST',f'/loans/{loan_id}/repay-wallet',kt,{'amount':1,'requestId':str(uuid4())})
check('18d OTHER-CUSTOMER-BLOCKED',s==404)
s,_=call('POST',f'/loans/{loan_id}/repay-wallet',ama_token,{'amount':355,'requestId':str(uuid4())})
check('18e OVERPAYMENT-ROLLBACK',s==400 and main_balance_for(ama_token)==before-17001)
# Principal-loss sensitivity uses explicit assumptions only; no journal or loan mutation.
s,r=call('GET','/loans/portfolio-monitoring',kwesi_token)
check('65 PORTFOLIO-FINGERPRINT',s==200 and len(r['evidenceFingerprint'])==64 and r['eligibleCount']>0)
check('65a PORTFOLIO-RECORDED-SOURCES',s==200 and r['evidenceBasis']=='recorded_source_postings_checked' and r['excludedCount']>0 and r['principalP']>=33334)
terms={'evidenceFingerprint':r['evidenceFingerprint'],'asOf':r['asOf'],'ratesBps':[1000,1000,1000,1000,1000],'rationale':'Synthetic principal loss sensitivity only'}
s,_=call('POST','/loans/impairment-preview',kwesi_token,{**terms,'evidenceFingerprint':'0'*64})
check('65b STALE-PORTFOLIO-DENIED',s==409)
s,r=call('POST','/loans/impairment-preview',kwesi_token,terms)
check('65c PRINCIPAL-SENSITIVITY-NO-POSTING',s==200 and r['authorization']=='not_authorized' and r['evidenceBasis']=='recorded_source_postings_checked' and r['scenarioP']==sum(b['scenarioP'] for b in r['buckets']) and r['scenarioP']<=r['principalP'] and r['excludedCount']>0)
s,_=call('POST','/loans/impairment-preview',ama_token,terms)
check('65d SENSITIVITY-CUSTOMER-DENIED',s==403)

s,_=call('POST',resolution_path+'/'+resolution_id+'/decision',kwesi_token,{'decision':'reviewed','note':'Synthetic stale resolution'})
check('18r7 STALE-RESOLUTION-DENIED',s==409)
s,rp=call('POST',resolution_path+'/'+resolution_id+'/decision',kwesi_token,{'decision':'rejected','note':'Loan repayment changed source'})
check('18r8 STALE-RESOLUTION-REJECTED',s==200 and rp['status']=='rejected')
s,rv=call('GET',resolution_path,daniel_token)
check('18r9 RECONCILED-REMAINING-TERMS',s==200 and rv['source']['principalP']==33334 and rv['source']['interestP']==2165 and not rv['rows'][0]['sourceCurrent'])
terms2={**resolution_terms,'requestId':str(uuid4()),'sourceHash':rv['source']['sourceHash'],'recoveryP':20000}
s,rp=call('POST',resolution_path,daniel_token,terms2)
check('18r10 RESOLUTION-REVISED',s==201)
s,rp=call('POST',resolution_path+'/'+rp['id']+'/decision',kwesi_token,{'decision':'reviewed','note':'Independent synthetic proposal review'})
check('18r11 REVIEW-NO-CONTRACT-CHANGE',s==200 and rp['authorization']=='not_authorized' and main_balance_for(ama_token)==before-17001)
rc_path=f'/loans/{loan_id}/repayment-correction-reviews'
s,rc=call('GET',rc_path,daniel_token)
check('18rc LATEST-CORRECTION-SOURCE',s==200 and rc['source']['receiptId']==receipt['id'] and rc['source']['restoredRemainingP']==52500 and rc['source']['restoredPaidP']==0)
rc_terms={'requestId':str(uuid4()),'sourceHash':rc['source']['sourceHash'],'receiptId':receipt['id'],'note':'Synthetic repayment correction proposal'}
s,_=call('POST',rc_path,ama_token,rc_terms)
check('18rc2 CUSTOMER-CORRECTION-DENIED',s==403)
s,rc=call('POST',rc_path,daniel_token,rc_terms)
check('18rc3 CORRECTION-PREPARED',s==201 and rc['status']=='pending' and rc['authorization']=='not_authorized')
rc_id=rc['id']
s,rc=call('POST',rc_path,daniel_token,rc_terms)
check('18rc4 CORRECTION-REPLAY',s==201 and rc['replayed'] and rc['id']==rc_id)
s,_=call('POST',rc_path+'/'+rc_id+'/decision',daniel_token,{'decision':'reviewed','note':'Synthetic self review'})
check('18rc5 SELF-REVIEW-DENIED',s==403)
payoff_path=f'/loans/{loan_id}/payoff-wallet'
payoff_before=main_balance_for(ama_token)
s,_=call('POST',payoff_path,ama_token,{'amount':354.98,'requestId':str(uuid4())})
check('18e2 PAYOFF-PARTIAL-DENIED',s==409 and main_balance_for(ama_token)==payoff_before)
s,_=call('POST',payoff_path,ama_token,request)
check('18e3 PAYOFF-PRIOR-PARTIAL-DENIED',s==400 and main_balance_for(ama_token)==payoff_before)
s,_=call('POST',payoff_path,kt,{'amount':354.99,'requestId':str(uuid4())})
check('18e4 FOREIGN-PAYOFF-DENIED',s==404)
payoff_request={'amount':354.99,'requestId':str(uuid4())}
s,r=call('POST',payoff_path,ama_token,payoff_request)
final_receipt=r.get('receipt',{})
check('18f FINAL-SETTLEMENT',s==200 and final_receipt.get('remainingP')==0 and final_receipt.get('principalP',0)+receipt.get('principalP',0)==50000 and final_receipt.get('interestP',0)+receipt.get('interestP',0)==2500 and main_balance_for(ama_token)==before-52500)
s,ls=call('GET','/loans',ama_token)
closed=next((l for l in ls if l['id']==loan_id),{}) if isinstance(ls,list) else {}
check('18g LOAN-CLOSED',s==200 and closed.get('status')=='repaid' and closed.get('remainingBalance')==0 and closed.get('totalPaid')==525)
s,_=call('POST',rc_path+'/'+rc_id+'/decision',kwesi_token,{'decision':'reviewed','note':'Synthetic stale correction review'})
check('18rc6 STALE-CORRECTION-DENIED',s==409)
s,rc=call('POST',rc_path+'/'+rc_id+'/decision',kwesi_token,{'decision':'rejected','note':'Later payoff changed receipt'})
check('18rc7 STALE-CORRECTION-REJECTED',s==200 and rc['status']=='rejected')
s,rc=call('GET',rc_path,daniel_token)
check('18rc8 CLOSED-LOAN-RESTORE-PREVIEW',s==200 and rc['source']['receiptId']==final_receipt['id'] and rc['source']['restoredPaidP']==17001 and rc['source']['restoredRemainingP']==35499 and rc['source']['restoredStatus']=='active')
rc_new={**rc_terms,'requestId':str(uuid4()),'receiptId':rc['source']['receiptId'],'sourceHash':rc['source']['sourceHash']}
s,rc=call('POST',rc_path,daniel_token,rc_new)
check('18rc9 LATEST-CORRECTION-REVISED',s==201)
s,rc=call('POST',rc_path+'/'+rc['id']+'/decision',kwesi_token,{'decision':'reviewed','note':'Independent synthetic restoration review'})
rc_reviewed_id=rc['id']
check('18rc10 REVIEW-NO-DEBIT-OR-CREDIT',s==200 and rc['status']=='reviewed' and rc['authorization']=='not_authorized' and main_balance_for(ama_token)==before-52500)
s,_=call('POST',f'/loans/{loan_id}/repay-wallet',ama_token,{'amount':1,'requestId':str(uuid4())})
check('18h CLOSED-LOAN-NO-SECOND-PAYMENT',s==400)
s,journal=call('GET','/journal?limit=100',kwesi_token)
repay=[e for e in journal if e.get('source')=='loan_repayment'] if isinstance(journal,list) else []
check('18i REPAYMENT-BOOKS',s==200 and len(repay)==2 and sum(round(l['credit']*100) for e in repay for l in e['lines'] if l['account'].startswith('1040'))==50000 and sum(round(l['credit']*100) for e in repay for l in e['lines'] if l['account'].startswith('4020'))==2500)

# Synthetic group fixture: membership is authoritative, not a client role label.
s,gs=call('GET','/susu/groups',ama_token)
check('19 MEMBER-GROUPS',s==200 and {g['id'] for g in gs}=={'grp-001','grp-002','grp-cycle-qa','grp-payout-qa'} and all(g['myRole']=='member' for g in gs))
s,gs=call('GET','/susu/groups',kt)
check('19b NONMEMBER-GROUPS-HIDDEN',s==200 and {g['id'] for g in gs}=={'grp-cycle-qa','grp-payout-qa'})
s,gd=call('GET','/susu/admin-directory',daniel_token)
check('19c ADMIN-GROUP-DIRECTORY',s==200 and gd.get('scope')=='recorded_institution_group_directory_only' and gd.get('hasMore') is False and {'grp-001','grp-002','grp-cycle-qa','grp-payout-qa'}<={g['id'] for g in gd.get('rows',[])} and all(set(g)=={'id','name','contributionFrequency','contributionAmount','memberCount','status'} for g in gd['rows']))
for denied in [ama_token,kt,kwesi_token]:
    s,_=call('GET','/susu/admin-directory',denied);check('19d GROUP-DIRECTORY-NONADMIN-DENIED',s==403)
s,_=call('GET','/susu/admin-directory');check('19e GROUP-DIRECTORY-ANONYMOUS-DENIED',s==401)

req={'groupId':'grp-001','amount':500,'requestId':str(uuid4())}
a0,k0=main_balance_for(ama_token),main_balance_for(kt)
s,_=call('POST','/susu/contribute',kt,req)
check('19c NONMEMBER-CONTRIBUTION-BLOCKED',s==404 and main_balance_for(kt)==k0)
s,_=call('POST','/susu/contribute',ama_token,{**req,'amount':499.99})
check('19d WRONG-SCHEDULE-AMOUNT',s==400 and main_balance_for(ama_token)==a0)
s,r=call('POST','/susu/contribute',ama_token,req)
sc=r.get('contribution',{})
check('19e CONTRIBUTION-RECEIPT',s==201 and sc.get('amountP')==50000 and sc.get('journalEntryNo') and main_balance_for(ama_token)==a0-50000)
s,r=call('POST','/susu/contribute',ama_token,req)
check('19f CONTRIBUTION-REPLAY',s==201 and r.get('replayed') is True and r.get('contribution',{}).get('id')==sc.get('id') and main_balance_for(ama_token)==a0-50000)
s,_=call('POST','/susu/contribute',ama_token,{**req,'requestId':str(uuid4())})
check('19g DUPLICATE-PERIOD-BLOCKED',s==400 and main_balance_for(ama_token)==a0-50000)
s,j=call('GET','/journal?limit=100',kwesi_token)
e=next((e for e in j if e['entryNo']==sc.get('journalEntryNo')), {})
check('19h CONTRIBUTION-JOURNAL',s==200 and e.get('source')=='susu_contribution' and sum(l['debit'] for l in e.get('lines',[]) if l['account'].startswith('2030'))==500 and sum(l['credit'] for l in e.get('lines',[]) if l['account'].startswith('2010'))==500)

# Payout eligibility checks do not release money or rotate a group.
s,treasurer=login('0246677889')
assert s==200
pt=treasurer['accessToken']
s,_=call('GET','/susu/admin-directory',pt);check('19d GROUP-DIRECTORY-TREASURER-DENIED',s==403)
from datetime import date, timedelta
today=date.today(); monday=(today-timedelta(days=today.weekday())).isoformat()
proposal={'groupId':'grp-002','beneficiaryId':'usr-001','periods':[monday]}
s,_=call('POST','/susu/payout-readiness',ama_token,proposal)
check('20 PAYOUT-CUSTOMER-BLOCKED',s==403)
s,_=call('POST','/susu/payout-readiness',pt,{**proposal,'groupId':'grp-001'})
check('20b UNMANAGED-GROUP-BLOCKED',s==404)
balance=main_balance_for(ama_token)
s,r=call('POST','/susu/payout-readiness',pt,proposal)
check('20c LEGACY-POOL-NOT-AUTHORIZED',s==200 and r.get('eligible') is False and 'ROSTER_NOT_RECONCILED' in r.get('reasons',[]) and r.get('authorization')=='not_authorized' and main_balance_for(ama_token)==balance)

# Scoped read-only cycle planning rejects unreconciled legacy group rosters.
s,r=call('GET','/susu/groups/grp-002/planning-roster',pt)
check('20d PLAN-LEGACY-ROSTER-BLOCKED',s==200 and r.get('canPlan') is False and len(r.get('members',[]))==1)
s,_=call('GET','/susu/groups/grp-001/planning-roster',pt)
check('20e PLAN-UNMANAGED-GROUP-DENIED',s==404)
s,_=call('GET','/susu/groups/grp-002/planning-roster',ama_token)
check('20f PLAN-CUSTOMER-DENIED',s==403)
s,_=call('POST','/susu/cycle-plan-preview',pt,{'groupId':'grp-002','order':['usr-001','usr-002'],'firstPeriod':(today+timedelta(days=7)).isoformat(),'periodsPerRound':1})
check('20g LEGACY-CYCLE-PREVIEW-DENIED',s==400)

# Positive planning, correction and independent review using an explicitly synthetic roster.
next_monday=(today+timedelta(days=7-today.weekday())).isoformat()
plan_input={'groupId':'grp-cycle-qa','order':['usr-002','usr-001'],'firstPeriod':next_monday,'periodsPerRound':2}
s,r=call('POST','/susu/cycle-plan-preview',pt,plan_input)
check('20h PLAN-CALCULATION',s==200 and r.get('totalExpectedP')==10000 and r['rounds'][0]['beneficiaryId']=='usr-002' and r['authorization']=='not_authorized')
s,r=call('POST','/susu/cycle-drafts',pt,plan_input)
check('20i CYCLE-DRAFT-SAVED',s==201 and r.get('revision')==1)
cycle_id=r['id']
s,_=call('POST','/susu/cycle-drafts',pt,plan_input)
check('20j DUPLICATE-CYCLE-DENIED',s==409)
s,_=call('POST','/susu/cycle-drafts/'+cycle_id+'/review',pt,{'decision':'reviewed','note':'Maker cannot independently review'})
check('20k MAKER-REVIEW-DENIED',s==403)
s,r=call('POST','/susu/cycle-drafts/'+cycle_id+'/review',kwesi_token,{'decision':'rejected','note':'Synthetic order requires correction'})
check('20l CYCLE-REJECTION-RECORDED',s==200 and r.get('status')=='rejected')
s,r=call('POST','/susu/cycle-drafts',pt,{**plan_input,'order':['usr-001','usr-002'],'supersedesId':cycle_id,'correctionReason':'Synthetic order corrected'})
check('20m CYCLE-REVISION-SAVED',s==201 and r.get('revision')==2)
replacement_id=r['id']
s,r=call('POST','/susu/cycle-drafts/'+replacement_id+'/review',kwesi_token,{'decision':'reviewed','note':'Synthetic plan reviewed'})
check('20n CYCLE-REVIEW-NO-AUTHORITY',s==200 and r.get('authorization')=='not_authorized')
s,r=call('GET','/susu/cycle-drafts',pt)
check('20o CYCLE-HISTORY-PRESERVED',s==200 and len([v for v in r if v['groupId']=='grp-cycle-qa'])==2 and any(v['groupId']=='grp-cycle-qa' and v['revision']==2 and v['snapshot']['rounds'][0]['beneficiaryId']=='usr-001' for v in r) and any(v['groupId']=='grp-cycle-qa' and v['status']=='rejected' for v in r))
s,_=call('GET','/susu/cycle-drafts',ama_token)
check('20p CYCLE-CUSTOMER-DENIED',s==403)
s,_=call('POST','/susu/cycle-drafts/'+replacement_id+'/authorize-schedule',kwesi_token,{'note':'Synthetic unauthorized authorizer'})
check('20q CYCLE-REVIEWER-CANNOT-AUTHORIZE',s==403)
s,_=call('POST','/susu/cycle-drafts/'+cycle_id+'/authorize-schedule',daniel_token,{'note':'Synthetic rejected proposal test'})
check('20r REJECTED-SCHEDULE-NOT-AUTHORIZED',s==409)
s,r=call('POST','/susu/cycle-drafts/'+replacement_id+'/authorize-schedule',daniel_token,{'note':'Synthetic schedule authorization only'})
check('20s SCHEDULE-AUTHORIZED-NO-PAYOUT',s==200 and r.get('scheduleStatus')=='authorized' and r.get('payoutAuthority') is False)
s,_=call('POST','/susu/cycle-drafts/'+replacement_id+'/authorize-schedule',daniel_token,{'note':'Synthetic duplicate authorization test'})
check('20t DUPLICATE-SCHEDULE-AUTHORIZATION-DENIED',s==409)
# The authorized start is in the future; payment and rotation remain unavailable.
from uuid import uuid4
before_cycle=main_balance_for(ama_token)
s,_=call('POST','/susu/contribute',ama_token,{'groupId':'grp-cycle-qa','amount':12.5,'requestId':str(uuid4())})
check('20u EARLY-COLLECTION-BLOCKED',s==400 and main_balance_for(ama_token)==before_cycle)
s,_=call('POST','/susu/payout-readiness',pt,{'groupId':'grp-cycle-qa','beneficiaryId':'usr-002','periods':[next_monday]})
check('20v ALTERNATE-BENEFICIARY-SCHEDULE-DENIED',s==400)
s,r=call('POST','/susu/payout-readiness',pt,{'groupId':'grp-cycle-qa','beneficiaryId':'usr-001','periods':[next_monday,(date.fromisoformat(next_monday)+timedelta(days=7)).isoformat()]})
check('20w AUTHORIZED-FUTURE-POOL-NOT-PAYABLE',s==200 and r.get('eligible') is False and r.get('scheduleStatus')=='authorized_schedule_only' and r.get('authorization')=='not_authorized')



# Authoritative contractual schedules and receipt reconciliation.
s,schedule=call('GET',f'/loans/{loan_id}/schedule',ama_token)
check('21 SCHEDULE-CLOSED-AND-RECONCILED',s==200 and schedule.get('status')=='available' and schedule.get('remainingP')==0 and schedule.get('arrearsP')==0 and len(schedule.get('receipts',[]))==2 and all(r['status']=='paid' for r in schedule.get('installments',[])))
check('21a CONTRACTUAL-PAYOFF-EVIDENCE',schedule.get('contractualPayoff',{}).get('amountP')==0 and schedule['contractualPayoff']['rebateP']==0 and schedule['contractualPayoff']['authorization']=='not_authorized')
s,_=call('GET',f'/loans/{loan_id}/schedule',kt)
check('21b SCHEDULE-OTHER-CUSTOMER-BLOCKED',s==404)
s,legacy=call('GET','/loans/ln-001/schedule',ama_token)
check('21c LEGACY-SCHEDULE-NOT-INVENTED',s==200 and legacy.get('status')=='unavailable' and legacy.get('reason')=='LEGACY_QUOTE_NOT_RECONCILED')
s,report=call('GET',f'/loans/{loan_id}/schedule',kwesi_token)
check('21d ACCOUNTANT-SCHEDULE-ACCESS',s==200 and report.get('status')=='available' and report.get('paidP')==52500)

# Synthetic login-policy checks; no external services or customer records.
s,alias=login('+233 24 123 4567')
check('22 INTERNATIONAL-PHONE-LOGIN',s==200 and alias.get('user',{}).get('id')==ama['user']['id'])
s,_=login('0241234567',pin='abcdef')
check('22b NONNUMERIC-PIN-REJECTED',s==400)
s,profile=call('GET','/auth/me',ama_token)
check('22c PROFILE-NO-PASSWORD-HASH',s==200 and profile.get('id')==ama['user']['id'] and 'passwordHash' not in profile)
# Disposable synthetic unknown identity: aliases share the same durable attempt budget.
for n in range(5):
    s,_=login('0209999999',pin='999999')
    check('22d SHARED-LOGIN-ATTEMPT-'+str(n+1),s==401)
s,_=login('+233 20 999 9999',pin='999999')
check('22e ALIAS-LOGIN-BUDGET-DENIED',s==429)


# Separate synthetic sessions can be revoked independently.
s,second=login('0241234567')
assert s==200
second_token=second['accessToken']
check('23 SESSION-TOKENS-DISTINCT',second_token!=ama_token)
s,r=call('POST','/auth/logout',second_token)
check('23b LOGOUT-REVOKES-SESSION',s==200 and r.get('revoked') is True)
s,_=call('GET','/auth/me',second_token)
check('23c REVOKED-SESSION-DENIED',s==401)
s,_=call('GET','/auth/me',ama_token)
check('23d OTHER-SESSION-PRESERVED',s==200)
# Own active sessions only, independent revocation and exact replay.
s,r=login('0241234567');assert s==200
third_token=r['accessToken']
s,r=call('GET','/auth/sessions',third_token)
check('23e ACTIVE-SESSION-LIST',s==200 and sum(x['current'] for x in r['sessions'])==1 and all(set(x)=={'id','createdAt','expiresAt','current'} for x in r['sessions']))
third_id=next(x['id'] for x in r['sessions'] if x['current'])
s,r=call('GET','/auth/sessions',ama_token)
check('23f OWNER-SESSION-VISIBLE',s==200 and any(x['id']==third_id and not x['current'] for x in r['sessions']))
current_id=next(x['id'] for x in r['sessions'] if x['current'])
s,_=call('POST','/auth/sessions/'+current_id+'/revoke',ama_token)
check('23g CURRENT-SESSION-REVOKE-DENIED',s==400)
s,_=call('POST','/auth/sessions/'+third_id+'/revoke',kt)
check('23h FOREIGN-SESSION-REVOKE-DENIED',s==404)
s,r=call('POST','/auth/sessions/'+third_id+'/revoke',ama_token)
check('23i OWNER-SESSION-REVOKED',s==200 and r['revoked'] and not r['replayed'])
s,_=call('GET','/auth/me',third_token)
check('23j REVOKED-TOKEN-DENIED',s==401)
s,r=call('POST','/auth/sessions/'+third_id+'/revoke',ama_token)
check('23k OWNER-SESSION-REPLAY',s==200 and r['replayed'])
s,r=call('GET','/auth/sessions',ama_token)
check('23l REVOKED-SESSION-ABSENT',s==200 and all(x['id']!=third_id for x in r['sessions']))


# Revoke every other active session while preserving the current and foreign sessions.
s,r=login('0241234567');assert s==200
fourth_token=r['accessToken']
s,r=login('0241234567');assert s==200
fifth_token=r['accessToken']
s,r=call('GET','/auth/sessions',ama_token)
assert s==200
other_count=sum(not x['current'] for x in r['sessions'])
s,r=call('POST','/auth/sessions/revoke-others',ama_token)
check('23m BULK-REVOKE-EXACT',s==200 and r['revoked'] and r['currentPreserved'] and r['revokedCount']==other_count and other_count>=2)
for token in [fourth_token,fifth_token]:
    s,_=call('GET','/auth/me',token)
    check('23n BULK-REVOKED-TOKEN-DENIED',s==401)
s,r=call('GET','/auth/sessions',ama_token)
check('23o BULK-PRESERVES-CURRENT',s==200 and len(r['sessions'])==1 and r['sessions'][0]['current'])
s,_=call('GET','/auth/me',kt)
check('23p BULK-PRESERVES-FOREIGN',s==200)
s,r=call('POST','/auth/sessions/revoke-others',ama_token)
check('23q BULK-REVOKE-REPLAY',s==200 and r['revokedCount']==0)
s,_=call('POST','/auth/sessions/revoke-others')
check('23r BULK-ANONYMOUS-DENIED',s==401)

# Draft payroll arithmetic only: no salary payment or official return.
path='/payroll/draft-calculation?period=2026-11&basicP=450000&cashAllowancesP=120000'
s,r=call('GET',path,kwesi_token)
check('24 PAYROLL-DRAFT-EXACT',s==200 and r.get('netP')==448487 and r.get('tier1P')==60750 and r.get('tier2P')==22500 and r.get('status')=='draft_not_approved')
s,_=call('GET',path,ama_token)
check('24b PAYROLL-CUSTOMER-DENIED',s==403)
s,_=call('GET',path.replace('2026-11','2026-08'),kwesi_token)
check('24c UNSUPPORTED-POLICY-PERIOD-REJECTED',s==400)

# Tier 2 registry uses synthetic staff and schemes; no external pension submissions.
base='/payroll/tier2'
s,provider=call('POST',base+'/providers',daniel_token,{'name':'QA Trustee','schemeName':'QA Occupational Scheme','schemeReference':'QA-SCHEME-01'})
check('25 TIER2-PROVIDER-CREATED',s==201 and bool(provider.get('id')))
s,employee=call('POST',base+'/staff',daniel_token,{'staffCode':'QA-EMP-01','name':'Synthetic Payroll Employee'})
check('25b STAFF-REGISTERED',s==201 and bool(employee.get('id')))
assignment={'staffId':employee['id'],'providerId':provider['id'],'memberId':'QA-MEMBER-01','effectiveMonth':'2026-09'}
s,m=call('POST',base+'/memberships',daniel_token,assignment)
check('25c TIER2-MEMBER-ASSIGNED',s==201 and m.get('memberId')=='QA-MEMBER-01')
s,_=call('POST',base+'/memberships',daniel_token,assignment)
check('25d DUPLICATE-PERIOD-BLOCKED',s==400)
s,_=call('POST',base+'/staff',kwesi_token,{'staffCode':'QA-EMP-02','name':'Synthetic Employee'})
check('25e ACCOUNTANT-CANNOT-MUTATE',s==403)
s,rows=call('GET',base,kwesi_token)
check('25f ACCOUNTANT-READS-PERSISTED-ASSIGNMENT',s==200 and any(st['id']==employee['id'] and st['memberships'][0]['provider']['id']==provider['id'] for st in rows.get('staff',[])))
s,_=call('GET',base,ama_token)
check('25g CUSTOMER-DENIED',s==403)

# Pension reports are draft calculations for explicitly selected synthetic staff.
report_input={'period':'2026-11','earnings':[{'staffId':employee['id'],'basicP':450000,'cashAllowancesP':0}]}
s,r=call('POST',base+'/draft-report',kwesi_token,report_input)
check('26 TIER2-DRAFT-REPORT',s==200 and r.get('totalTier2P')==22500 and r.get('providers',[{}])[0].get('tier2P')==22500 and r.get('status')=='draft_not_approved')
s,_=call('POST',base+'/draft-report',ama_token,report_input)
check('26b CUSTOMER-REPORT-DENIED',s==403)

# Effective-dated regular monthly salary history and stored roster reports.
s,v=call('POST',base+'/salaries',daniel_token,{'staffId':employee['id'],'effectiveMonth':'2026-09','basicP':450000,'housingP':60000,'transportP':40000,'otherCashP':20000})
check('27 SALARY-REGISTERED',s==201 and v.get('basicP')==450000)
s,v=call('POST',base+'/salaries',daniel_token,{'staffId':employee['id'],'effectiveMonth':'2026-12','basicP':500000,'housingP':60000,'transportP':40000,'otherCashP':20000})
check('27b SALARY-HISTORY-APPENDED',s==201)
s,_=call('POST',base+'/salaries',daniel_token,{'staffId':employee['id'],'effectiveMonth':'2026-11','basicP':500000,'housingP':0,'transportP':0,'otherCashP':0})
check('27c BACKDATED-SALARY-BLOCKED',s==400)
s,r=call('GET',base+'/stored-draft-report?period=2026-11',kwesi_token)
check('27d STORED-NOVEMBER-SALARY',s==200 and r.get('totalTier2P')==22500 and r['rows'][0]['netP']==448487)
s,r=call('GET',base+'/stored-draft-report?period=2026-12',kwesi_token)
check('27e STORED-DECEMBER-SALARY',s==200 and r.get('totalTier2P')==25000)
s,_=call('GET',base+'/stored-draft-report?period=2026-11',ama_token)
check('27f CUSTOMER-DENIED',s==403)

# Immutable draft pay run and independent review, no settlement or posting.
s,_=call('POST','/payroll/runs',daniel_token,{'period':'2026-11'})
check('28a UNRESOLVED-ELIGIBILITY-BLOCKED',s==400)
s,r=call('POST',base+'/eligibility',daniel_token,{'staffId':employee['id'],'effectiveMonth':'2026-09','status':'eligible','reason':'Synthetic full-month employment fixture'})
check('28a ELIGIBILITY-RECORDED',s==201 and r.get('status')=='eligible')
s,r=call('POST',base+'/statutory-identities',daniel_token,{'staffId':employee['id'],'effectiveMonth':'2026-09','ssnitNumber':'QA-SSNIT-01','taxpayerReference':'QA-TAX-01'})
check('28a STATUTORY-IDENTITY-RECORDED',s==201 and r.get('ssnitNumber')=='QA-SSNIT-01')
s,r=call('POST',base+'/staff',daniel_token,{'staffCode':'QA-EXCLUDED','name':'Synthetic excluded staff'})
assert s==201
s,r=call('POST',base+'/eligibility',daniel_token,{'staffId':r['id'],'effectiveMonth':'2026-09','status':'excluded','reason':'Synthetic excluded employee fixture'})
check('28a EXCLUSION-RECORDED',s==201)
s,r=call('POST','/payroll/runs',daniel_token,{'period':'2026-11'})
check('28 PAYROLL-DRAFT-SAVED',s==201 and r.get('status')=='draft')
run_id=r['id']
s,detail=call('GET','/payroll/runs/'+run_id,kwesi_token)
check('28b DRAFT-TOTALS-RECONCILE',s==200 and detail['snapshot']['totals']['netP']==448487 and detail['snapshot']['totals']['employerCostP']==628500 and len(detail['snapshot']['rows'])==1 and len(detail['snapshot']['eligibilitySnapshot'])==2)
s,_=call('POST','/payroll/runs',daniel_token,{'period':'2026-11'})
check('28c DUPLICATE-RUN-DENIED',s==409)
s,_=call('POST','/payroll/runs/'+run_id+'/review',daniel_token,{'decision':'reviewed','note':'Synthetic arithmetic check'})
check('28d MAKER-CANNOT-REVIEW',s==403)
s,r=call('POST','/payroll/runs/'+run_id+'/review',kwesi_token,{'decision':'reviewed','note':'Synthetic arithmetic check'})
check('28e INDEPENDENT-REVIEW',s==200 and r.get('authorization')=='not_authorized_to_post_or_pay')
s,_=call('POST','/payroll/runs/'+run_id+'/review',kwesi_token,{'decision':'reviewed','note':'Duplicate review attempt'})
check('28f REPEAT-REVIEW-DENIED',s==409)
s,_=call('GET','/payroll/runs/'+run_id,ama_token)
check('28g CUSTOMER-DENIED',s==403)

# Draft payslip reads the immutable run, not mutable salary master data.
s,slip=call('GET','/payroll/runs/'+run_id+'/payslips/'+employee['id'],kwesi_token)
check('29 DRAFT-PAYSLIP',s==200 and slip.get('status')=='draft_not_authorized' and slip.get('netP')==448487 and slip['remittances']['tier2P']==22500 and slip['remittances']['memberId']=='QA-MEMBER-01')
s,_=call('GET','/payroll/runs/'+run_id+'/payslips/unknown',kwesi_token)
check('29b UNKNOWN-STAFF-DENIED',s==404)
s,_=call('GET','/payroll/runs/'+run_id+'/payslips/'+employee['id'],ama_token)
check('29c CUSTOMER-DENIED',s==403)

s,r=call('GET','/payroll/runs/'+run_id+'/statutory-summary',kwesi_token)
check('30 STATUTORY-SUMMARY-RECONCILES',s==200 and r.get('payeP')==96763 and r.get('tier1P')==60750 and r.get('tier2P')==22500 and r.get('netP',0)+r.get('totalStatutoryP',0)==r.get('costP') and r.get('status')=='draft_not_authorized' and r.get('missingIdentityCount')==0)
s,_=call('GET','/payroll/runs/'+run_id+'/statutory-summary',ama_token)
check('30b STATUTORY-CUSTOMER-DENIED',s==403)

# A rejected draft can be replaced, without overwriting its snapshot or review.
s,dec=call('POST','/payroll/runs',daniel_token,{'period':'2026-12'})
assert s==201
old_id=dec['id']
s,r=call('POST','/payroll/runs/'+old_id+'/review',kwesi_token,{'decision':'rejected','note':'Synthetic correction required'})
check('31 ORIGINAL-REJECTED',s==200 and r.get('status')=='rejected')
s,registry=call('GET',base,daniel_token)
assert s==200
salary_version=next(v for st in registry['staff'] if st['id']==employee['id'] for v in st['salaries'] if v['effectiveMonth']=='2026-12')
s,amend=call('POST',base+'/salary-amendments',daniel_token,{'salaryVersionId':salary_version['id'],'basicP':520000,'housingP':60000,'transportP':40000,'otherCashP':20000,'reason':'Synthetic salary correction'})
check('31a SALARY-AMENDMENT-APPENDED',s==201 and amend.get('revision')==1)
def simultaneous_posts(path,token,body):
    barrier=Barrier(2)
    def submit(_):
        barrier.wait(timeout=5)
        return call('POST',path,token,body)
    with ThreadPoolExecutor(max_workers=2) as pool:
        return list(pool.map(submit,range(2)))

# Concurrency tests execute only in the disposable PostgreSQL CI job.
if os.getenv('ISUSU_CI_POSTGRES_RACES')=='1':
    results=simultaneous_posts('/payroll/runs/'+old_id+'/correct',daniel_token,{'reason':'Synthetic replacement after review'})
    check('31a CONCURRENT-CORRECTION-SINGLE-WINNER',sorted(status for status,_ in results)==[201,409])
    s,r=next(((status,body) for status,body in results if status==201),(0,{}))
else:
    s,r=call('POST','/payroll/runs/'+old_id+'/correct',daniel_token,{'reason':'Synthetic replacement after review'})
check('31b CORRECTION-CREATED',s==201 and r.get('revision')==2 and r.get('id')!=old_id)
new_id=r['id']
s,updated=call('GET','/payroll/runs/'+new_id,kwesi_token)
check('31b CORRECTED-SALARY-USED',s==200 and updated['snapshot']['rows'][0]['basicP']==520000 and updated['snapshot']['sourceSalaryVersions'][0]['salaryAmendmentId']==amend['id'])
s,r=call('GET','/payroll/runs/'+old_id,kwesi_token)
check('31c ORIGINAL-RETAINED',s==200 and r.get('status')=='rejected' and r.get('reviewNote')=='Synthetic correction required' and r['snapshot']['rows'][0]['basicP']==500000)
s,_=call('POST','/payroll/runs/'+old_id+'/correct',daniel_token,{'reason':'Duplicate synthetic replacement'})
check('31d DUPLICATE-SUCCESSOR-DENIED',s==409)
if os.getenv('ISUSU_CI_POSTGRES_RACES')=='1':
    results=simultaneous_posts('/payroll/runs/'+new_id+'/review',kwesi_token,{'decision':'reviewed','note':'Synthetic replacement reviewed'})
    check('31d CONCURRENT-REVIEW-SINGLE-WINNER',sorted(status for status,_ in results)==[200,409])
    s,r=next(((status,body) for status,body in results if status==200),(0,{}))
else:
    s,r=call('POST','/payroll/runs/'+new_id+'/review',kwesi_token,{'decision':'reviewed','note':'Synthetic replacement reviewed'})
check('31e CORRECTION-INDEPENDENTLY-REVIEWED',s==200 and r.get('status')=='reviewed')
s,_=call('POST','/payroll/runs/'+new_id+'/correct',daniel_token,{'reason':'Not a rejected draft'})
check('31f REVIEWED-RUN-REPLACEMENT-DENIED',s==409)

if os.getenv('ISUSU_CI_POSTGRES_RACES')=='1':
    s,r=call('GET','/payroll/runs',kwesi_token)
    successors=[v for v in r if v.get('supersedesId')==old_id] if s==200 and isinstance(r,list) else []
    check('31g CONCURRENT-ONE-PERSISTED-SUCCESSOR',len(successors)==1 and successors[0]['id']==new_id and successors[0]['status']=='reviewed')

# Read-only payroll accrual classifications reconcile with the saved payroll.
s,r=call('GET','/payroll/runs/'+run_id+'/accrual-preview',kwesi_token)
check('33 PAYROLL-ACCRUAL-PROPOSAL',s==200 and r.get('status')=='proposal_not_posted' and r.get('debitP')==628500 and r.get('creditP')==628500 and len(r.get('lines',[]))==6)
s,_=call('GET','/payroll/runs/'+run_id+'/accrual-preview',ama_token)
check('33b ACCRUAL-CUSTOMER-DENIED',s==403)

# Illustrative Tier 3 calculation never changes saved payroll.
tier3_path='/payroll/tier3-estimate?period=2026-11&basicP=450000&cashAllowancesP=120000&employeeTier3P=45000'
s,r=call('GET',tier3_path,kwesi_token)
check('34 TIER3-EMPLOYEE-SCENARIO',s==200 and r.get('status')=='scenario_not_approved' and r.get('capP')==74250 and r.get('taxSavingP')==11250 and r.get('netP')==414737)
s,_=call('GET',tier3_path.replace('employeeTier3P=45000','employeeTier3P=74251'),kwesi_token)
check('34b TIER3-EXCESS-REVIEW-REQUIRED',s==400)
s,_=call('GET',tier3_path,ama_token)
check('34c TIER3-CUSTOMER-DENIED',s==403)

# Voluntary election registry is administrative evidence only.
t3='/payroll/tier3'
s,r=call('POST',t3+'/schemes',daniel_token,{'trusteeName':'Synthetic Trustee','schemeName':'Synthetic Provident Fund','schemeReference':'QA-PF-001'})
check('35 TIER3-SCHEME-RECORDED',s==201)
scheme_id=r['id']
election={'staffId':employee['id'],'schemeId':scheme_id,'memberReference':'QA-VOL-001','effectiveMonth':'2026-10','employeeP':45000,'employerP':10000,'reason':'Synthetic employee election'}
s,_=call('POST',t3+'/elections',kwesi_token,election)
check('35b TIER3-ACCOUNTANT-WRITE-DENIED',s==403)
s,r=call('POST',t3+'/elections',daniel_token,election)
check('35c TIER3-ELECTION-RECORDED',s==201 and r.get('authorization')=='not_authorized')
election_id=r['id']
s,_=call('POST',t3+'/elections',daniel_token,election)
check('35d DUPLICATE-ELECTION-DENIED',s==400)
s,r=call('POST',t3+'/elections',daniel_token,{'staffId':employee['id'],'effectiveMonth':'2026-12','employeeP':0,'employerP':0,'reason':'Synthetic election ended'})
check('35e TIER3-ZERO-STOP-RECORDED',s==201 and r.get('schemeId') is None)
s,r=call('GET',t3,kwesi_token)
check('35f TIER3-HISTORY-PRESERVED',s==200 and r.get('status')=='recorded_unverified' and len(next(st for st in r['staff'] if st['id']==employee['id'])['tier3Elections'])==2)
s,_=call('GET',t3,ama_token)
check('35g TIER3-REGISTRY-CUSTOMER-DENIED',s==403)
s,r=call('GET','/payroll/runs/'+run_id+'/accrual-preview',kwesi_token)
check('35h SAVED-PAYROLL-UNCHANGED',s==200 and r.get('creditP')==628500)

# Manual independent review is not authority to deduct or pay.
review={'decision':'reviewed','evidenceReference':'QA-EVIDENCE-001','note':'Synthetic document review'}
s,_=call('POST',t3+'/elections/'+election_id+'/review',kwesi_token,review)
check('36 ELECTION-REQUIRES-SCHEME-REVIEW',s==400)
s,_=call('POST',t3+'/schemes/'+scheme_id+'/review',daniel_token,review)
check('36b MAKER-REVIEW-DENIED',s==403)
s,r=call('POST',t3+'/schemes/'+scheme_id+'/review',kwesi_token,review)
check('36c SCHEME-MANUAL-REVIEW',s==200 and r.get('decision')=='reviewed' and r.get('authorization')=='not_authorized')
s,_=call('POST',t3+'/schemes/'+scheme_id+'/review',kwesi_token,review)
check('36d DUPLICATE-REVIEW-DENIED',s==409)
s,r=call('POST',t3+'/elections/'+election_id+'/review',kwesi_token,review)
check('36e ELECTION-MANUAL-REVIEW',s==200 and r.get('decision')=='reviewed' and r.get('capP')==74250 and r.get('authorization')=='not_authorized')
s,_=call('POST',t3+'/elections/'+election_id+'/review',kwesi_token,review)
check('36f ELECTION-REVIEW-IMMUTABLE',s==409)

# Effective-period candidate checks do not mutate payroll.
s,r=call('GET',t3+'/period-readiness?period=2026-11',kwesi_token)
check('37 REVIEWED-ELECTION-CANDIDATE',s==200 and r.get('status')=='readiness_only' and r.get('candidateEmployeeP')==45000 and r.get('candidateEmployerP')==10000 and r.get('blockedCount')==0)
s,r=call('GET',t3+'/period-readiness?period=2026-12',kwesi_token)
check('37b UNREVIEWED-STOP-BLOCKS-CANDIDATE',s==200 and r.get('blockedCount')==1 and r.get('candidateCount')==0)
s,_=call('GET',t3+'/period-readiness?period=2026-11',ama_token)
check('37c READINESS-CUSTOMER-DENIED',s==403)

# Reviewed Tier 3 election is included in a new draft only; historical runs retain original totals.
s,r=call('POST','/payroll/runs',daniel_token,{'period':'2026-10'})
check('38 VOLUNTARY-PAYROLL-SAVED',s==201)
vol_id=r['id']
s,r=call('GET','/payroll/runs/'+vol_id+'/payslips/'+employee['id'],kwesi_token)
check('38b VOLUNTARY-PAYSLIP',s==200 and r.get('netP')==414737 and r['employer']['costP']==638500 and r['remittances']['tier3P']==55000)
s,r=call('GET','/payroll/runs/'+vol_id+'/statutory-summary',kwesi_token)
check('38c VOLUNTARY-STATUTORY-RECONCILIATION',s==200 and r.get('tier3P')==55000 and r.get('netP',0)+r.get('totalStatutoryP',0)==638500)
s,r=call('GET','/payroll/runs/'+vol_id+'/accrual-preview',kwesi_token)
check('38d VOLUNTARY-ACCRUAL-RECONCILIATION',s==200 and r.get('debitP')==638500 and r.get('creditP')==638500 and len(r.get('lines',[]))==8)
s,r=call('GET','/payroll/runs/'+run_id+'/payslips/'+employee['id'],kwesi_token)
check('38e HISTORICAL-PAYSLIP-UNCHANGED',s==200 and r.get('netP')==448487 and r['remittances']['tier3P']==0)

# Internal remittance detail excludes member references and reconciles to the snapshot.
s,r=call('GET','/payroll/runs/'+vol_id+'/remittance-detail',kwesi_token)
check('39 REMITTANCE-DETAIL-RECONCILES',s==200 and r.get('authorization')=='not_authorized' and r['totals']['totalP']==223763 and r['tier3Groups'][0]['amountP']==55000 and 'QA-VOL-001' not in json.dumps(r))
s,_=call('GET','/payroll/runs/'+vol_id+'/remittance-detail',ama_token)
check('39b REMITTANCE-CUSTOMER-DENIED',s==403)

# Reaffirmation is month-specific, preserves historical payroll and cannot override a later stop.
s,registry=call('GET',base,daniel_token)
sep=next(v for st in registry['staff'] if st['id']==employee['id'] for v in st['salaries'] if v['effectiveMonth']=='2026-09')
s,_=call('POST',base+'/salary-amendments',daniel_token,{'salaryVersionId':sep['id'],'basicP':460000,'housingP':60000,'transportP':40000,'otherCashP':20000,'reason':'Synthetic salary correction for review'})
check('40 VOLUNTARY-SALARY-CORRECTED',s==201)
s,r=call('GET',t3+'/period-readiness?period=2026-11',kwesi_token)
check('40b STALE-VOLUNTARY-REVIEW',s==200 and r.get('blockedCount')==1 and r.get('candidateCount')==0)
period_review={**review,'period':'2026-11'}
s,r=call('POST',t3+'/elections/'+election_id+'/period-review',kwesi_token,period_review)
check('40c MONTH-REVIEW-RECORDED',s==200 and r.get('basicP')==460000 and r.get('authorization')=='not_authorized')
s,_=call('POST',t3+'/elections/'+election_id+'/period-review',kwesi_token,period_review)
check('40d DUPLICATE-MONTH-REVIEW-DENIED',s==409)
s,_=call('POST',t3+'/elections/'+election_id+'/period-review',kwesi_token,{**period_review,'period':'2026-12'})
check('40e SUPERSEDED-ELECTION-DENIED',s==409)
s,r=call('GET',t3+'/period-readiness?period=2026-11',kwesi_token)
check('40f MONTH-REVIEW-RESOLVES-SALARY-CHANGE',s==200 and r.get('blockedCount')==0 and r.get('candidateCount')==1)
s,r=call('GET','/payroll/runs/'+vol_id+'/payslips/'+employee['id'],kwesi_token)
check('40g HISTORICAL-VOLUNTARY-PAYROLL-PRESERVED',s==200 and r.get('netP')==414737)

# Read-only chart candidates, not posted balances.
s,r=call('GET','/accounting/catalog',kwesi_token)
check('41 ACCOUNT-CATALOG-PROPOSED',s==200 and r.get('authorization')=='not_authorized' and any(a['code']=='2010' and a['type']=='liability' and a['normalSide']=='credit' for a in r.get('accounts',[])))
s,_=call('GET','/accounting/catalog',ama_token)
check('41b ACCOUNT-CATALOG-CUSTOMER-DENIED',s==403)
s,r=call('GET','/payroll/runs/'+vol_id+'/accrual-preview',kwesi_token)
check('41c VOLUNTARY-CANDIDATE-MAPPING',s==200 and any(l.get('candidateAccount',{}).get('code')=='2080' and l['amountP']==55000 for l in r.get('lines',[])))

# Chart review does not grant posting permission.
ac='/accounting/catalog/reviews'
s,r=call('POST',ac,daniel_token,{'note':'Synthetic chart review request'})
check('42 CHART-PROPOSAL-SAVED',s==201 and r.get('authorization')=='not_authorized')
chart_id=r['id']
s,_=call('POST',ac+'/'+chart_id+'/decision',daniel_token,{'decision':'reviewed','note':'Synthetic self review'})
check('42b CHART-MAKER-REVIEW-DENIED',s==403)
s,r=call('POST',ac+'/'+chart_id+'/decision',kwesi_token,{'decision':'rejected','note':'Synthetic classification needs review'})
check('42c CHART-REJECTION-RECORDED',s==200 and r.get('status')=='rejected')
s,r=call('POST',ac,daniel_token,{'supersedesId':chart_id,'note':'Synthetic revised review request'})
check('42d CHART-REVISION-SAVED',s==201 and r.get('revision')==2)
chart_new=r['id']
s,r=call('POST',ac+'/'+chart_new+'/decision',kwesi_token,{'decision':'reviewed','note':'Synthetic chart reviewed for classification only'})
check('42e CHART-REVIEW-NO-POSTING-AUTHORITY',s==200 and r.get('authorization')=='not_authorized')
s,r=call('GET',ac,kwesi_token)
check('42f CHART-HISTORY-PRESERVED',s==200 and len(r)==2 and any(v['status']=='rejected' for v in r) and all(v['matchesCurrentCatalog'] for v in r))
s,_=call('POST',ac,daniel_token,{'note':'Synthetic duplicate'})
check('42g REVIEWED-CHART-CANNOT-BE-REPLACED',s==409)

# Funded synthetic round uses real isolated API contributions; review never moves funds.
pp='/susu/payout-drafts'
qa={'groupId':'grp-payout-qa','note':'Synthetic payout evidence'}
s,_=call('POST',pp,pt,qa)
check('43 UNFUNDED-PAYOUT-DRAFT-DENIED',s==400)
s,_=call('GET','/susu/groups/grp-payout-qa/current-payout',ama_token)
check('43b CUSTOMER-CANNOT-INSPECT-POOL',s==403)
a_start,k_start=main_balance_for(ama_token),main_balance_for(kt)
for token in (ama_token,kt):
    s,r=call('POST','/susu/contribute',token,{'groupId':'grp-payout-qa','amount':1,'requestId':str(uuid4())})
    check('43c SYNTHETIC-ROUND-CONTRIBUTION',s==201 and r.get('contribution',{}).get('amountP')==100, f'HTTP {s}')
    if s!=201: raise SystemExit('Synthetic scheduled collection failed; do not continue payout assertions on unfunded round')
s,r=call('GET','/susu/groups/grp-payout-qa/current-payout',pt)
check('43d FUNDED-ROUND-RECONCILES',s==200 and r.get('eligible') is True and r.get('amountP')==200 and r.get('verifiedP')==200 and r.get('receiptCount')==2)
s,r=call('POST',pp,pt,qa)
check('43e FUNDED-PAYOUT-PROPOSAL',s==201 and r.get('authorization')=='not_authorized')
payout_id=r['id']
s,_=call('POST',pp,pt,qa)
check('43f DUPLICATE-PAYOUT-PROPOSAL-DENIED',s==409)
s,_=call('POST',pp+'/'+payout_id+'/review',pt,{'decision':'reviewed','note':'Synthetic maker review'})
check('43g MAKER-PAYOUT-REVIEW-DENIED',s==403)
s,r=call('POST',pp+'/'+payout_id+'/review',kwesi_token,{'decision':'reviewed','note':'Synthetic pool reconciled'})
check('43h PAYOUT-REVIEW-NO-SETTLEMENT',s==200 and r.get('authorization')=='not_authorized' and main_balance_for(ama_token)==a_start-100 and main_balance_for(kt)==k_start-100)
s,r=call('GET',pp,pt)
check('43i PAYOUT-EVIDENCE-PRESERVED',s==200 and any(v['id']==payout_id and v['status']=='reviewed' and len(v['evidence']['receipts'])==2 for v in r))

# Synthetic internal wallet settlement: exact amount, independent administrator, once-only receipt and round rotation.
settle_path=pp+'/'+payout_id+'/settle-wallet'
s,_=call('POST',settle_path,kwesi_token,{'note':'Synthetic reviewer cannot settle'})
check('44 PAYOUT-REVIEWER-SETTLEMENT-DENIED',s==403)
if os.getenv('ISUSU_CI_POSTGRES_RACES')=='1':
    results=simultaneous_posts(settle_path,daniel_token,{'note':'Synthetic wallet settlement'})
    check('44b CONCURRENT-PAYOUT-ONE-SETTLEMENT',all(s in (200,409) for s,_ in results) and sum(s==200 and not r.get('replayed') for s,r in results)==1)
    s,r=next(((s,r) for s,r in results if s==200 and not r.get('replayed')),(0,{}))
else:
    s,r=call('POST',settle_path,daniel_token,{'note':'Synthetic wallet settlement'})
check('44c PAYOUT-SETTLED-EXACTLY',s==200 and r.get('amountP')==200 and r.get('channel')=='synthetic_internal_wallet' and main_balance_for(ama_token)==a_start+100 and main_balance_for(kt)==k_start-100)
receipt=r
s,r=call('POST',settle_path,daniel_token,{'note':'Synthetic idempotent retry'})
check('44d PAYOUT-REPLAY-SAME-RECEIPT',s==200 and r.get('replayed') is True and r.get('id')==receipt.get('id') and main_balance_for(ama_token)==a_start+100)
s,groups=call('GET','/susu/groups',ama_token)
check('44e ROUND-ADVANCED-ONCE',s==200 and next(g for g in groups if g['id']=='grp-payout-qa')['currentRound']==2)
s,j=call('GET','/journal?limit=200',kwesi_token)
payout_entries=[v for v in j if v.get('source')=='susu_payout']
check('44f PAYOUT-JOURNAL-RECONCILES',s==200 and len(payout_entries)==1 and payout_entries[0]['entryNo']==receipt.get('journalEntryNo') and sum(l['debit'] for l in payout_entries[0]['lines'] if l['account'].startswith('2010'))==2 and sum(l['credit'] for l in payout_entries[0]['lines'] if l['account'].startswith('2030'))==2)

# Comparison returns candidates only; never mutates books or wallet.
row={'id':'book1','reference':'QA-REF','date':'2026-11-01','direction':'in','amountP':100}
comparison={'book':[row],'statement':[{**row,'id':'statement1'}]}
s,r=call('POST','/reconciliation/compare',kwesi_token,comparison)
check('46 EXACT-STATEMENT-CANDIDATE',s==200 and len(r.get('candidates',[]))==1 and r.get('authorization')=='not_authorized' and r.get('differenceP')==0)
s,r=call('POST','/reconciliation/compare',kwesi_token,{'book':[row,{**row,'id':'book2'}],'statement':comparison['statement']})
check('46b AMBIGUOUS-STATEMENT-REFERENCE',s==200 and not r.get('candidates') and r.get('unresolved',[{}])[0].get('reason')=='AMBIGUOUS_REFERENCE')
s,_=call('POST','/reconciliation/compare',ama_token,comparison)
check('46c STATEMENT-CUSTOMER-DENIED',s==403)
s,_=call('POST','/reconciliation/compare',kwesi_token,{'book':[{**row,'amountP':1.5}],'statement':[]})
check('46d STATEMENT-INVALID-PRECISION',s==400)

# Supplied balance roll-forward remains distinct from verified reconciliation.
balance={'openingP':1000,'closingP':1100}
s,r=call('POST','/reconciliation/compare',kwesi_token,{**comparison,'bookBalance':balance,'statementBalance':balance})
check('47 BALANCE-ARITHMETIC-MATCHES-NOT-AUTHORIZED',s==200 and r.get('arithmeticStatus')=='all_supplied_arithmetic_matches' and r.get('authorization')=='not_authorized')
s,r=call('POST','/reconciliation/compare',kwesi_token,{**comparison,'bookBalance':balance,'statementBalance':{'openingP':1000,'closingP':1101}})
check('47b CLOSING-BALANCE-DIFFERENCE',s==200 and r.get('arithmeticStatus')=='requires_resolution' and r['statementBalance']['varianceP']==1)
s,_=call('POST','/reconciliation/compare',kwesi_token,{**comparison,'bookBalance':balance})
check('47c BOTH-BALANCE-SOURCES-REQUIRED',s==400)

# Saved supplied evidence and independent review do not authorize reconciliation adjustments.
rc='/reconciliation/reviews'
request={'requestId':str(uuid4()),'sourceLabel':'Synthetic statement QA','period':'2026-11','note':'Synthetic source comparison',**comparison,'bookBalance':balance,'statementBalance':{'openingP':1000,'closingP':1101}}
s,_=call('POST',rc,kwesi_token,request)
check('48 STATEMENT-MAKER-ROLE-REQUIRED',s==403)
s,r=call('POST',rc,daniel_token,request)
check('48b STATEMENT-EVIDENCE-SAVED',s==201 and r.get('status')=='draft' and r.get('authorization')=='not_authorized')
comparison_id=r['id']
s,r=call('POST',rc,daniel_token,request)
check('48c STATEMENT-EVIDENCE-REPLAY',s==201 and r.get('replayed') is True and r.get('id')==comparison_id)
s,_=call('POST',rc,daniel_token,{**request,'note':'Different evidence note'})
check('48d STATEMENT-REQUEST-CONFLICT',s==409)
s,_=call('POST',rc,daniel_token,{**request,'requestId':str(uuid4()),'period':'2026-12'})
check('48e STATEMENT-PERIOD-MISMATCH',s==400)
s,_=call('POST',rc+'/'+comparison_id+'/decision',daniel_token,{'decision':'reviewed','note':'Synthetic self review'})
check('48f STATEMENT-MAKER-REVIEW-DENIED',s==403)
s,r=call('POST',rc+'/'+comparison_id+'/decision',kwesi_token,{'decision':'reviewed','note':'Synthetic unresolved variance reviewed'})
check('48g REVIEW-DOES-NOT-RESOLVE-VARIANCE',s==200 and r.get('authorization')=='not_authorized')
s,r=call('GET',rc+'/'+comparison_id,kwesi_token)
check('48h STATEMENT-EVIDENCE-PRESERVED',s==200 and r.get('status')=='reviewed' and r['evidence']['report']['arithmeticStatus']=='requires_resolution')
s,_=call('POST',rc+'/'+comparison_id+'/decision',kwesi_token,{'decision':'reviewed','note':'Synthetic repeat review'})
check('48i STATEMENT-REVIEW-IMMUTABLE',s==409)
s,_=call('GET',rc+'/'+comparison_id,ama_token)
check('48j STATEMENT-CUSTOMER-DENIED',s==403)

# Public readiness checks database reachability but does not disclose business counts.
s,r=call('GET','/health',None)
check('49 DATABASE-READINESS-NO-BUSINESS-DATA',s==200 and r.get('database')=='reachable' and 'stats' not in r and r.get('status')=='ok')

# Provider credential inventory reports slot presence only, never credentials or live authority.
s,r=call('GET','/integrations/hubtel/readiness',daniel_token)
check('50 HUBTEL-ADMIN-READINESS-LOCKED',s==200 and r.get('authorization')=='not_authorized' and r.get('credentialEntry')=='locked' and all(r[k]['activation']=='disabled' and r[k]['verification']=='not_verified' and len(r[k]['fields'])==3 for k in ('collection','disbursement','sms')))
s,_=call('GET','/integrations/hubtel/readiness',ama_token)
check('50b HUBTEL-CUSTOMER-READINESS-DENIED',s==403)

# Contractual portfolio monitoring does not invent balances for legacy loans.
s,r=call('GET','/loans/portfolio-monitoring',kwesi_token)
check('51 PORTFOLIO-MONITORING-EXCLUSIONS',s==200 and r.get('status')=='contractual_monitoring_only' and r.get('excludedCount',0)>0 and r['recordCount']==r['eligibleCount']+r['excludedCount'] and sum(b['count'] for b in r['buckets'])==r['eligibleCount'])
s,_=call('GET','/loans/portfolio-monitoring',ama_token)
check('51b PORTFOLIO-CUSTOMER-DENIED',s==403)

# Source-bound synthetic payroll accrual: independent approval, exact journal,
# no salary settlement or customer wallet mutation. Must precede period closure.
ap='/payroll/runs/'+run_id+'/accrual-postings'
s,r=call('GET',ap,kwesi_token)
check('51c ACCRUAL-EMPTY-HISTORY',s==200 and r['enabled'] is True and r['records']==[])
s,_=call('GET',ap,ama_token)
check('51d ACCRUAL-CUSTOMER-DENIED',s==403)
before_payroll=main_balance_for(ama_token)
note={'note':'Synthetic payroll posting proposal'}
s,_=call('POST',ap,kwesi_token,note)
check('51e ACCRUAL-MAKER-ROLE',s==403)
s,r=call('POST',ap,daniel_token,note)
check('51f ACCRUAL-PREPARED',s==201 and r['record']['status']=='pending' and r['record']['totalP']==628500 and r['record']['journalEntryNo'] is None)
posting_id=r['record']['id']
s,r=call('POST',ap,daniel_token,note)
check('51g ACCRUAL-PREPARE-REPLAY',s==201 and r['replayed'] and r['record']['id']==posting_id)
decision={'decision':'post','note':'Synthetic independent accrual approval'}
s,_=call('POST',ap+'/'+posting_id+'/decision',daniel_token,decision)
check('51h ACCRUAL-SELF-APPROVAL-DENIED',s==403)
s,r=call('POST',ap+'/'+posting_id+'/decision',kwesi_token,decision)
check('51i ACCRUAL-POSTED',s==200 and r['record']['status']=='posted' and r['settlement']=='not_authorized' and main_balance_for(ama_token)==before_payroll)
entry_no=r['record']['journalEntryNo']
s,r=call('POST',ap+'/'+posting_id+'/decision',kwesi_token,decision)
check('51j ACCRUAL-POST-REPLAY',s==200 and r['replayed'] and r['record']['journalEntryNo']==entry_no)
s,_=call('POST',ap+'/'+posting_id+'/decision',kwesi_token,{'decision':'reject','note':'Synthetic invalid change'})
check('51k ACCRUAL-FINAL-IMMUTABLE',s==409)
s,r=call('GET','/journal?limit=200',kwesi_token)
entries=[j for j in r if j.get('source')=='payroll_accrual:'+run_id]
check('51l ACCRUAL-EXACT-JOURNAL',s==200 and len(entries)==1 and entries[0]['entryNo']==entry_no and entries[0]['date'].startswith('2026-11-30') and round(sum(l['debit'] for l in entries[0]['lines'])*100)==628500 and round(sum(l['credit'] for l in entries[0]['lines'])*100)==628500)
# Completed-month journal cutoff: independent review, no reopening or official certification.
from datetime import timedelta
closed_month=(datetime.now(timezone.utc).date().replace(day=1)-timedelta(days=1)).strftime('%Y-%m')
period_api='/accounting/periods'
s,_=call('GET',period_api,ama_token)
check('52 PERIOD-CUSTOMER-DENIED',s==403)
s,_=call('POST',period_api,daniel_token,{'period':datetime.now(timezone.utc).strftime('%Y-%m'),'note':'Synthetic current month'})
check('52b INCOMPLETE-MONTH-DENIED',s==400)
s,r=call('POST',period_api,daniel_token,{'period':closed_month,'note':'Synthetic completed-month cutoff'})
check('52c CUTOFF-PROPOSED',s==201 and r.get('status')=='draft' and len(r.get('snapshotHash',''))==64 and r.get('authorization')=='not_authorized')
cutoff_id=r['id']
s,_=call('POST',period_api,daniel_token,{'period':closed_month,'note':'Synthetic duplicate cutoff'})
check('52d DUPLICATE-DRAFT-DENIED',s==409)
s,_=call('POST',period_api+'/'+cutoff_id+'/decision',daniel_token,{'decision':'closed','note':'Synthetic self approval'})
check('52e MAKER-APPROVAL-DENIED',s==403)
s,r=call('POST',period_api+'/'+cutoff_id+'/decision',kwesi_token,{'decision':'closed','note':'Synthetic independently reviewed cutoff'})
check('52f CUTOFF-CLOSED',s==200 and r.get('status')=='closed' and r.get('authorization')=='not_authorized')
s,_=call('POST',period_api+'/'+cutoff_id+'/decision',kwesi_token,{'decision':'rejected','note':'Synthetic invalid reopening'})
check('52g CLOSURE-IMMUTABLE',s==409)
s,r=call('GET',period_api,kwesi_token)
check('52h CLOSURE-EVIDENCE',s==200 and any(x['id']==cutoff_id and x['status']=='closed' and x['preparedBy']!=x['reviewedBy'] for x in r['records']))
s,r=call('POST','/journal',kwesi_token,{'memo':'Synthetic open-period correction','lines':[{'account':'1010 Cash on Hand — Teller Chest','debit':1,'credit':0},{'account':'2010 Member Savings Deposits (Susu)','debit':0,'credit':1}]})
check('52i CURRENT-PERIOD-POSTING-ALLOWED',s==201)
# Independently approved source-linked manual correction: eligible non-control accounts only.
from uuid import uuid4
mc='/accounting/manual-corrections'
s,original=call('POST','/journal',kwesi_token,{'memo':'Synthetic equipment correction source','lines':[{'account':'1050 Fixed Assets — Equipment','debit':12.34,'credit':0},{'account':'3010 Retained Earnings','debit':0,'credit':12.34}]})
check('52j CORRECTION-SOURCE',s==201)
terms={'entryNo':original['entryNo'],'requestId':str(uuid4()),'note':'Synthetic equipment reversal proposal'}
s,_=call('POST',mc,ama_token,terms)
check('52k CORRECTION-CUSTOMER-DENIED',s==403)
s,p=call('POST',mc,daniel_token,terms)
check('52l CORRECTION-PREPARED',s==201 and p['record']['status']=='draft' and p['record']['postedEntryNo'] is None)
correction_id=p['record']['id']
s,p=call('POST',mc,daniel_token,terms)
check('52m CORRECTION-PREPARE-REPLAY',s==201 and p['replayed'] and p['record']['id']==correction_id)
s,_=call('POST',mc+'/'+correction_id+'/decision',daniel_token,{'decision':'post','note':'Synthetic self approval'})
check('52n CORRECTION-MAKER-DENIED',s==403)
decision={'decision':'post','note':'Synthetic independent equipment correction'}
s,p=call('POST',mc+'/'+correction_id+'/decision',kwesi_token,decision)
check('52o CORRECTION-POSTED',s==200 and p['record']['status']=='posted' and p['record']['postedEntryNo']=='JV-R-'+original['entryNo'])
s,p=call('POST',mc+'/'+correction_id+'/decision',kwesi_token,decision)
check('52p CORRECTION-POST-REPLAY',s==200 and p['replayed'])
s,j=call('GET','/journal?limit=200',kwesi_token)
mirrors=[e for e in j if e['source']=='reversal:'+original['entryNo']]
check('52q CORRECTION-MIRROR-ONCE',s==200 and len(mirrors)==1 and sorted((l['account'],l['credit'],l['debit']) for l in mirrors[0]['lines'])==sorted((l['account'],l['debit'],l['credit']) for l in original['lines']))
s,_=call('POST',mc,daniel_token,{**terms,'requestId':str(uuid4())})
check('52r CORRECTION-DUPLICATE-DENIED',s==409)
s,_=call('POST',mc,daniel_token,{**terms,'entryNo':r['entryNo'],'requestId':str(uuid4())})
check('52s CORRECTION-CONTROL-ACCOUNT-DENIED',s==400)


# Individual savings: own wallet, exact conservation, same-request idempotency and journal proof.
from uuid import uuid4
sp='/wallets/individual-savings'
s, before=call('GET',sp,ama_token)
check('53 SAVINGS-OWNED-PAIR',s==200 and before['status']=='available' and before['openingBalance']=='not_certified')
move={'direction':'save','amountP':125,'requestId':str(uuid4())}
s,r=call('POST',sp,ama_token,move)
check('53b SAVINGS-ATOMIC-MOVEMENT',s==201 and r['receipt']['mainAfterP']==before['mainP']-125 and r['receipt']['savingsAfterP']==before['savingsP']+125 and r['replayed']==False)
saved=r['receipt']
s,r=call('POST',sp,ama_token,move)
check('53c SAVINGS-IDEMPOTENT',s==201 and r['replayed'] and r['receipt']['id']==saved['id'])
s,_=call('POST',sp,ama_token,{**move,'amountP':126})
check('53d SAVINGS-CHANGED-REQUEST-DENIED',s==409)
s,_=call('POST',sp,ama_token,{'direction':'save','amountP':2147483647,'requestId':str(uuid4())})
check('53e SAVINGS-INSUFFICIENT-DENIED',s==400)
s,r=call('GET',sp,ama_token)
check('53f SAVINGS-NO-DUPLICATE-DEBIT',s==200 and r['mainP']==saved['mainAfterP'] and r['savingsP']==saved['savingsAfterP'] and len([x for x in r['receipts'] if x['id']==saved['id']])==1)
s,r=call('GET',sp,kt)
check('53g SAVINGS-OTHER-CUSTOMER-ISOLATED',s==200 and r['status']=='unavailable' and not r['receipts'] and r['mainP'] is None)
s,_=call('POST',sp,kt,move)
check('53h SAVINGS-NO-PAIR-DENIED',s==400)
s,_=call('GET',sp,kwesi_token)
check('53i SAVINGS-STAFF-DENIED',s==403)
s,r=call('POST',sp,ama_token,{'direction':'release','amountP':125,'requestId':str(uuid4())})
check('53j SAVINGS-RETURN-CONSERVES',s==201 and r['receipt']['mainAfterP']==before['mainP'] and r['receipt']['savingsAfterP']==before['savingsP'])
released=r['receipt']
# Customer withdrawal review is not a reservation or payout.
wr='/wallets/withdrawal-reviews'
wb=main_balance_for(ama_token)
terms={'amountP':125,'channel':'momo','requestId':str(uuid4())}
s,_=call('POST',wr,kwesi_token,terms)
check('53w STAFF-CANNOT-REQUEST',s==403)
s,r=call('POST',wr,ama_token,terms)
check('53w2 WITHDRAWAL-REQUEST',s==201 and r['authorization']=='not_authorized' and r['record']['status']=='pending' and main_balance_for(ama_token)==wb)
wid=r['record']['id']
s,r=call('POST',wr,ama_token,terms)
check('53w3 WITHDRAWAL-REPLAY',s==201 and r['replayed'] and r['record']['id']==wid)
s,_=call('POST',wr,ama_token,{**terms,'requestId':str(uuid4())})
check('53w4 SECOND-PENDING-DENIED',s==409)
s,r=call('GET',wr,kt)
check('53w5 OTHER-CUSTOMER-ISOLATION',s==200 and not r['rows'])
s,_=call('POST',wr+'/'+wid+'/decision',ama_token,{'decision':'reviewed','note':'Synthetic customer self review'})
check('53w6 SELF-REVIEW-DENIED',s==403)
s,r=call('POST',wr+'/'+wid+'/decision',kwesi_token,{'decision':'reviewed','note':'Synthetic independent balance comparison'})
check('53w7 REVIEW-NO-DEBIT',s==200 and r['record']['status']=='reviewed' and r['authorization']=='not_authorized' and main_balance_for(ama_token)==wb)
s,_=call('POST',wr,ama_token,{'amountP':2147483647,'channel':'bank','requestId':str(uuid4())})
check('53w8 INSUFFICIENT-REQUEST-DENIED',s==400)

s,j=call('GET','/journal?limit=200',kwesi_token)
for receipt,dr,cr in [(saved,'2030','2010'),(released,'2010','2030')]:
    lines=[x['lines'] for x in j if x['entryNo']==receipt['journalEntryNo']]
    check('53k SAVINGS-JOURNAL-'+receipt['direction'],s==200 and len(lines)==1 and sum(x['debit'] for x in lines[0] if x['account'].startswith(dr))==1.25 and sum(x['credit'] for x in lines[0] if x['account'].startswith(cr))==1.25)
if os.environ.get('ISUSU_CI_POSTGRES_RACES')=='1':
    race={'direction':'save','amountP':1,'requestId':str(uuid4())}
    gate=Barrier(2)
    def savings_race():
        gate.wait();return call('POST',sp,ama_token,race)
    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes=[f.result() for f in [pool.submit(savings_race),pool.submit(savings_race)]]
    s,r=call('POST',sp,ama_token,race)
    s2,after=call('GET',sp,ama_token)
    check('53l SAVINGS-RACE-ONCE',s==201 and r['replayed'] and s2==200 and after['mainP']==before['mainP']-1 and after['savingsP']==before['savingsP']+1 and all(status in (201,409) for status,_ in outcomes))
    s,_=call('POST',sp,ama_token,{'direction':'release','amountP':1,'requestId':str(uuid4())})
    check('53m SAVINGS-RACE-RELEASE',s==201)

# Linked savings correction: independent maker/checker, opposite movement and exact evidence.
s,sc_before=call('GET',sp,ama_token)
s,sc_move=call('POST',sp,ama_token,{'direction':'save','amountP':125,'requestId':str(uuid4())})
check('53n CORRECTION-ORIGINAL-SAVINGS',s==201)
sc_original=sc_move['receipt']
sc_path='/wallets/savings-corrections'
sc_terms={'reference':sc_original['reference'],'requestId':str(uuid4()),'note':'Synthetic source-linked savings correction'}
s,_=call('POST',sc_path,ama_token,sc_terms)
check('53n2 SAVINGS-CUSTOMER-CORRECTION-DENIED',s==403)
s,sc=call('POST',sc_path,daniel_token,sc_terms)
check('53n3 SAVINGS-CORRECTION-PREPARED',s==201 and sc['record']['status']=='pending' and sc['record']['amountP']==125 and sc['record']['direction']=='release')
sc_id=sc['record']['id']
s,sc=call('POST',sc_path,daniel_token,sc_terms)
check('53n4 SAVINGS-CORRECTION-PREPARE-REPLAY',s==201 and sc['replayed'] and sc['record']['id']==sc_id)
sc_decision={'decision':'post','note':'Independent synthetic correction review'}
s,_=call('POST',sc_path+'/'+sc_id+'/decision',daniel_token,sc_decision)
check('53n5 SAVINGS-CORRECTION-MAKER-DENIED',s==403)
s,sc=call('POST',sc_path+'/'+sc_id+'/decision',kwesi_token,sc_decision)
check('53n6 SAVINGS-CORRECTION-POSTED',s==200 and sc['record']['status']=='posted' and sc['record']['reversalReceiptId'])
sc_mirror=sc['record']['reversalReceiptId']
s,sc=call('POST',sc_path+'/'+sc_id+'/decision',kwesi_token,sc_decision)
check('53n7 SAVINGS-CORRECTION-REPLAY',s==200 and sc['replayed'] and sc['record']['reversalReceiptId']==sc_mirror)
s,sc_after=call('GET',sp,ama_token)
check('53n8 SAVINGS-CORRECTION-BALANCES',s==200 and sc_after['mainP']==sc_before['mainP'] and sc_after['savingsP']==sc_before['savingsP'])
sc_mirrors=[x for x in sc_after['receipts'] if x['id']==sc_mirror]
check('53n9 SAVINGS-CORRECTION-LINKED-RECEIPT',len(sc_mirrors)==1 and sc_mirrors[0]['correctionOf']==sc_original['reference'] and any(x['id']==sc_original['id'] and x['corrected'] for x in sc_after['receipts']))
s,_=call('POST',sc_path,daniel_token,{**sc_terms,'requestId':str(uuid4())})
check('53n10 SAVINGS-DUPLICATE-CORRECTION-DENIED',s==409)
s,_=call('POST',sc_path,daniel_token,{**sc_terms,'requestId':str(uuid4()),'reference':sc_mirrors[0]['reference']})
check('53n11 SAVINGS-CORRECTION-CHAIN-DENIED',s==400)
s,sc_rep=call('GET','/journal/source-reconciliation',kwesi_token)
check('53n12 SAVINGS-CORRECTION-RECONCILES',s==200 and sc_rep['counts']['savings']['matched']>=4 and not any(x['kind']=='savings' and x['reference'] in [sc_original['reference'],sc_mirrors[0]['reference']] for x in sc_rep['issues']))

# Synthetic fixture cash intake, with separately authenticated staff roles.
s,agent_fixture=login('0265566778');assert s==200
s,teller_fixture=login('0201110003');assert s==200
agent_session=agent_fixture['accessToken'];teller_session=teller_fixture['accessToken']
cp='/cash-collections';opening=main_balance_for(ama_token)
terms={'requestId':str(uuid4()),'customerPhone':'0241234567','amountP':250}
s,r=call('POST',cp,agent_session,terms)
check('54 CASH-DECLARATION-PENDING',s==201 and r['record']['state']=='pending' and r['record']['journalEntryNo'] is None and main_balance_for(ama_token)==opening)
cash=r['record'];path=cp+'/'+cash['id']+'/count'
s,r=call('POST',cp,agent_session,terms)
check('54b DECLARATION-REPLAY',s==201 and r['replayed'] and r['record']['id']==cash['id'])
s,_=call('POST',cp,agent_session,{**terms,'amountP':251})
check('54c DECLARATION-CHANGED-DENIED',s==409)
s,_=call('POST',cp,agent_session,{**terms,'requestId':str(uuid4()),'customerPhone':'0209876543'})
check('54d UNASSIGNED-BRANCH-DENIED',s==400)
s,_=call('GET',cp,ama_token)
check('54e CUSTOMER-QUEUE-DENIED',s==403)
count={'decision':'accept','countedP':250,'note':'Synthetic independently counted cash'}
s,_=call('POST',path,agent_session,count)
check('54f AGENT-SELF-ACCEPTANCE-DENIED',s==403)
s,_=call('POST',path,teller_session,{**count,'countedP':249})
check('54g MISMATCH-NO-CREDIT',s==400 and main_balance_for(ama_token)==opening)
s,r=call('GET',cp,teller_session)
check('54h TELLER-QUEUE',s==200 and any(x['id']==cash['id'] for x in r['records']))
s,r=call('POST',path,teller_session,count)
check('54i CASH-COUNT-ATOMIC-CREDIT',s==200 and r['record']['state']=='accepted' and main_balance_for(ama_token)==opening+250)
accepted=r['record']
s,r=call('POST',path,teller_session,count)
check('54j CASH-COUNT-REPLAY',s==200 and r['replayed'] and main_balance_for(ama_token)==opening+250)
s,_=call('POST',path,teller_session,{**count,'decision':'exception'})
check('54k FINAL-REVIEW-IMMUTABLE',s==409)
s,j=call('GET','/journal?limit=200',kwesi_token)
lines=[e['lines'] for e in j if e['entryNo']==accepted['journalEntryNo']]
check('54l CASH-JOURNAL',s==200 and len(lines)==1 and sum(x['debit'] for x in lines[0] if x['account'].startswith('1010'))==2.5 and sum(x['credit'] for x in lines[0] if x['account'].startswith('2030'))==2.5)
s,r=call('POST',cp,agent_session,{**terms,'requestId':str(uuid4())});assert s==201
s,r=call('POST',cp+'/'+r['record']['id']+'/count',teller_session,{'decision':'exception','countedP':200,'note':'Synthetic count discrepancy'})
check('54m EXCEPTION-NO-CREDIT',s==200 and r['record']['state']=='exception' and r['record']['journalEntryNo'] is None and main_balance_for(ama_token)==opening+250)

# Scoped intake reconciliation: accepted cash receipts only, no accounting adjustment.
ir='/cash-intake-reconciliation';day=datetime.now(timezone.utc).date().isoformat();before_reconcile=main_balance_for(ama_token)
s,r=call('GET',ir+'?day='+day,teller_session)
check('55 INTAKE-SNAPSHOT',s==200 and r['scope']=='recorded_agent_cash_intake_only' and r['snapshot']['expectedP']==250 and r['snapshot']['receiptCount']==1)
shot=r['snapshot'];terms={'day':day,'snapshotHash':shot['snapshotHash'],'countedP':249,'note':'Synthetic physical intake count'}
s,_=call('POST',ir,teller_session,{**terms,'snapshotHash':'a'*64})
check('55b INTAKE-STALE-DENIED',s==409)
s,r=call('POST',ir,teller_session,terms)
check('55c INTAKE-COUNT-PENDING',s==201 and r['record']['varianceP']==-1 and r['record']['status']=='pending')
rec=r['record'];review_path=ir+'/'+rec['id']+'/review';decision={'decision':'confirm','note':'Synthetic shortage investigation required'}
s,r=call('POST',ir,teller_session,terms)
check('55d INTAKE-REPLAY',s==201 and r['replayed'] and r['record']['id']==rec['id'])
s,_=call('POST',ir,teller_session,{**terms,'countedP':250})
check('55e INTAKE-COUNT-IMMUTABLE',s==409)
s,_=call('POST',review_path,teller_session,decision)
check('55f INTAKE-SELF-REVIEW-DENIED',s==403)
s,_=call('GET',ir+'?day='+day,ama_token)
check('55g INTAKE-CUSTOMER-DENIED',s==403)
s,r=call('GET',ir+'?day='+day,nana_token)
check('55h INTAKE-MANAGER-QUEUE',s==200 and any(x['id']==rec['id'] for x in r['records']) and r['snapshot'] is None)
s,r=call('POST',review_path,nana_token,{'decision':'reject','note':'Synthetic count needs correction'})
check('55i INTAKE-REJECT',s==200 and r['record']['status']=='rejected')
terms={**terms,'note':'Synthetic independently recounted intake'}
s,r=call('POST',ir,teller_session,terms)
check('55i2 INTAKE-RECOUNT-NEW-REVISION',s==201 and r['record']['revision']==2 and r['record']['id']!=rec['id'])
rec=r['record'];review_path=ir+'/'+rec['id']+'/review'
s,r=call('POST',review_path,nana_token,decision)
check('55i3 INTAKE-VARIANCE-REVIEW',s==200 and r['record']['status']=='exception' and r['record']['reviewedBy']!=rec['tellerId'] and main_balance_for(ama_token)==before_reconcile)
s,r=call('POST',review_path,nana_token,decision)
check('55j INTAKE-REVIEW-REPLAY',s==200 and r['replayed'])
s,_=call('POST',review_path,nana_token,{'decision':'reject','note':'Synthetic invalid change'})
check('55k INTAKE-FINAL-IMMUTABLE',s==409)

# Linked two-party correction, independently approved in disposable CI only.
tc_a,tc_k=main_balance_for(ama_token),main_balance_for(kt)
s,tc_move=call('POST','/transactions/transfer',ama_token,{**transfer,'amount':1.25,'requestId':str(uuid4())})
check('55t TRANSFER-CORRECTION-ORIGINAL',s==201)
tc_original=tc_move['receipt']
tc_path='/transactions/transfer-corrections'
tc_terms={'reference':tc_original['reference'],'requestId':str(uuid4()),'note':'Synthetic source-linked transfer correction'}
s,_=call('POST',tc_path,ama_token,tc_terms)
check('55t2 TRANSFER-CUSTOMER-CORRECTION-DENIED',s==403)
s,tc=call('POST',tc_path,daniel_token,tc_terms)
check('55t3 TRANSFER-CORRECTION-PREPARED',s==201 and tc['record']['status']=='pending' and tc['record']['amountP']==125)
tc_id=tc['record']['id']
s,tc=call('POST',tc_path,daniel_token,tc_terms)
check('55t4 TRANSFER-CORRECTION-PREPARE-REPLAY',s==201 and tc['replayed'] and tc['record']['id']==tc_id)
tc_decision={'decision':'post','note':'Independent synthetic transfer review'}
s,_=call('POST',tc_path+'/'+tc_id+'/decision',daniel_token,tc_decision)
check('55t5 TRANSFER-CORRECTION-MAKER-DENIED',s==403)
s,tc=call('POST',tc_path+'/'+tc_id+'/decision',kwesi_token,tc_decision)
check('55t6 TRANSFER-CORRECTION-POSTED',s==200 and tc['record']['status']=='posted' and tc['record']['reversalReceiptId'])
tc_mirror=tc['record']['reversalReceiptId']
s,tc=call('POST',tc_path+'/'+tc_id+'/decision',kwesi_token,tc_decision)
check('55t7 TRANSFER-CORRECTION-REPLAY',s==200 and tc['replayed'] and tc['record']['reversalReceiptId']==tc_mirror)
check('55t8 TRANSFER-CORRECTION-BALANCES',main_balance_for(ama_token)==tc_a and main_balance_for(kt)==tc_k)
s,tc_history=call('GET','/transactions/internal-transfers',ama_token)
check('55t9 ORIGINAL-CORRECTED-PRIVATE',s==200 and any(x['id']==tc_original['id'] and x['corrected'] for x in tc_history['receipts']) and not any(x['id']==tc_mirror for x in tc_history['receipts']))
s,tc_history=call('GET','/transactions/internal-transfers',kt)
tc_mirrors=[x for x in tc_history['receipts'] if x['id']==tc_mirror]
check('55t10 RETURN-RECEIPT-PRIVATE',s==200 and len(tc_mirrors)==1 and tc_mirrors[0]['correctionOf']==tc_original['reference'] and not any(k in tc_mirrors[0] for k in ['recipientId','recipientBeforeP','recipientAfterP']))
s,_=call('POST',tc_path,daniel_token,{**tc_terms,'requestId':str(uuid4())})
check('55t11 DUPLICATE-TRANSFER-CORRECTION-DENIED',s==409)
s,_=call('POST',tc_path,daniel_token,{**tc_terms,'requestId':str(uuid4()),'reference':tc_mirrors[0]['reference']})
check('55t12 TRANSFER-CORRECTION-CHAIN-DENIED',s==400)
s,tc_rep=call('GET','/journal/source-reconciliation',kwesi_token)
check('55t13 TRANSFER-CORRECTION-RECONCILES',s==200 and tc_rep['counts']['transfers']['matched']>=3 and not any(x['kind']=='transfers' and x['reference'] in [tc_original['reference'],tc_mirrors[0]['reference']] for x in tc_rep['issues']))

# Source-to-journal integrity: scoped operational receipts, not certified books.
s,r=call('GET','/journal/source-reconciliation',kwesi_token)
check('56 SOURCE-RECONCILIATION',s==200 and r['status']=='scoped_source_reconciliation_only' and r['authorization']=='not_authorized' and r['counts']['savings']['matched']>=2 and r['counts']['transfers']['matched']>=1 and r['counts']['cash']['matched']>=1 and r['counts']['repayments']['matched']>=2 and r['unpostedCash']>=1)
s,_=call('GET','/journal/source-reconciliation',ama_token)
check('56b SOURCE-RECONCILIATION-CUSTOMER-DENIED',s==403)

s,r=call('GET','/journal/wallet-liability',kwesi_token)
check('57 WALLET-LIABILITY-COMPARISON',s==200 and r['status']=='wallet_liability_comparison_only' and r['authorization']=='not_authorized' and r['main']['balanceP']==main_balance_for(ama_token)+main_balance_for(kt) and r['main']['differenceP']==r['main']['balanceP']-r['main']['recordedLiabilityP'] and r['savings']['comparable']==False)
s,_=call('GET','/journal/wallet-liability',ama_token)
check('57b WALLET-LIABILITY-CUSTOMER-DENIED',s==403)

# Opening balances: supplied evidence only; no accounting mutation.
ob='/accounting/opening-balances';s,c=call('GET','/accounting/catalog',kwesi_token)
rows=[{'code':a['code'],'debitP':100 if a['code']=='1010' else 0,'creditP':100 if a['code']=='2030' else 0,'reference':'Synthetic source '+a['code']} for a in c['accounts']]
terms={'day':'2000-01-01','rows':rows};before_open=main_balance_for(ama_token)
s,r=call('POST',ob+'/compare',daniel_token,terms)
check('58 OPENING-EVIDENCE-COMPARE',s==200 and r['coverage']=='difference' and r['entryCount']==0 and r['authorization']=='not_authorized' and r['debitP']==r['creditP']==100)
proposal={**terms,'requestId':str(uuid4()),'snapshotHash':r['evidenceHash'],'note':'Synthetic opening evidence only'}
s,_=call('POST',ob,daniel_token,{**proposal,'snapshotHash':'a'*64})
check('58b OPENING-STALE-DENIED',s==409)
s,r=call('POST',ob,daniel_token,proposal)
check('58c OPENING-REVIEW-SAVED',s==201 and r['status']=='draft')
opening_id=r['id'];decision={'decision':'reviewed','note':'Synthetic evidence reviewed; no certification'}
s,r=call('POST',ob,daniel_token,proposal)
check('58d OPENING-REQUEST-REPLAY',s==201 and r['replayed'] and r['id']==opening_id)
s,_=call('POST',ob+'/'+opening_id+'/decision',daniel_token,decision)
check('58e OPENING-SELF-REVIEW-DENIED',s==403)
s,r=call('GET',ob+'/'+opening_id,kwesi_token)
check('58f OPENING-EVIDENCE-DETAIL',s==200 and r['record']['id']==opening_id and r['evidence']['coverage']=='difference')
s,r=call('POST',ob+'/'+opening_id+'/decision',kwesi_token,decision)
check('58g OPENING-INDEPENDENT-REVIEW',s==200 and r['status']=='reviewed' and r['authorization']=='not_authorized' and main_balance_for(ama_token)==before_open)
s,_=call('POST',ob+'/'+opening_id+'/decision',kwesi_token,{'decision':'rejected','note':'Invalid historical change'})
check('58h OPENING-IMMUTABLE',s==409)
s,_=call('GET',ob,ama_token)
check('58i OPENING-CUSTOMER-DENIED',s==403)

s,r=call('GET','/journal/portfolio-reconciliation',kwesi_token)
check('59 PORTFOLIO-CONTROL-EVIDENCE',s==200 and r['authorization']=='not_authorized' and r['group']['verifiedContributions']>0 and r['loans']['verifiedLoans']>0 and r['loans']['recordCount']>=r['loans']['verifiedLoans'])
s,_=call('GET','/journal/portfolio-reconciliation',ama_token)
check('59b PORTFOLIO-CUSTOMER-DENIED',s==403)
s,r=call('GET','/journal/statement-evidence?period=2000-01',kwesi_token)
check('60 STATEMENT-EVIDENCE-WITHHELD',s==200 and r['authorization']=='not_authorized' and r['arithmetic'] is None and not r['gates']['openingBalancesCertified'] and not r['gates']['independentStatementApproval'])
s,_=call('GET','/journal/statement-evidence?period=2000-01',ama_token)
check('60b STATEMENT-EVIDENCE-CUSTOMER-DENIED',s==403)

# Journal-backed treasury comparisons cannot certify missing provider evidence.
s,r=call('GET','/reconciliation/journal-book?accountCode=1030&period=2000-01',kwesi_token)
check('61 TREASURY-RECORDED-BOOK',s==200 and r['mode']=='journal_backed_statement_v1' and not r['accountPresent'] and r['bookBalance']=={'openingP':0,'closingP':0} and r['book']==[])
terms={'accountCode':'1030','period':'2000-01','statement':[],'statementBalance':{'openingP':0,'closingP':0}}
s,r=call('POST','/reconciliation/journal-compare',daniel_token,terms)
check('61b EMPTY-BOOK-NOT-CERTIFIED',s==200 and r['report']['arithmeticStatus']=='requires_resolution' and r['authorization']=='not_authorized')
payload={**terms,'requestId':str(uuid4()),'snapshotHash':r['evidenceHash'],'note':'Synthetic recorded book comparison'}
s,_=call('POST','/reconciliation/journal-reviews',daniel_token,{**payload,'snapshotHash':'a'*64})
check('61c TREASURY-STALE-DENIED',s==409)
s,r=call('POST','/reconciliation/journal-reviews',daniel_token,payload)
check('61d TREASURY-EVIDENCE-SAVED',s==201 and r['status']=='draft')
tr_id=r['id'];s,r=call('GET','/reconciliation/reviews/'+tr_id,kwesi_token)
check('61e TREASURY-SOURCE-SNAPSHOT',s==200 and r['evidence']['mode']=='journal_backed_statement_v1' and r['evidence']['report']['arithmeticStatus']=='requires_resolution')
s,r=call('POST','/reconciliation/reviews/'+tr_id+'/decision',kwesi_token,{'decision':'reviewed','note':'Synthetic comparison reviewed; no settlement'})
check('61f TREASURY-INDEPENDENT-REVIEW',s==200 and r['authorization']=='not_authorized')
s,_=call('GET','/reconciliation/journal-book?accountCode=1030&period=2000-01',ama_token)
check('61g TREASURY-CUSTOMER-DENIED',s==403)

# Cash-flow classification is recorded journal arithmetic, never settlement or certification.
s,r=call('GET','/journal/cash-flow-evidence?period=2000-01',kwesi_token)
check('62 CASH-FLOW-EMPTY-EVIDENCE',s==200 and r['coverage']=='empty' and r['netChangeP']==0 and r['authorization']=='not_authorized')
terms={'period':'2000-01','journalHash':r['journalHash'],'catalogReviewId':r['catalogReviewId'],'classifications':[]}
s,_=call('POST','/journal/cash-flow-evidence/classify',kwesi_token,{**terms,'journalHash':'a'*64})
check('62b CASH-FLOW-STALE-DENIED',s==409)
s,r=call('POST','/journal/cash-flow-evidence/classify',kwesi_token,terms)
check('62c CASH-FLOW-PREVIEW-NO-POSTING',s==200 and r['coverage']=='empty' and r['authorization']=='not_authorized')
s,_=call('GET','/journal/cash-flow-evidence?period=2000-01',ama_token)
check('62d CASH-FLOW-CUSTOMER-DENIED',s==403)

# Annual cutoff evidence distinguishes missing closures and unverified opening balances.
s,r=call('GET','/journal/year-end-evidence?year=2000',kwesi_token)
check('63 ANNUAL-EVIDENCE-NOT-CERTIFIED',s==200 and r['authorization']=='not_authorized' and len(r['months'])==12 and all(m['status']=='missing' for m in r['months']) and not r['gates']['allMonthlyClosuresVerified'] and not r['gates']['openingBalancesCertified'] and r['arithmetic'] is None)
s,_=call('GET','/journal/year-end-evidence?year=2000',ama_token)
check('63b ANNUAL-EVIDENCE-CUSTOMER-DENIED',s==403)

# Physical custody records are independent observations, not money transfers.
cu='/cash-custody-evidence';before_custody=main_balance_for(ama_token)
terms={'requestId':str(uuid4()),'day':day,'kind':'drawer_opening_count','sourceReference':'QA-OPENING-COUNT','observedP':1000,'note':'Synthetic physical opening count'}
s,r=call('POST',cu,teller_session,terms)
check('64 CUSTODY-PREPARED',s==201 and r['record']['status']=='pending' and r['authorization']=='not_authorized')
cu_id=r['record']['id'];review={'decision':'compare','countedP':950,'note':'Synthetic independent observed amount'}
s,r=call('POST',cu,teller_session,terms)
check('64b CUSTODY-REPLAY',s==201 and r['replayed'] and r['record']['id']==cu_id)
s,_=call('POST',cu,teller_session,{**terms,'observedP':2000})
check('64c CUSTODY-CHANGED-TERMS-DENIED',s==409)
s,_=call('POST',cu+'/'+cu_id+'/review',teller_session,review)
check('64d CUSTODY-SELF-REVIEW-DENIED',s==403)
s,r=call('GET',cu+'?day='+day,nana_token)
check('64e CUSTODY-BRANCH-QUEUE',s==200 and any(x['id']==cu_id for x in r['records']))
s,r=call('POST',cu+'/'+cu_id+'/review',nana_token,review)
check('64f CUSTODY-INDEPENDENT-VARIANCE',s==200 and r['record']['status']=='exception' and r['record']['varianceP']==-50 and r['authorization']=='not_authorized' and main_balance_for(ama_token)==before_custody)
s,r=call('POST',cu+'/'+cu_id+'/review',nana_token,review)
check('64g CUSTODY-REVIEW-REPLAY',s==200 and r['replayed'])
s,_=call('POST',cu+'/'+cu_id+'/review',nana_token,{**review,'countedP':1000})
check('64h CUSTODY-IMMUTABLE',s==409)
s,_=call('GET',cu+'?day='+day,ama_token)
check('64i CUSTODY-CUSTOMER-DENIED',s==403)
s,owner_report=call('GET',cu+'?day='+day,teller_session)
assert s==200
custody_teller_id=next(x['tellerId'] for x in owner_report['records'] if x['id']==cu_id)
s,r=call('GET',cu+'/day-comparison?day='+day,teller_session)
check('64j DRAWER-COMPARISON-INCOMPLETE',s==200 and r['scope']=='recorded_drawer_comparison_only' and r['authorization']=='not_authorized' and r['arithmetic'] is None and 'unresolved_drawer_observation' in r['reasons'])
s,r=call('GET',cu+'/day-comparison?day='+day+'&tellerId='+custody_teller_id,nana_token)
check('64k DRAWER-COMPARISON-BRANCH-REVIEW',s==200 and r['tellerId']==custody_teller_id and r['coverage']=='incomplete')
s,_=call('GET',cu+'/day-comparison?day='+day+'&tellerId=foreign-teller',nana_token)
check('64l DRAWER-COMPARISON-FOREIGN-BRANCH-DENIED',s==404)
s,_=call('GET',cu+'/day-comparison?day='+day+'&tellerId=foreign-teller',teller_session)
check('64m DRAWER-COMPARISON-OTHER-TELLER-DENIED',s==403)
s,_=call('GET',cu+'/day-comparison?day='+day,ama_token)
check('64n DRAWER-COMPARISON-CUSTOMER-DENIED',s==403)

# Operational review totals expose no identity or unsupported regulatory decision.
s,r=call('GET','/audit/control-review-summary',daniel_token)
check('65 CONTROL-REVIEW-RECORDED-HISTORY',s==200 and r['scope']=='recorded_operational_review_counts_only' and r['authorization']=='not_authorized' and len(r['families'])==7 and all(set(x)=={'family','total','counts','unknown'} and x['total']==sum(x['counts'].values())+x['unknown'] for x in r['families']) and next(x for x in r['families'] if x['family']=='cashCustody')['counts']['exception']>=1)
s,_=call('GET','/audit/control-review-summary',ama_token)
check('65b CONTROL-REVIEW-CUSTOMER-DENIED',s==403)
s,_=call('GET','/audit/control-review-summary')
check('65c CONTROL-REVIEW-ANONYMOUS-DENIED',s==401)

# Minimal administrator directory; never disclose contacts or credential hashes.
s,r=call('GET','/users/directory?limit=200',daniel_token)
check('66 DIRECTORY-MINIMAL-PROJECTION',s==200 and r['scope']=='recorded_account_directory_only' and r['rows'] and all(set(x)=={'id','name','role','branch','memberSince','kycLevel'} for x in r['rows']) and any(x['id']==ama['user']['id'] for x in r['rows']))
s,r=call('GET','/users?limit=1',daniel_token)
check('66b LEGACY-DIRECTORY-BOUNDED',s==200 and len(r)==1 and set(r[0])=={'id','name','role','branch','memberSince','kycLevel'})
s,r=call('GET','/users/directory?limit=1',daniel_token)
check('66c DIRECTORY-OMITTED-ROWS',s==200 and len(r['rows'])==1 and r['hasMore'] is True)
for token in [ama_token,kwesi_token,gifty_token]:
    s,_=call('GET','/users/directory',token);check('66d DIRECTORY-NONADMIN-DENIED',s==403)
    s,_=call('GET','/users',token);check('66e LEGACY-DIRECTORY-NONADMIN-DENIED',s==403)
for bad in ['0','-1','201','1.5','1e2']:
    s,_=call('GET','/users/directory?limit='+bad,daniel_token);check('66f DIRECTORY-LIMIT-'+bad,s==400)
s,_=call('GET','/users/directory');check('66g DIRECTORY-ANONYMOUS-DENIED',s==401)
for role in ['customer','agent','accountant']:
    s,r=call('GET','/users/directory?limit=1&role='+role,daniel_token)
    check('66h DIRECTORY-ROLE-BEFORE-LIMIT-'+role,s==200 and r.get('role')==role and len(r.get('rows',[]))==1 and all(x['role']==role for x in r['rows']))
for bad in ['unknown','Customer','customer&role=agent','']:
    s,_=call('GET','/users/directory?role='+bad,daniel_token)
    check('66i DIRECTORY-INVALID-ROLE',s==400)
s,_=call('GET','/users/directory?role=customer',ama_token);check('66j SCOPED-DIRECTORY-NONADMIN-DENIED',s==403)


# Read-only payment reconciliation before durable payment fixtures are seeded.
s,r=call('GET','/integrations/payments/reconciliation-evidence',kwesi_token)
check('67 PAYMENT-EVIDENCE-ACCOUNTANT-EMPTY',s==200 and r['coverage']=='empty' and r['total']==0 and r['authorization']=='not_authorized')
s,r=call('GET','/integrations/payments/reconciliation-evidence',daniel_token)
check('67b PAYMENT-EVIDENCE-ADMIN',s==200 and r['authorization']=='not_authorized')
s,_=call('GET','/integrations/payments/reconciliation-evidence',ama_token)
check('67c PAYMENT-EVIDENCE-CUSTOMER-DENIED',s==403)
s,_=call('GET','/integrations/payments/reconciliation-evidence')
check('67d PAYMENT-EVIDENCE-ANONYMOUS-DENIED',s==401)

# Customer-scoped read-only payment history, no payment dispatch.
s,r=call('GET','/integrations/payments/my-wallet-payments?limit=1',ama_token)
check('68 CUSTOMER-PAYMENT-HISTORY-EMPTY',s==200 and r['scope']=='customer_recorded_wallet_payment_history_only' and r['authorization']=='not_authorized' and r['limit']==1 and r['rows']==[] and r['hasMore'] is False)
for token in [kwesi_token,daniel_token]:
    s,_=call('GET','/integrations/payments/my-wallet-payments',token)
    check('68b PAYMENT-HISTORY-NONCUSTOMER-DENIED',s==403)
s,_=call('GET','/integrations/payments/my-wallet-payments')
check('68c PAYMENT-HISTORY-ANONYMOUS-DENIED',s==401)
s,_=call('GET','/integrations/payments/my-wallet-payments?limit=101',ama_token)
check('68d PAYMENT-HISTORY-LIMIT-DENIED',s==400)
s,r=call('GET','/wallets/recorded-snapshot',ama_token)
check('69 WALLET-SNAPSHOT-AUTHORITATIVE',s==200 and r['scope']=='customer_recorded_wallet_snapshot_only' and r['owner']==ama['user']['id'] and r['totalP']==sum(w['balanceP'] for w in r['wallets']) and all(w['userId']==r['owner'] for w in r['wallets']) and r['externalPayments']=='not_authorized')
s,_=call('GET','/wallets/recorded-snapshot',daniel_token)
check('69b WALLET-SNAPSHOT-ADMIN-DENIED',s==403)
s,_=call('GET','/wallets/recorded-snapshot')
check('69c WALLET-SNAPSHOT-ANONYMOUS-DENIED',s==401)
s,r=call('GET','/integrations/payments/refund-reviews',daniel_token)
check('70 REFUND-REVIEW-HISTORY',s==200 and r['scope']=='recorded_refund_review_only' and r['authorization']=='not_authorized' and r['rows']==[])
s,_=call('GET','/integrations/payments/refund-reviews',ama_token)
check('70b REFUND-REVIEW-CUSTOMER-DENIED',s==403)
s,_=call('GET','/integrations/payments/refund-reviews')
check('70c REFUND-REVIEW-ANONYMOUS-DENIED',s==401)
s,_=call('POST','/integrations/payments/refund-reviews',daniel_token,{'reference':'ISU-UNKNOWN','requestId':'qa-refund-request-0001','amountP':100,'reasonCode':'customer_request'})
check('70d REFUND-REVIEW-UNKNOWN-COLLECTION-DENIED',s==400)

# Personal admin preferences: no assumed defaults, no delivery claims.
p='/auth/admin-preferences'
s,r=call('GET',p,daniel_token)
check('71 PREFERENCES-UNCONFIGURED',s==200 and r['record'] is None and r['delivery']=='not_verified' and r['owner']==daniel['user']['id'])
terms={'revision':0,'loanAlerts':'on','agentAlerts':'off','systemUpdates':'on'}
s,r=call('POST',p,daniel_token,terms)
check('71b PREFERENCES-RECORDED',s==200 and r['revision']==1 and r['recorded'] and r['changed'])
s,r=call('GET',p,daniel_token)
check('71c PREFERENCES-DURABLE',s==200 and r['record']['loanAlerts']=='on' and r['record']['agentAlerts']=='off' and r['securityAlerts']=='not_configurable')
s,_=call('POST',p,daniel_token,terms)
check('71d PREFERENCES-STALE-DENIED',s==409)
s,r=call('POST',p,daniel_token,{**terms,'revision':1})
check('71e PREFERENCES-NOOP',s==200 and r['revision']==1 and not r['changed'])
s,r=call('POST',p,daniel_token,{**terms,'revision':1,'systemUpdates':'off'})
check('71f PREFERENCES-UPDATED',s==200 and r['revision']==2 and r['changed'])
s,_=call('GET',p,ama_token)
check('71g PREFERENCES-CUSTOMER-DENIED',s==403)
s,_=call('POST',p,kwesi_token,terms)
check('71h PREFERENCES-ACCOUNTANT-DENIED',s==403)
s,_=call('GET',p)
check('71i PREFERENCES-ANONYMOUS-DENIED',s==401)
s,_=call('POST',p,daniel_token,{**terms,'revision':2,'loanAlerts':'invalid'})
check('71j PREFERENCES-INVALID-DENIED',s==400)

# Cash correction is last: affected intake days intentionally fail closed thereafter.
cc_path='/cash-collection-corrections'
cc_before=main_balance_for(ama_token)
cc_terms={'reference':accepted['reference'],'requestId':str(uuid4()),'note':'Synthetic accepted cash correction investigation'}
s,_=call('POST',cc_path,ama_token,cc_terms)
check('72 CUSTOMER-CASH-CORRECTION-DENIED',s==403)
s,cc=call('POST',cc_path,nana_token,cc_terms)
check('72b CASH-CORRECTION-PREPARED',s==201 and cc['record']['status']=='pending' and cc['physicalCustody']=='not_verified' and main_balance_for(ama_token)==cc_before)
cc_id=cc['record']['id']
s,cc=call('POST',cc_path,nana_token,cc_terms)
check('72c CASH-CORRECTION-REPLAY',s==201 and cc['replayed'] and cc['record']['id']==cc_id)
cc_decision={'decision':'post_synthetic','note':'Independent synthetic correction evidence'}
s,_=call('POST',cc_path+'/'+cc_id+'/decision',nana_token,cc_decision)
check('72d CASH-CORRECTION-MAKER-DENIED',s==403)
s,cc=call('POST',cc_path+'/'+cc_id+'/decision',kwesi_token,cc_decision)
check('72e CASH-CORRECTION-ATOMIC',s==200 and cc['record']['status']=='posted' and cc['record']['journalEntryNo']=='JV-R-'+accepted['journalEntryNo'] and cc['physicalCustody']=='not_verified' and main_balance_for(ama_token)==cc_before-250)
s,cc=call('POST',cc_path+'/'+cc_id+'/decision',kwesi_token,cc_decision)
check('72f CASH-CORRECTION-POST-REPLAY',s==200 and cc['replayed'] and main_balance_for(ama_token)==cc_before-250)
s,_=call('GET',ir+'?day='+day,teller_session)
check('72g CORRECTED-CASH-INTAKE-FAILS-CLOSED',s==400)
s,cc_report=call('GET','/journal/source-reconciliation',kwesi_token)
check('72h CORRECTED-CASH-CUSTODY-NOT-CERTIFIED',s==200 and cc_report['coverage']=='exceptions' and any(x['code']=='operational_reversal_requires_review' and x['reference']=='JV-R-'+accepted['journalEntryNo'] for x in cc_report['issues']))
s,r=call('GET',cp,teller_session)
check('72i ORIGINAL-CASH-RETAINED',s==200 and any(x['id']==accepted['id'] and x['state']=='accepted' for x in r['records']))
# Actual reversal posting in disposable CI; no live balances touched.
rp_before=main_balance_for(ama_token)
rp_path=rc_path+'/'+rc_reviewed_id+'/post'
s,_=call('POST',rp_path,daniel_token,{})
check('73 REPAYMENT-REVERSAL-MAKER-DENIED',s==403)
s,pr=call('POST',rp_path,kwesi_token,{})
check('73b REPAYMENT-REVERSAL-ATOMIC',s==200 and pr['posting']['receiptId']==final_receipt['id'] and pr['posting']['journalEntryNo']=='JV-R-'+final_receipt['journalEntryNo'] and main_balance_for(ama_token)==rp_before+35499)
posting_id=pr['posting']['id']
s,pr=call('POST',rp_path,kwesi_token,{})
check('73c REPAYMENT-REVERSAL-REPLAY',s==200 and pr['replayed'] and pr['posting']['id']==posting_id and main_balance_for(ama_token)==rp_before+35499)
s,ls=call('GET','/loans',ama_token)
reopened=next(l for l in ls if l['id']==loan_id)
check('73d RESTORED-LOAN',s==200 and reopened['status']=='active' and reopened['totalPaid']==170.01 and reopened['remainingBalance']==354.99)
s,sch=call('GET',f'/loans/{loan_id}/schedule',ama_token)
check('73e RESTORED-SCHEDULE',s==200 and sch['status']=='available' and sch['remainingP']==35499 and any(x['id']==final_receipt['id'] for x in sch['reversedReceipts']) and all(x['id']!=final_receipt['id'] for x in sch['receipts']))
s,r=call('GET',f'/loans/{loan_id}/repayments/'+payoff_request['requestId'],ama_token)
check('73f REVERSED-RECEIPT-EXPLICIT',s==200 and r['status']=='reversed' and r['reversal']['id']==posting_id)
s,_=call('POST',payoff_path,ama_token,payoff_request)
check('73g OLD-PAYMENT-REPLAY-DENIED',s==409 and main_balance_for(ama_token)==rp_before+35499)
s,r=call('GET','/journal/source-reconciliation',kwesi_token)
check('73h VERIFIED-REVERSAL-SOURCE-RECONCILIATION',s==200 and r['verifiedRepaymentReversals']==1 and not any(x['reference']=='JV-R-'+final_receipt['journalEntryNo'] for x in r['issues']))
s,r=call('GET','/journal/portfolio-reconciliation',kwesi_token)
check('73i VERIFIED-REVERSAL-PORTFOLIO-RECONCILIATION',s==200 and r['verifiedRepaymentReversals']==1 and not r['issues'].get('repayment_reversal_unverified'))
s,r=call('GET','/loans/portfolio-monitoring',kwesi_token)
check('73j REOPENED-LOAN-PORTFOLIO',s==200 and r['eligibleCount']>0 and r['principalP']>=33334)
s,r=call('POST',payoff_path,ama_token,{'amount':354.99,'requestId':str(uuid4())})
check('73k FRESH-PAYMENT-AFTER-REVERSAL',s==200 and r['receipt']['remainingP']==0 and r['receipt']['id']!=final_receipt['id'] and main_balance_for(ama_token)==rp_before)
s,sch=call('GET',f'/loans/{loan_id}/schedule',ama_token)
check('73l REPLAYED-HISTORY-RECONCILES',s==200 and sch['status']=='available' and sch['remainingP']==0 and len(sch['reversedReceipts'])==1 and len(sch['receipts'])==2)

# Enrollment exercises disposable hosted fixtures only; no real identities.
if os.environ.get('CI')=='true' and os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('RUNNER_ENVIRONMENT')=='github-hosted':
    s, r = call('GET','/users/pilot-enrollment',daniel_token)
    check('74 ENROLLMENT-ENABLED-FIXTURE',s==200 and r=={'enabled':True,'scope':'internal_pilot_only','financialActivation':'disabled'})
    identity=str(uuid4()).replace('-','')
    number='025'+str(int(identity[:12],16)%10000000).zfill(7)
    payload={'name':'Synthetic Enrollment QA','email':identity+'@example.invalid','phone':number,'role':'customer','pin':'739251','adminPin':'123456'}
    for token,status in [(None,401),(ama_token,403),(kwesi_token,403)]:
        s,_=call('POST','/users/pilot-enrollment',token,payload)
        check('74a ENROLLMENT-ROLE-DENIAL',s==status)
    s,_=call('POST','/users/pilot-enrollment',daniel_token,{**payload,'role':'admin'})
    check('74b ENROLLMENT-NO-ADMIN-ELEVATION',s==400)
    s,_=call('POST','/users/pilot-enrollment',daniel_token,{**payload,'adminPin':'000000'})
    check('74c ENROLLMENT-REAUTHENTICATION',s==401)
    s,r=call('POST','/users/pilot-enrollment',daniel_token,payload)
    check('74d ENROLLMENT-CREATED',s==201 and r.get('state')=='enrolled' and r.get('financialActivation')=='disabled' and r.get('account',{}).get('kycLevel')=='none' and set(r.get('account',{}))=={'id','name','role','branch','memberSince','kycLevel'})
    if s==201:
        s,member=login(number,payload['pin'])
        check('74e ENROLLED-MEMBER-LOGIN',s==200 and member.get('user',{}).get('id')==r['account']['id'] and member.get('user',{}).get('role')=='customer')
        if s==200:
            s,_=call('POST','/auth/logout',member['accessToken'],{})
            check('74f ENROLLED-MEMBER-LOGOUT',s==200)
        s,_=call('POST','/users/pilot-enrollment',daniel_token,payload)
        check('74g ENROLLMENT-DUPLICATE-DENIED',s==409)
        s,directory=call('GET','/users/directory?role=customer',daniel_token)
        check('74h ENROLLMENT-DIRECTORY-READBACK',s==200 and any(x['id']==r['account']['id'] for x in directory.get('rows',[])))
print(f'\nSUMMARY: {passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
