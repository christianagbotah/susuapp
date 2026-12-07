const assert = require('node:assert/strict');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({headless: true});
  try {
    for (const width of [320, 360, 390, 430, 768, 1280]) {
      const page = await browser.newPage({ viewport: {width, height: 800}, isMobile: width < 768, hasTouch: width < 768 });
      await page.goto('http://127.0.0.1:3333/manual', {waitUntil:'networkidle'});
      const check = async (label) => {
        const dims = await page.evaluate(() => ({viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth}));
        assert.ok(dims.document <= dims.viewport + 1 && dims.body <= dims.viewport + 1, `${width} ${label}: ${JSON.stringify(dims)}`);
        const header = page.locator('header').first();
        const title = header.getByText('iSusuPro', {exact:false}).first();
        const picker = header.getByRole('combobox');
        const open = header.getByRole('link', {name:'Open app'});
        const [a,b,c] = await Promise.all([title.boundingBox(),picker.boundingBox(),open.boundingBox()]);
        const overlap = (x,y) => x.x < y.x+y.width-1 && x.x+x.width > y.x+1 && x.y < y.y+y.height-1 && x.y+x.height > y.y+1;
        assert.ok(a && b && c && !overlap(a,b) && !overlap(a,c) && !overlap(b,c), `${width} header collision ${label}`);
      };
      await check('initial');
      await page.getByRole('combobox',{name:'Focus a role'}).click();
      await page.getByRole('option',{name:'Compliance Officer',exact:true}).click();
      await check('long role');
      await page.getByRole('tab',{name:'All roles'}).click();
      if (width < 1024) await page.getByRole('button',{name:'Open manual contents'}).click();
      await page.getByRole('navigation',{name:'Manual contents'}).getByRole('button',{name:'Susu AI — Your In-App Assistant',exact:true}).click();
      await check('AI assistant and footer');
      const footer = page.getByRole('navigation',{name:'Manual page navigation'});
      assert.equal(await footer.getByRole('button').count(),2);
      await footer.getByRole('button',{name:'Next manual page'}).click();
      await check('next page');
      await footer.getByRole('button',{name:'Previous manual page'}).click();
      await check('previous page');
      await page.getByRole('textbox',{name:'Search the user manual'}).fill('reconciliation');
      await check('search results');
      await page.close();
      console.log(`${width}px: header, role, article, footer and search pass`);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
