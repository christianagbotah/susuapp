const assert = require('node:assert/strict');
const { chromium } = require('playwright');
// Local browser fixtures: this exercises the UI only, not real authentication or funds.
const roles = [
 ['Customer','customer','Ama Mensah'], ['Group Treasurer','treasurer','Patricia Ampah'], ['Susu Agent','agent','Emmanuel Osei'],
 ['Branch Manager','branch_manager','Nana Ampofo'], ['Loan Officer','loan_officer','Efua Sarpong'], ['Teller / Cashier','teller','Yaw Antwi'],
 ['Field Supervisor','field_supervisor','Abena Frimpong'], ['Accountant','accountant','Kwesi Nyarko'], ['Compliance Officer','compliance_officer','Gifty Owusu'], ['System Admin','admin','Daniel Tetteh'],
];
(async()=>{
 const browser = await chromium.launch({headless:true}); let count=0; const failures=[];
 // Separate public plans page — no submission or real workspace provisioning.
 for(const width of [360,430]){const page=await browser.newPage({viewport:{width,height:800},isMobile:true});try{await page.goto('http://127.0.0.1:3333/plans');await page.getByRole('heading',{name:'One institution. Your own database.'}).waitFor();await page.getByLabel('Institution code').fill('sample-credit');await page.getByText('sample-credit-isusu.lightworldtech.com',{exact:true}).waitFor();await page.getByRole('button',{name:/^Free/}).click();await page.getByLabel('Number of branches').fill('2');await page.getByRole('alert').getByText('Branch count exceeds the proposed package allowance',{exact:true}).waitFor();await page.getByLabel('Number of branches').fill('1');await page.getByText('Disabled — planning only',{exact:true}).waitFor();const m=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));assert.ok(m.scroll<=m.width+1,'Plans page overflows');}finally{await page.close();}}

 try {
  for (const width of [360,430]) {
   for (const [label,role,name] of roles) {
    const page=await browser.newPage({viewport:{width,height:800},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
    await page.route('**/api/nest/**',async route=>{
      if(route.request().url().endsWith('/auth/login')) await route.fulfill({json:{accessToken:'local-ui-test-only',user:{id:'ui-'+role,name,role,phone:'0200000000'}}});
      else if(route.request().method()==='POST'&&route.request().url().endsWith('/reconciliation/compare')){
        const body=route.request().postDataJSON();assert.equal(body.book.length,2);assert.equal(body.statement.length,2);assert.equal(body.book[0].amountP,10000);assert.equal(body.statement[1].amountP,2400);assert.equal(body.bookBalance.closingP,57500);assert.equal(body.statementBalance.closingP,57600);
        await route.fulfill({json:{status:'candidate_matches_only',authorization:'not_authorized',bookCount:2,statementCount:2,bookNetP:7500,statementNetP:7600,differenceP:-100,bookBalance:{openingP:50000,closingP:57500,expectedClosingP:57500,varianceP:0,rollForwardMatches:true},statementBalance:{openingP:50000,closingP:57600,expectedClosingP:57600,varianceP:0,rollForwardMatches:true},openingDifferenceP:0,closingDifferenceP:-100,arithmeticStatus:'requires_resolution',candidates:[{reference:'QA-001',bookId:'Book-1',statementId:'Statement-1',amountP:10000,direction:'in'}],unresolved:[{reference:'QA-002',bookIds:['Book-2'],statementIds:['Statement-2'],reason:'AMOUNT_MISMATCH'}],limitations:['Synthetic comparison only; no settlement or posting.']}});
      }
      else if(route.request().method()==='GET'){
        const path=new URL(route.request().url()).pathname;
        const account={code:'2080',name:'Tier 3 pension payable',type:'liability',normalSide:'credit',scope:'Synthetic voluntary pension classification',legacyNames:[]};
        const evidence={groupId:'ui-group',groupName:'Synthetic payout review group',round:1,beneficiaryId:'ui-member',periods:['2026-11-01'],amountP:200,verifiedP:200,missing:0,reasons:[],eligible:true,receipts:[{},{}],authorization:'not_authorized'};
        const data={
          '/api/nest/cash-custody-evidence/day-comparison':{scope:'recorded_drawer_comparison_only',authorization:'not_authorized',day:new URL(route.request().url()).searchParams.get('day'),branch:'Synthetic branch',tellerId:'ui-teller',asOf:'2026-12-01T12:00:00Z',coverage:'incomplete',reasons:['unique_matched_opening_required'],arithmetic:null,limitations:['Synthetic comparison only']},
          '/api/nest/users/directory':{scope:'recorded_account_directory_only',asOf:'2026-12-01T12:00:00Z',limit:200,hasMore:false,rows:[{id:'ui-directory-user',name:'Synthetic directory member',role:'customer',branch:'Synthetic branch',memberSince:'2026-11-01',kycLevel:'basic'}]},
          '/api/nest/transactions/recorded-history':{scope:'recent_recorded_transactions_only',asOf:'2026-12-01T12:00:00Z',limit:100,hasMore:false,rows:[{id:'ui-transaction',userId:'ui-customer',type:'internal_transfer_received',amountP:1025,balanceAfterP:25000,currency:'GHS',status:'completed',date:'2026-12-01T11:00:00Z',description:'Synthetic recorded transfer',reference:'TRF-QA',category:'Internal transfer'}]},
          '/api/nest/audit/control-review-summary':{scope:'recorded_operational_review_counts_only',authorization:'not_authorized',asOf:'2026-12-01T12:00:00Z',families:['cashCollections','cashIntake','cashCustody','openingBalances','statementComparisons','periodClosures','accountCatalog'].map(family=>({family,total:0,counts:{pending:0},unknown:0})),limitations:['Synthetic evidence only']},
          '/api/nest/auth/sessions':{asOf:'2026-12-01T12:00:00Z',sessions:[{id:'ui-current-session',createdAt:'2026-12-01T11:00:00Z',expiresAt:'2026-12-01T23:00:00Z',current:true},{id:'ui-other-session',createdAt:'2026-12-01T10:00:00Z',expiresAt:'2026-12-01T22:00:00Z',current:false}]},
          '/api/nest/cash-custody-evidence':{scope:'physical_custody_evidence_only',authorization:'not_authorized',branch:'Synthetic branch',records:[]},
          '/api/nest/cash-intake-reconciliation':{scope:'recorded_agent_cash_intake_only',authorization:'not_authorized',records:[],snapshot:role==='teller'?{day:new URL(route.request().url()).searchParams.get('day'),tellerId:'ui-teller',branch:'Synthetic branch',expectedP:250,receiptCount:1,snapshotHash:'a'.repeat(64)}:null},
          '/api/nest/cash-collections':{scope:'branch_cash_intake_only',branch:'Synthetic branch',records:[{id:'ui-cash',requestId:'ui-request',reference:'COL-UI-FIXTURE',customerName:'Synthetic member',agentId:'ui-agent',branch:'Synthetic branch',amountP:250,state:'pending',countedP:null,reviewedBy:null,reviewNote:null,journalEntryNo:null,createdAt:'2026-12-01T10:00:00Z'}]},
          '/api/nest/wallets':role==='customer'?[{id:'ui-main',userId:'ui-customer',type:'main',balance:250,currency:'GHS',status:'active',isDefault:true}]:[],
          '/api/nest/transactions/internal-transfers':{scope:'internal_registered_wallet_only',mainP:25000,receipts:[]},
          '/api/nest/wallets/individual-savings':{status:'available',currency:'GHS',mainP:25000,savingsP:12500,receipts:[],scope:'internal_wallet_reclassification_only'},
          '/api/nest/integrations/hubtel/readiness':{provider:'hubtel',authorization:'not_authorized',credentialEntry:'locked',...Object.fromEntries(['collection','disbursement','sms'].map(g=>[g,{fields:[1,2,3].map(n=>({slot:g+'-'+n,provisioned:g==='collection'||n===1})),provisioned:g==='collection',verification:'not_verified',activation:'disabled'}]))},
          '/api/nest/loans/portfolio-monitoring':{evidenceFingerprint:'a'.repeat(64),status:'contractual_monitoring_only',asOf:'2026-11-30',recordCount:2,eligibleCount:1,excludedCount:1,coverage:'partial',buckets:['Current','1–30 days','31–60 days','61–90 days','91+ days'].map((label,i)=>({label,count:i===1?1:0,principalP:i===1?50000:0,arrearsP:i===1?17500:0})),principalP:50000,interestP:2500,arrearsP:17500,overduePrincipalP:50000,exceptions:{MISSING_CONTRACT_EVIDENCE:1},limitations:['Synthetic monitoring only']},
          '/api/nest/journal/account-ledger':{status:'recorded_account_ledger_only',authorization:'not_authorized',account:'Synthetic cash',from:new URL(route.request().url()).searchParams.get('from'),to:new URL(route.request().url()).searchParams.get('to'),entryCount:1,openingP:0,debitP:125,creditP:0,closingP:125,movements:[{entryNo:'JV-SYNTHETIC-1',date:new URL(route.request().url()).searchParams.get('from')+'T12:00:00.000Z',source:'manual',memo:'Synthetic ledger evidence',debitP:125,creditP:0,runningP:125}],limitations:['Synthetic detail only']},
          '/api/nest/journal/year-end-evidence':{status:'year_end_evidence_only',authorization:'not_authorized',year:new URL(route.request().url()).searchParams.get('year'),journalHash:'d'.repeat(64),entryCount:0,yearEntryCount:0,months:Array.from({length:12},(_,i)=>({period:new URL(route.request().url()).searchParams.get('year')+'-'+String(i+1).padStart(2,'0'),entryCount:0,status:'missing'})),gates:{recordedEntries:false,currentChartReviewed:false,exactCanonicalLabels:true,allMonthlyClosuresVerified:false,openingEvidenceReviewed:false,openingArithmeticMatched:false,openingBalancesCertified:false,subledgersCertified:false,accountingPoliciesApproved:false,independentAnnualApproval:false},arithmetic:null,limitations:['Synthetic annual evidence only']},
          '/api/nest/journal/cash-flow-evidence':{status:'cash_flow_classification_evidence_only',authorization:'not_authorized',period:new URL(route.request().url()).searchParams.get('period'),catalogReviewId:'ui-chart',journalHash:'c'.repeat(64),entryCount:0,openingP:0,closingP:0,netChangeP:0,classifiedNetP:0,unclassifiedP:0,ambiguousP:0,internalCount:0,ambiguousCount:0,unclassifiedCount:0,unresolvedLabels:0,coverage:'empty',totals:['operating','investing','financing'].map(category=>({category,inflowP:0,outflowP:0,netP:0})),rows:[],limitations:['Synthetic cash-flow evidence only']},
          '/api/nest/journal/statement-evidence':{status:'statement_evidence_only',authorization:'not_authorized',period:new URL(route.request().url()).searchParams.get('period'),cutoff:'2026-12-01T00:00:00Z',entryCount:0,periodEntries:0,snapshotHash:'a'.repeat(64),gates:{recordedEntries:false,currentChartReviewed:false,exactCanonicalLabels:true,periodFingerprintVerified:false,openingBalancesCertified:false,subledgersCertified:false,accountingPoliciesApproved:false,independentStatementApproval:false},unresolvedLabels:0,arithmetic:null,limitations:['Synthetic evidence only']},
          '/api/nest/journal/portfolio-reconciliation':{status:'portfolio_control_comparison_only',authorization:'not_authorized',coverage:'incomplete',asOf:'2026-12-01T10:00:00Z',journalEntryCount:1,issues:{loan_evidence_unverified:1},group:{contributionCount:1,verifiedContributions:1,payoutCount:0,verifiedPayouts:0,contributionsP:1000,payoutsP:0,groupNetP:1000,individualSavingsP:2000,combinedP:3000,recordedLiabilityP:3000,differenceP:0},loans:{recordCount:2,verifiedLoans:1,principalP:40000,interestP:2500,recordedPrincipalP:40100,differenceP:-100},limitations:['Synthetic portfolio comparison only']},
          '/api/nest/journal/source-reconciliation':{status:'scoped_source_reconciliation_only',authorization:'not_authorized',coverage:'exceptions',asOf:'2026-12-01T10:00:00Z',counts:{savings:{records:2,matched:1},transfers:{records:1,matched:1},cash:{records:1,matched:1},repayments:{records:1,matched:1}},unpostedCash:1,issueCount:1,issues:[{kind:'savings',reference:'SAV-SYNTHETIC',code:'journal_mismatch'}],issuesTruncated:false,limitations:['Synthetic scoped evidence only']},
          '/api/nest/journal/trial-balance':{status:'recorded_journal_arithmetic_only',authorization:'not_authorized',from:new URL(route.request().url()).searchParams.get('from'),to:new URL(route.request().url()).searchParams.get('to'),entryCount:1,periodEntries:1,accounts:[{account:'Synthetic cash',openingP:0,debitP:125,creditP:0,closingP:125},{account:'Synthetic wallet',openingP:0,debitP:0,creditP:125,closingP:-125}],totals:{openingDebitP:0,openingCreditP:0,debitP:125,creditP:125,closingDebitP:125,closingCreditP:125},limitations:['Synthetic arithmetic only'],mapping:{status:'candidate_mapping_only',authorization:'not_authorized',catalogVersion:'UI-FIXTURE',canonical:0,legacy:0,conflicting:0,unmapped:2,rows:[{account:'Synthetic cash',status:'unmapped',candidate:null},{account:'Synthetic wallet',status:'unmapped',candidate:null}]},classBreakdown:{status:'candidate_class_arithmetic_only',authorization:'not_authorized',coverage:'partial',groups:[{type:'unclassified',labelCount:2,openingP:0,debitP:125,creditP:125,closingP:0}],limitations:['Synthetic class arithmetic only']}},
          '/api/nest/accounting/periods':{authorization:'not_authorized',records:[{id:'period-fixture',period:'2026-11',revision:1,cutoff:'2026-12-01T00:00:00.000Z',entryCount:2,status:'draft',snapshotHash:'a'.repeat(64),preparationNote:'Synthetic period cutoff'}]},
          '/api/nest/reconciliation/journal-book':{mode:'journal_backed_statement_v1',authorization:'not_authorized',accountCode:'1030',account:'1030 Bank operating accounts',period:new URL(route.request().url()).searchParams.get('period'),journalHash:'b'.repeat(64),entryCount:0,accountPresent:false,ambiguousEntries:0,unresolvedLabels:0,book:[],bookBalance:{openingP:0,closingP:0}},
          '/api/nest/accounting/opening-balances':{scope:'supplied_opening_evidence_only',authorization:'not_authorized',records:[]},
          '/api/nest/accounting/catalog':{version:'UI-FIXTURE',status:'proposed_not_approved',authorization:'not_authorized',accounts:[account],limitations:['Synthetic account definitions only']},
          '/api/nest/accounting/catalog/reviews':[{id:'ui-catalog',version:'UI-FIXTURE',revision:1,status:'draft',matchesCurrentCatalog:true,preparationNote:'Synthetic catalog preparation',snapshot:{version:'UI-FIXTURE',accounts:[account]}}],
          '/api/nest/payroll/tier3':{status:'recorded_unverified',schemes:[{id:'ui-scheme',trusteeName:'Synthetic Trustee',schemeName:'Synthetic Voluntary Scheme',schemeReference:'UI-SCHEME'}],staff:[{id:'ui-staff',staffCode:'UI-STAFF',name:'Synthetic Staff',tier3Elections:[]}]},
          '/api/nest/susu/groups':[{id:'ui-group',name:'Synthetic payout review group',myRole:'treasurer'}],
          '/api/nest/susu/payout-drafts':[{id:'ui-payout',groupId:'ui-group',round:1,revision:1,status:'draft',amountP:200,beneficiaryId:'ui-member',preparationNote:'Synthetic payout preparation',evidence}],
          '/api/nest/susu/groups/ui-group/current-payout':{...evidence,receiptCount:2},
        }[path];
        if(data!==undefined)await route.fulfill({json:data});else await route.fulfill({status:503,json:{message:'UI fixture only'}});
      }else await route.fulfill({status:503,json:{message:'UI fixture only'}});
    });
    await page.goto('http://127.0.0.1:3333/',{waitUntil:'domcontentloaded'});
    await page.getByText('QA preview — sample accounts only.',{exact:false}).waitFor();
    assert.equal(await page.getByText(/Licensed by Bank of Ghana/).count(),0,'No unsupported licensing claim');
    await page.getByRole('combobox').click();
    await page.getByRole('option').filter({hasText:name}).click();
    await page.getByRole('button',{name:'Sign In',exact:true}).click();
    const root=page.getByTestId('portal-page'); await root.waitFor();
    await page.getByText('QA preview · Sample data only · Financial operations disabled',{exact:true}).waitFor();
    const check=async(tag)=>{
      await page.waitForTimeout(450);
      const m=await page.evaluate(()=>{const sc=document.querySelector('[data-testid="portal-scroll"]');const r=document.documentElement;const body=document.body;return {viewport:r.clientWidth,root:r.scrollWidth,body:body.scrollWidth,page:sc.clientWidth,scroll:sc.scrollWidth};});
      if(m.root>m.viewport+1||m.body>m.viewport+1||m.scroll>m.page+1) {
        const offenders=await page.evaluate(()=>Array.from(document.querySelectorAll('[data-testid="portal-page"] *')).filter(el=>{const b=el.getBoundingClientRect(); return b.width>0&&b.right>document.documentElement.clientWidth+1&&!el.closest('[data-slot="table-container"],.overflow-x-auto');}).slice(0,15).map(el=>({tag:el.tagName,classes:typeof el.className==='string'?el.className.slice(0,120):'',right:Math.round(el.getBoundingClientRect().right)})));
        failures.push(`${width} ${role} ${tag}: ${JSON.stringify(m)} offenders=${JSON.stringify(offenders)}`);
      }
      count++;
    };
    const dialog=async(title,expected)=>{
      const modal=page.getByRole('dialog').filter({has:page.getByText(title,{exact:true})}); await modal.waitFor(); if(expected)await modal.getByText(expected,{exact:false}).filter({visible:true}).first().waitFor(); await page.waitForTimeout(250);
      const b=await modal.boundingBox(); const m=await modal.evaluate(el=>({client:el.clientWidth,scroll:el.scrollWidth}));
      if(!b||b.x<7||b.x+b.width>width-7||Math.abs(b.x+b.width/2-width/2)>2||b.y<0||b.y+b.height>801||m.scroll>m.client+1) failures.push(`${width} ${title} ${JSON.stringify({b,m})}`);
      await modal.getByRole('button',{name:'Close',exact:true}).click(); await modal.waitFor({state:'hidden'});
    };
    const tested=new Set();
    const newReviewDialogs=async()=>{
      for(const [button,title,expected] of [
        ['Open accounting catalog','Accounting catalog review','Synthetic account definitions only'],
        ['Open Tier 3 registry','Voluntary pension registry','Synthetic Voluntary Scheme'],
        ['Open payout review','Funded-round payout evidence','Synthetic payout review group · Round 1'],
      ]){
        const trigger=page.getByRole('button',{name:button,exact:true});
        if(tested.has(button)||await trigger.count()!==1||!await trigger.isVisible())continue;
        await trigger.click();await dialog(title,expected);tested.add(button);count++;
      }
    };
    await check('dashboard');await newReviewDialogs();
    if(role==='admin'){
      await page.getByRole('button',{name:'Notifications',exact:true}).click();
      const drawer=page.getByRole('dialog',{name:'Notifications',exact:true});await drawer.waitFor();
      const scroll=drawer.getByTestId('notification-scroll');await scroll.waitFor();
      // Wait for the actual slide-in transition to finish before checking viewport margins.
      await drawer.evaluate(el => new Promise((resolve,reject)=>{
        const deadline=performance.now()+3000;
        const check=()=>{const transform=getComputedStyle(el).transform;const x=transform==='none'?0:new DOMMatrixReadOnly(transform).m41;
          if(Math.abs(x)<0.1)resolve();else if(performance.now()>deadline)reject(new Error('Notification drawer animation did not settle'));else requestAnimationFrame(check);};requestAnimationFrame(check);
      }));
      const geometry=await scroll.evaluate(el=>({scroll:el.scrollWidth,client:el.clientWidth,right:el.getBoundingClientRect().right,left:el.getBoundingClientRect().left,viewport:document.documentElement.clientWidth}));
      assert.ok(geometry.scroll<=geometry.client+1,'Notification content must not horizontally overflow');
      assert.ok(geometry.viewport-geometry.right>=6,`Notification drawer must leave right margin: ${JSON.stringify(geometry)}`);
      assert.ok(geometry.left>=6,`Notification drawer must leave left margin: ${JSON.stringify(geometry)}`);
      await drawer.getByRole('button',{name:'Close notifications'}).click();await drawer.waitFor({state:'hidden'});
    }

    if(['admin','accountant','compliance_officer'].includes(role)){await page.getByRole('button',{name:'Load portfolio monitoring',exact:true}).click();await page.getByText('Partial coverage — 1 excluded',{exact:true}).waitFor();await page.getByText('missing contract evidence: 1',{exact:true}).waitFor();await page.getByText('91+ days',{exact:true}).waitFor();await check('populated contractual loan aging');}

    if(role==='compliance_officer'){await page.getByRole('button',{name:'Load control review evidence',exact:true}).click();await page.getByText('Physical cash custody',{exact:true}).waitFor();await page.getByText('Regulatory workflow readiness',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Run triage',exact:true}).count(),0);await check('recorded compliance review counts');await page.getByRole('button',{name:'Refresh audit records',exact:true}).click();await check('bounded recent audit records');}
    if(role==='admin') {await page.getByRole('button',{name:'View Tema Community branch details'}).click(); await dialog('Branch Details');}
    const menu=page.getByRole('navigation',{name:'Mobile portal navigation'});
    await page.getByRole('button',{name:'Open menu'}).click();
    const labels=(await menu.getByRole('button').allTextContents()).map(t=>t.trim()).filter(t=>t!=='Help & Manual');
    // Navigate every menu item through the actual mobile drawer.
    for(let i=0;i<labels.length;i++){
      if(i>0) await page.getByRole('button',{name:'Open menu'}).click();
      await menu.getByRole('button',{name:labels[i],exact:true}).click(); await menu.waitFor({state:'hidden'});
      await check(labels[i]);await newReviewDialogs();
      if(['branch_manager','teller'].includes(role)&&await page.getByRole('button',{name:'Load custody evidence',exact:true}).count()){await page.getByRole('button',{name:'Load custody evidence',exact:true}).click();await page.getByText('No custody observations recorded for this day.',{exact:true}).waitFor();if(role==='teller'){await page.getByRole('button',{name:'Load drawer comparison',exact:true}).click();await page.getByText('unique matched opening required',{exact:true}).waitFor();await check('drawer comparison evidence');}assert.equal(await page.getByRole('button',{name:'Request Transfer',exact:true}).count(),0);await check('custody evidence only');}
      if(['branch_manager','teller'].includes(role)&&await page.getByRole('button',{name:'Load intake reconciliation',exact:true}).count()){await page.getByRole('button',{name:'Load intake reconciliation',exact:true}).click();await page.getByText('No intake counts recorded for this date.',{exact:true}).waitFor();await check('intake reconciliation evidence');}
      if(['agent','teller'].includes(role)&&await page.getByRole('button',{name:'Load cash intake records',exact:true}).count()){await page.getByRole('button',{name:'Load cash intake records',exact:true}).click();await page.getByText('COL-UI-FIXTURE',{exact:true}).waitFor();await page.getByText('Pending teller count',{exact:true}).waitFor();if(role==='teller'){await page.getByRole('button',{name:'Count cash',exact:true}).click();await page.getByLabel('Actual counted amount (₵)').fill('2.49');await page.getByLabel('Review note').fill('Synthetic mismatch');assert.equal(await page.getByRole('button',{name:'Accept count',exact:true}).isEnabled(),false);await page.getByLabel('Actual counted amount (₵)').fill('2.50');assert.equal(await page.getByRole('button',{name:'Accept count',exact:true}).isEnabled(),true);}await check('cash intake records');}
      if(role==='agent'&&labels[i]==='Customers'){
        const trigger=page.getByRole('button',{name:'Verification readiness',exact:true}).filter({visible:true}).first();
        if(await trigger.count()){await trigger.click();const modal=page.getByRole('dialog',{name:'Identity verification',exact:true});await modal.waitFor();await modal.getByText('Verification is not enabled in this release.',{exact:true}).waitFor();assert.equal(await modal.locator('input').count(),0);await modal.getByRole('button',{name:'Done',exact:true}).click();await modal.waitFor({state:'hidden'});}
      }
      if(role==='customer'&&await page.getByRole('button',{name:'Load transfer records',exact:true}).count()){await page.getByRole('button',{name:'Load transfer records',exact:true}).click();await page.getByText('No confirmed internal transfers.',{exact:true}).waitFor();await page.getByText('₵250.00',{exact:true}).waitFor();await page.getByLabel('Registered recipient phone',{exact:true}).fill('0209876543');await page.getByLabel('Amount (₵)',{exact:true}).fill('10.25');assert.equal(await page.getByRole('button',{name:'Review transfer',exact:true}).isEnabled(),false);await page.getByLabel('Registered recipient name',{exact:true}).fill('Synthetic recipient');await page.getByRole('button',{name:'Review transfer',exact:true}).click();await page.getByRole('dialog',{name:'Confirm internal transfer',exact:true}).getByText('Expected registered name: Synthetic recipient',{exact:true}).waitFor();await page.getByRole('button',{name:'Cancel',exact:true}).click();await check('internal transfer history');}
      if(role==='customer'&&await page.getByRole('tab',{name:'Individual Savings',exact:true}).count()){await page.getByRole('tab',{name:'Individual Savings',exact:true}).click();await page.getByRole('button',{name:'Load savings records',exact:true}).click();await page.getByText('₵250.00',{exact:true}).waitFor();await page.getByText('₵125.00',{exact:true}).waitFor();await page.getByText('No recorded internal savings transfers.',{exact:true}).waitFor();await check('individual savings records');}
      if(role==='customer'&&await page.getByRole('button',{name:'Load transaction records',exact:true}).count()){await page.getByRole('button',{name:'Load transaction records',exact:true}).click();await page.getByText('Synthetic recorded transfer',{exact:true}).waitFor();await page.getByRole('button',{name:'View record',exact:true}).click();await page.getByRole('dialog',{name:'Recorded transaction details',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'File dispute',exact:false}).count(),0);await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();await check('recorded transaction history');}
      if(role==='customer'&&labels[i]==='Settings'){
        await page.getByRole('tab',{name:'KYC',exact:true}).click();
        await page.getByText('Verification is not enabled in this release.',{exact:true}).waitFor();
        assert.equal(await root.locator('input[type=file]:visible').count(),0);
        await page.getByText('Do not submit real Ghana Card numbers, images, selfies or next-of-kin details in the demo.',{exact:true}).waitFor();
        await check('identity verification readiness');
        await page.getByRole('tab',{name:'Security',exact:true}).click();await page.getByRole('button',{name:'Load active sessions',exact:true}).click();await page.getByText('Current session ·', {exact:false}).waitFor();assert.equal(await page.getByRole('button',{name:'Revoke session',exact:true}).count(),1);assert.equal(await page.getByRole('switch').count(),0);await check('account session evidence');
      }
      if(role==='admin'&&/^payroll$/i.test(labels[i])){
        await page.getByRole('tab',{name:'Payslips',exact:true}).click();
        await page.getByRole('button',{name:'View Details',exact:true}).first().click();
        const modal=page.getByRole('dialog',{name:'Payslip Details'});await modal.waitFor();
        await page.evaluate(()=>{window.print=()=>{const doc=document.querySelector('.isusu-print-document');window.__printEvidence={text:doc?.textContent,active:document.body.classList.contains('isusu-print-active')};window.dispatchEvent(new Event('afterprint'));};});
        await modal.getByRole('button',{name:'Print',exact:true}).click();
        const printed=await page.evaluate(()=>window.__printEvidence);assert.ok(printed.active);assert.match(printed.text,/SAMPLE \/ QA COPY/);assert.match(printed.text,/Gross pay/);assert.match(printed.text,/Net pay/);
        assert.equal(await page.locator('.isusu-print-document').count(),0);
        const [download]=await Promise.all([page.waitForEvent('download'),modal.getByRole('button',{name:'Download PDF',exact:true}).click()]);
        assert.match(download.suggestedFilename(),/payslip-sample\.pdf$/);const file=await download.path();assert.ok(file);assert.equal(require('node:fs').readFileSync(file).subarray(0,5).toString(),'%PDF-');
        await page.keyboard.press('Escape');await modal.waitFor({state:'hidden'});
      }

      if(role==='accountant'&&await page.getByRole('button',{name:'Load period closure records'}).count()){await page.getByRole('button',{name:'Load period closure records'}).click();await page.getByText('Synthetic period cutoff',{exact:true}).waitFor();await check('period closure history');}
      if(await page.getByRole('button',{name:'Load opening balance evidence',exact:true}).count()){await page.getByRole('button',{name:'Load opening balance evidence',exact:true}).click();await page.getByText('No opening evidence recorded.',{exact:true}).waitFor();await check('opening evidence history');}
      if(role==='accountant'&&labels[i]==='Ledger'){
        assert.equal(await page.getByRole('button',{name:'Post Journal Entry',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'Reverse',exact:true}).count(),0);await page.getByText('Direct manual posting and reversals are unavailable',{exact:false}).waitFor();
        await page.getByRole('button',{name:'Check source integrity',exact:true}).click();await page.getByText('Exceptions require investigation',{exact:true}).waitFor();await page.getByText('SAV-SYNTHETIC',{exact:true}).waitFor();await check('source reconciliation exceptions');
        await page.getByRole('button',{name:'Load journal trial balance',exact:true}).click();await page.getByRole('cell',{name:/^Synthetic cash/}).waitFor();await page.getByRole('cell',{name:/^Synthetic wallet/}).waitFor();await page.getByText('Synthetic arithmetic only',{exact:true}).waitFor();await page.getByText('Proposed chart mapping coverage',{exact:true}).waitFor();await page.getByText('0 canonical · 0 legacy · 0 conflicting · 2 unmapped',{exact:true}).waitFor();await page.getByText('Review stored account labels',{exact:true}).click();assert.equal(await page.locator('details[open]').getByText('Unmapped — review required',{exact:true}).count(),2);await page.getByText('Proposed account-class movements',{exact:true}).waitFor();await page.getByText('Partial candidate coverage — unresolved amounts included.',{exact:true}).waitFor();await page.getByRole('cell',{name:'unclassified (2)',exact:true}).waitFor();await check('populated journal trial balance');await page.getByRole('cell',{name:/^Synthetic cash/}).getByRole('button',{name:'View movements'}).click();await page.getByRole('button',{name:'Load account movements'}).click();await page.getByRole('cell',{name:'JV-SYNTHETIC-1',exact:true}).waitFor();await page.getByText('Synthetic detail only',{exact:true}).waitFor();await check('populated account ledger');
        const [csv]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download arithmetic CSV',exact:true}).click()]);assert.match(csv.suggestedFilename(),/^journal-arithmetic-.*\.csv$/);const csvText=require('node:fs').readFileSync(await csv.path(),'utf8');assert.match(csvText,/NOT an approved financial statement/);assert.match(csvText,/Synthetic cash/);assert.match(csvText,/1\.25/);
      }
      if(role==='accountant'&&/reconciliation/i.test(labels[i])) {await page.getByRole('button',{name:'Load recorded book',exact:true}).click();await page.getByText('Control account absent from recorded history. Reconciliation is incomplete.',{exact:true}).waitFor();await check('recorded treasury book');await page.getByText('Manual supplied-row comparison (not recorded book evidence)',{exact:true}).click();await page.getByRole('button',{name:'Open statement comparison',exact:true}).click();const compare=page.getByRole('dialog');await compare.getByRole('button',{name:'Load synthetic example'}).click();await compare.getByRole('button',{name:'Compare evidence',exact:true}).click();await compare.getByText('1 candidate matches · 1 unresolved references',{exact:true}).waitFor();assert.equal(await compare.getByText('QA-002 · amount mismatch',{exact:false}).count(),1);await compare.getByText('Supplied arithmetic requires resolution',{exact:true}).waitFor();await dialog('Compare statement rows','Synthetic comparison only; no settlement or posting.');count++;}
      if(role==='accountant'&&/statement/i.test(labels[i])) {await page.getByRole('button',{name:'Check portfolio control accounts',exact:true}).click();await page.getByText('Incomplete portfolio evidence — investigation required',{exact:true}).waitFor();await page.getByText('Matched loans: 1/2',{exact:true}).waitFor();await check('portfolio control comparison');await page.getByRole('button',{name:'Check statement evidence',exact:true}).click();await page.getByText('Official financial statements remain unavailable.',{exact:true}).waitFor();await page.getByText('Draft statement totals withheld:',{exact:false}).waitFor();await check('statement evidence gates');await page.getByRole('button',{name:'Load cash flow evidence',exact:true}).click();await page.getByText('No recorded cash-control evidence',{exact:true}).waitFor();await check('cash flow evidence');await page.getByRole('button',{name:'Check year-end evidence',exact:true}).click();await page.getByText('Year-end certification remains unavailable.',{exact:true}).waitFor();await check('year-end evidence');assert.equal(await page.getByRole('button',{name:'Finalize',exact:true}).count(),0,'Sample statements must not be finalized');}
      if(role==='compliance_officer'&&/AML|STR|BoG/i.test(labels[i])){
        assert.equal(await page.getByRole('button',{name:/^(File STR|Submit|Mark Acknowledged|Save & Sync to BoG Portal|Export|Investigate|Escalate)$/i}).count(),0,'Sample regulatory workflows must not imply a filing or decision');
        if(/AML/i.test(labels[i])){await page.getByText('Sample AML alerts only.',{exact:false}).waitFor();const review=page.getByRole('button',{name:'Review',exact:true}).first();if(await review.count()){await review.click();await page.getByText('Illustrative case only.',{exact:false}).waitFor();assert.equal(await page.getByRole('button',{name:/^(File STR|Investigate|Escalate)$/}).count(),0);await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();}}
      }
      if(role==='admin'&&await page.getByRole('button',{name:'Load account directory',exact:true}).count()){await page.getByRole('button',{name:'Load account directory',exact:true}).click();await page.getByText('Synthetic directory member',{exact:true}).waitFor();await page.getByRole('button',{name:'View account record',exact:true}).click();await page.getByRole('dialog',{name:'Recorded account details',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:/Edit role|Suspend user|Activate user/i}).count(),0);await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();await check('recorded account directory');}
      if(role==='admin'&&labels[i]==='Settings'){
        await page.getByRole('tab',{name:'Payments',exact:true}).click();await page.getByText('Payment integration readiness',{exact:true}).waitFor();for(const label of ['Payment API ID','Payment API Key','Merchant ID / Collection Account Number','Disbursement API ID','Disbursement API Key','Disbursement Account Number'])await page.getByText(label,{exact:true}).waitFor();
        assert.equal(await page.getByRole('button',{name:/Save Credentials|Test Connection|Set as Active/}).count(),0);assert.equal(await root.locator('input[type=password]').count(),0);await page.getByRole('button',{name:'Refresh provisioning status',exact:true}).click();await page.getByText('collection · 3/3 credential slots provisioned',{exact:true}).waitFor();await page.getByText('disbursement · 1/3 credential slots provisioned',{exact:true}).waitFor();assert.equal(await page.getByText('Provider not verified · Activation disabled',{exact:true}).count(),2);await check('payment readiness');
        await page.getByRole('tab',{name:'SMS & OTP',exact:true}).click();await page.getByText('SMS and OTP integration readiness',{exact:true}).waitFor();for(const label of ['SMS Sender ID','SMS Client ID (API ID)','SMS Client Secret (API Secret / Key)'])await page.getByText(label,{exact:true}).waitFor();assert.equal(await root.locator('input[type=password]').count(),0);
        assert.equal(await page.getByRole('button',{name:/Save Credentials|Test Connection|Set as Active|Send Test/}).count(),0);await page.getByRole('button',{name:'Refresh provisioning status',exact:true}).click();await page.getByText('sms · 1/3 credential slots provisioned',{exact:true}).waitFor();await check('SMS readiness');
        await page.getByRole('tab',{name:'Security',exact:true}).click();await page.getByRole('button',{name:'Load active sessions',exact:true}).click();await page.getByText('Current session ·',{exact:false}).waitFor();assert.equal(await page.getByRole('button',{name:'Revoke session',exact:true}).count(),1);assert.equal(await page.getByRole('switch').count(),0);await check('admin session evidence');
      }
      if(role==='admin'&&labels[i]==='Agents') {await page.getByRole('button',{name:'View Profile',exact:true}).last().click(); await dialog('Agent Profile');}
    }
    if(role==='admin'||role==='accountant')for(const name of ['Open accounting catalog','Open Tier 3 registry','Open payout review'])assert.ok(tested.has(name),`${role}: ${name} not exercised`);
    if(role==='treasurer')assert.ok(tested.has('Open payout review'),'Treasurer payout review not exercised');
    console.log(`${width}px ${role}: ${labels.length} menu pages checked; ${tested.size} new review dialogs checked`); await page.close();
   }
  }
  console.log(`${count} portal view checks; ${failures.length} geometry failures`); if(failures.length) console.error(failures.join('\n')); assert.equal(failures.length,0);
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
