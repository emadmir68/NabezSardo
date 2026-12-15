import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const root='http://127.0.0.1:4173',out='/tmp/crystal-admin-visual';await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true});
const fixture={articles:[],citizenReports:[],contacts:[],monitor:{settings:{enabled:true,autoPublish:true,intervalMinutes:240,maxPerHour:2,maxAgeHours:6},sources:[{id:'demo',name:'منبع آزمایشی — داده تست',url:'https://example.com',enabled:true,lastSuccessAt:'2026-12-15T10:00:00Z'},{id:'demo-error',name:'منبع آزمایشی دارای خطا',url:'https://example.com',enabled:true,lastError:'HTTP 403'}],logs:[{id:'demo-log',message:'نمونه آزمایشی رد اطلاعیه',blockedReason:'obituary'}],lastRunAt:'2026-12-15T10:00:00Z',lastSuccessAt:'2026-12-15T10:00:00Z',counts:{pending:3,published:2,sourcesOn:2,sourcesError:1},lastRunResult:{ok:true,queued:3}}};
try{
for(const width of [1440,390,320]){
 const page=await browser.newPage({viewport:{width,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let authenticated=false;
 await page.route('**/api/gemini/**',route=>{const p=new URL(route.request().url()).pathname;if(p.endsWith('/admin/state'))return route.fulfill({status:authenticated?200:401,json:authenticated?fixture:{ok:false}});return route.fulfill({json:{articles:[],ok:true}});});
 await page.goto(root+'/?studio=1');await page.locator('#ca-username').waitFor();
 await page.locator('#ca-password').fill('fixture-only');await page.getByRole('button',{name:'نمایش رمز'}).click();assert.equal(await page.locator('#ca-password').getAttribute('type'),'text');
 await page.screenshot({path:out+'/login-'+width+'.png',fullPage:true});
 authenticated=true;await page.reload();await page.locator('.ca-shell').waitFor();
 if(width<=760)await page.getByRole('button',{name:'منوی مدیریت'}).click();
 await page.getByRole('button',{name:'رصد هوشمند اخبار',exact:true}).click();
 await page.getByText('منبع آزمایشی دارای خطا',{exact:true}).waitFor();await page.screenshot({path:out+'/monitor-'+width+'.png',fullPage:true});
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2);assert.equal(overflow,false,'horizontal overflow at '+width);
 if(width<=760)await page.getByRole('button',{name:'منوی مدیریت'}).click();
 await page.getByRole('button',{name:'داشبورد مدیریت',exact:true}).click();await page.screenshot({path:out+'/dashboard-'+width+'.png',fullPage:true});
 await page.getByRole('button',{name:'تغییر پوسته'}).click();await page.screenshot({path:out+'/dashboard-light-'+width+'.png',fullPage:true});
 await page.getByRole('button',{name:'خبر جدید',exact:true}).click();await page.locator('.ca-composer').waitFor();
 assert.equal(errors.length,0,JSON.stringify(errors));console.log('PASS',width,'login dashboard monitor composer themes');await page.close();
}
}finally{await browser.close();}
