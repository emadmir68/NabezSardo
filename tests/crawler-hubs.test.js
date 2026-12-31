'use strict';
// Crawlers (Googlebot) and plain HTTP clients (curl) used to get 404 for the Vision Glass hubs /regions,
// /categories and /desks, because the legacy server-rendered path never knew them.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const worker=fs.readFileSync(path.join(__dirname,'../src/worker.js'),'utf8');

test('the crawler/plain-HTTP path serves the hubs from the Vision Glass renderer before the legacy 404',()=>{
  const fast=worker.slice(worker.indexOf('async function handleFastPublic('));
  const hub=fast.indexOf('pathname==="/regions"||pathname==="/categories"||pathname==="/desks"');
  assert.ok(hub>0,'hub routes are handled in handleFastPublic');
  assert.ok(hub<fast.indexOf('if(!recognized)return null;'),'before the legacy route list gives up');
  assert.match(fast.slice(hub,hub+300),/luxeEnabled\(\)\)\{\s*const hub=await handleLuxePublic\(request,url,pathname,ctx\);\s*if\(hub\)return hub;/);
});

test('the hubs render as indexable 200 HTML with their own title, canonical and links',async()=>{
  const R=await import('../src/luxe/render.mjs');
  const articles=[{id:'a1',shortCode:'abc123',title:{fa:'بارش برف در محور ساردوئیه'},deck:{fa:''},body:{fa:['هواشناسی از بارش برف خبر داد.']},category:'weather',region:'sarduiyeh',coverImage:'',gallery:[],publishedAt:'2026-12-28T10:00:00Z',status:'published'}];
  for(const [p,canonical] of [['/regions','/regions'],['/categories','/categories'],['/desks','/categories']]){
    const {html,status}=R.renderLuxe(p,new URLSearchParams(),{articles,now:new Date('2026-12-28T16:00:00Z')});
    assert.equal(status,200,p);
    assert.match(html,/<meta name="robots" content="index,follow/,p);
    assert.match(html,new RegExp('<link rel="canonical" href="https://nabzesardo\\.ir'+canonical+'"'),p);
    assert.match(html,/<title>[^<]+<\/title>/);
    assert.match(html,/href="\/(?:local|category)\//,p); // real, crawlable links to every region/desk
  }
});
