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
 try {
  for (const width of [360,430]) {
   for (const [label,role,name] of roles) {
    const page=await browser.newPage({viewport:{width,height:800},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
    await page.route('**/api/nest/**',async route=>{
      if(route.request().url().endsWith('/auth/login')) await route.fulfill({json:{accessToken:'local-ui-test-only',user:{name,role,phone:'0200000000'}}});
      else await route.fulfill({status:503,json:{message:'UI fixture only'}});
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
    const dialog=async(title)=>{
      const modal=page.getByRole('dialog').filter({has:page.getByText(title,{exact:true})}); await modal.waitFor(); await page.waitForTimeout(250);
      const b=await modal.boundingBox(); const m=await modal.evaluate(el=>({client:el.clientWidth,scroll:el.scrollWidth}));
      if(!b||b.x<7||b.x+b.width>width-7||Math.abs(b.x+b.width/2-width/2)>2||b.y<0||b.y+b.height>801||m.scroll>m.client+1) failures.push(`${width} ${title} ${JSON.stringify({b,m})}`);
      await modal.getByRole('button',{name:'Close',exact:true}).click(); await modal.waitFor({state:'hidden'});
    };
    await check('dashboard');
    if(role==='admin') {await page.getByRole('button',{name:'View Tema Community branch details'}).click(); await dialog('Branch Details');}
    const menu=page.getByRole('navigation',{name:'Mobile portal navigation'});
    await page.getByRole('button',{name:'Open menu'}).click();
    const labels=(await menu.getByRole('button').allTextContents()).map(t=>t.trim()).filter(t=>t!=='Help & Manual');
    // Navigate every menu item through the actual mobile drawer.
    for(let i=0;i<labels.length;i++){
      if(i>0) await page.getByRole('button',{name:'Open menu'}).click();
      await menu.getByRole('button',{name:labels[i],exact:true}).click(); await menu.waitFor({state:'hidden'});
      await check(labels[i]);
      if(role==='accountant'&&/statement/i.test(labels[i])) {await page.getByText('Sample statement previews only.',{exact:false}).waitFor();assert.equal(await page.getByRole('button',{name:'Finalize',exact:true}).count(),0,'Sample statements must not be finalized');}
      if(role==='admin'&&labels[i]==='Agents') {await page.getByRole('button',{name:'View Profile',exact:true}).last().click(); await dialog('Agent Profile');}
    }
    console.log(`${width}px ${role}: ${labels.length} menu pages checked`); await page.close();
   }
  }
  console.log(`${count} portal view checks; ${failures.length} geometry failures`); if(failures.length) console.error(failures.join('\n')); assert.equal(failures.length,0);
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
