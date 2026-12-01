'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');

const base=String(process.env.SITE_URL||'').replace(/\/+$/,'');
if(!base)throw new Error('SITE_URL is required');
const output='/tmp/nabz-editorial-visual';
fs.mkdirSync(output,{recursive:true});

async function noOverflow(page,label){
  const metrics=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,body:document.body.scrollWidth}));
  assert.ok(metrics.scroll<=metrics.width+2,label+': horizontal document overflow '+JSON.stringify(metrics));
  assert.ok(metrics.body<=metrics.width+2,label+': horizontal body overflow '+JSON.stringify(metrics));
}
async function visit(page,url,label){
  const response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:45000});
  assert.ok(response&&response.ok(),label+': HTTP '+(response&&response.status()));
  await page.waitForTimeout(500);
  await noOverflow(page,label);
  return response;
}
async function screenshot(page,name){
  await page.screenshot({path:path.join(output,name),fullPage:true,animations:'disabled'});
}
(async()=>{
  const browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',error=>errors.push(String(error)));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});

  await visit(page,base+'/','home desktop');
  assert.equal(await page.locator('.rb-header').count(),1,'editorial header is present');
  assert.equal(await page.locator('[data-hero-carousel]').count(),1,'lead carousel is present');
  assert.equal(await page.locator('.rb-breaking').count(),1,'breaking wire is present');
  assert.equal(await page.locator('.rb-citizen-callout').count(),1,'citizen newsroom callout is present');
  assert.equal(await page.locator('[data-bookmark-toggle]').count()>0,true,'story bookmarks are present');
  await page.evaluate(()=>document.fonts.ready);
  const fonts=await page.evaluate(()=>({vazirmatn:document.fonts.check('16px Vazirmatn'),naskh:document.fonts.check('20px "Noto Naskh Arabic"')}));
  assert.ok(fonts.vazirmatn,'Vazirmatn font must load');
  assert.ok(fonts.naskh,'Noto Naskh Arabic font must load');

  const theme=page.locator('[data-theme-toggle]').first();
  await theme.click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark','theme toggle enters dark mode');
  await theme.click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'light','theme toggle returns to paper mode');

  const searchToggle=page.locator('[data-search-toggle]').first();
  await searchToggle.click();
  assert.equal(await page.locator('.rb-search').first().evaluate(el=>el.classList.contains('is-open')),true,'search disclosure opens');
  assert.equal(await page.locator('.rb-search input[name=q]').first().isVisible(),true,'search input becomes visible');

  const heroCount=await page.locator('[data-hero-slide]').count();
  if(heroCount>1){
    const pause=page.locator('[data-hero-pause]').first();
    await pause.click();
    assert.equal(await pause.getAttribute('aria-pressed'),'true','hero autoplay pauses');
    const before=await page.locator('[data-hero-counter]').textContent();
    await page.locator('[data-hero-next]').click();
    const after=await page.locator('[data-hero-counter]').textContent();
    assert.notEqual(after,before,'next hero control changes slide');
  }
  await screenshot(page,'home-desktop.png');

  const bookmark=page.locator('[data-bookmark-toggle]').first();
  const bookmarkId=await bookmark.getAttribute('data-bookmark-id');
  if(bookmarkId){
    await bookmark.click();
    assert.equal(await bookmark.getAttribute('aria-pressed'),'true','bookmark can be saved');
    await visit(page,base+'/saved','saved stories');
    assert.equal(await page.locator('[data-saved-page]').count(),1,'saved page is rendered');
    assert.equal(await page.locator('[data-story-card]:visible').count()>0,true,'saved page filters to saved stories');
  }

  for(const [route,selector,label] of [
    ['/all-news','.rb-news-grid','archive'],
    ['/regions','.rb-region-directory','regional directory'],
    ['/desks','.rb-desk-directory','topic directory'],
    ['/saved','[data-saved-page]','saved page']
  ]){
    await visit(page,base+route,label);
    assert.equal(await page.locator(selector).count(),1,label+' content is present');
  }

  await page.setViewportSize({width:1440,height:1000});
  await visit(page,base+'/','home for article link');
  const articleHref=await page.locator('a[href^="/news/"]').first().getAttribute('href');
  assert.ok(articleHref,'homepage exposes a story link');
  await visit(page,base+articleHref,'article desktop');
  assert.equal(await page.locator('[data-article-root]').count(),1,'article root is present');
  assert.equal(await page.locator('.rb-article-prose').count(),1,'article body is present');
  const prose=page.locator('.rb-article-prose');
  const beforeSize=await prose.evaluate(el=>getComputedStyle(el).fontSize);
  await page.locator('[data-font-size="up"]').click();
  const afterSize=await prose.evaluate(el=>getComputedStyle(el).fontSize);
  assert.notEqual(afterSize,beforeSize,'reader font-size control works');
  await screenshot(page,'article-desktop.png');

  await visit(page,base+'/__preview/admin','admin dashboard');
  assert.equal(await page.locator('.rb-admin-layout').count(),1,'new admin layout is present');
  assert.equal(await page.locator('#media [data-media-library]').count(),1,'media library section is present');
  assert.equal(await page.locator('#monitor').count(),1,'news monitoring section is present');
  assert.equal(await page.getByText('جایگاه تبلیغ',{exact:false}).count(),0,'ad placement UI is absent');
  await screenshot(page,'admin-desktop.png');

  await visit(page,base+'/__preview/admin/editor','admin article editor');
  assert.equal(await page.locator('[data-rebirth-editor]').count(),1,'article editor is present');
  await visit(page,base+'/__preview/admin/share-kit','share kit');
  assert.equal(await page.locator('[data-share-kit-story]').count(),1,'share kit is present');

  await page.setViewportSize({width:390,height:844});
  await visit(page,base+'/','home mobile');
  const menu=page.locator('[data-menu-toggle]').first();
  await menu.click();
  assert.equal(await page.locator('[data-main-nav]').evaluate(el=>el.classList.contains('is-open')),true,'mobile navigation opens');
  await screenshot(page,'home-mobile.png');
  await visit(page,base+articleHref,'article mobile');
  await screenshot(page,'article-mobile.png');
  await visit(page,base+'/__preview/admin','admin mobile');
  await screenshot(page,'admin-mobile.png');

  assert.deepEqual(errors,[],'browser console/page errors: '+errors.join(' | '));
  await browser.close();
  process.stdout.write('Editorial visual audit passed: desktop/mobile layout, fonts, navigation, carousel, bookmarks, article controls and newsroom dashboard.\n');
})().catch(error=>{console.error(error);process.exit(1);});
