import fs from "node:fs";
import path from "node:path";
import { Buffer } from "node:buffer";
import { handleAsNodeRequest } from "cloudflare:node";
import http from "node:http";
import { env } from "cloudflare:workers";
import articleTools from "../lib/article-tools.js";
import store from "../lib/store.js";
import geminiBridge from "../lib/gemini-bridge.js";
import { makeEdition, editionMarkup, boundedEdition } from "./front-edition.mjs";
import views from "../lib/views-v2.js";
import { ensureSmartCover, isFallbackSourceImage } from "./smart-cover.js";
import { cleanMonitoredImage, cleanMonitoredVideo } from "./monitored-media-cleaner.js";
import { Resvg, initWasm } from "@resvg/resvg-wasm";
import resvgModule from "@resvg/resvg-wasm/index_bg.wasm";
import social from "../lib/social.js";
import publishing from "../lib/publishing-state.js";
import newsMonitor from "../lib/news-monitor.js";
import { generateOne, publishedArt, withArt } from "./editorial-generator.mjs";
import { renderLuxe, errorLuxe, searchQueryOf } from "./luxe/render.mjs";
import { leanScanStep, leanAutoPublishProbe, leanIntakeTick } from "./intake-lean.mjs";
import { countingD1, readBudget, budgetMark, budgetSince, d1Limited, isD1LimitError, noteD1Error, stampOf, docStats, scheduledDueFrom, rememberSignal, signalKnownEmpty, slotIndex } from "./read-budget.mjs";
import { refreshPublicIndex, loadPublicIndex, loadPublicArticle, storyGoneStatus, searchPublicIds, fullArticlesJson, readDerivedRow, resetPublicIndexMemo, lastPublicIndex, KEYS as PUBLIC_INDEX_KEYS } from "./public-index.mjs";
// Every D1 statement goes through one counting wrapper (src/read-budget.mjs): rows read/written per invocation
// are logged as "d1-budget" lines so the daily row-read use can be estimated, and the daily-limit error is seen.
let countedRawDb=null,countedDb=null;
function D1(){
  const raw=env.DB;
  if(!raw)return raw;
  if(raw!==countedRawDb){countedRawDb=raw;countedDb=countingD1(raw);}
  return countedDb;
}
function logBudget(label,mark,extra){
  const d=budgetSince(mark);
  if(!d.queries&&!extra)return d;
  console.log("d1-budget",JSON.stringify({at:label,q:d.queries,read:d.rowsRead,written:d.rowsWritten,ms:d.ms,isolateRead:readBudget.rowsRead,limited:d1Limited()||undefined,...(extra||{})}));
  return d;
}
let stateSerial=Promise.resolve();
function withLocalState(fn){
  const work=stateSerial.then(fn,fn);
  stateSerial=work.catch(()=>{});
  return work;
}
const uploadedMediaHashes=new Map();
const uploadedMediaSignatures=new Map();
let rasterReady;
let coverFontReady;

const PORT = 3000;
const EXPECTED_BACKUP_SHA256 = "b93b59e5a9dde845a2f4ae50674b44ea7f6e8d84ee42013f7593adfddb5f4619";
const SYNC_TOKEN_SHA256 = "7959554b9a3f35cb94b38c33827254d4c36eb7a94c6f03690a2b201711513c63";
let appReady = false;

function isPrimary() {
  return String(env.CLOUDFLARE_PRIMARY || "") === "1";
}

function automaticDistributionEnabled() {
  return String(env.AUTO_DISTRIBUTION_ENABLED || "") === "1";
}

function legacyShortArticleCodeWorker(value=""){
  const input=String(value||"").trim();
  let a=0x811c9dc5>>>0,b=0x9e3779b9>>>0;
  for(let i=0;i<input.length;i++){
    const c=input.charCodeAt(i);
    a=Math.imul((a^c)>>>0,0x01000193)>>>0;
    b=Math.imul((b^(c+((i+1)*131)))>>>0,0x85ebca6b)>>>0;
  }
  return (a.toString(36).padStart(7,"0")+b.toString(36).padStart(7,"0")).slice(0,12);
}
function previousShortArticleCodeWorker(value=""){
  const input=String(value||"").trim();
  const hex=input.replace(/-/g,"").toLowerCase();
  if(/^[0-9a-f]{32}$/.test(hex)){
    return Buffer.from(hex,"hex").toString("base64")
      .replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  }
  return legacyShortArticleCodeWorker(input);
}
function shortArticleCodeWorker(value=""){
  const input=String(value||"").trim();
  const hex=input.replace(/-/g,"").toLowerCase();
  if(/^[0-9a-f]{32}$/.test(hex)){
    return BigInt("0x"+hex).toString(36).padStart(25,"0");
  }
  return legacyShortArticleCodeWorker(input);
}

async function ensureRasterSocialImage(article){
  if(!article||!/\.svg(?:\?|$)/i.test(String(article.image||"")))return false;
  const name=path.basename(new URL(article.image,"https://nabzesardo.ir").pathname);
  const socialName=name.replace(/\.svg$/i,"-social.png");
  if(!(await getMedia(socialName))){
    let source=await getMedia(name);
    if(!source){
      const assetRes=await env.ASSETS.fetch(new Request("https://nabzesardo.ir/"+encodeURIComponent(name)));
      if(assetRes.ok)source=Buffer.from(await assetRes.arrayBuffer());
    }
    if(!source)throw new Error("social-preview-source-missing");
    rasterReady ||= initWasm(resvgModule);await rasterReady;
    coverFontReady ||= (async()=>{
      const response=await env.ASSETS.fetch(new Request("https://nabzesardo.ir/fonts/DejaVuSans.ttf"));
      if(!response.ok)throw new Error("cover-font-missing");
      return new Uint8Array(await response.arrayBuffer());
    })();
    const font=await coverFontReady;
    const png=Buffer.from(new Resvg(source.data||source,{fitTo:{mode:"width",value:1200},font:{fontBuffers:[font]}}).render().asPng());
    await putMedia(socialName,png,"image/png");
  }
  const next="/uploads/"+socialName;
  if(article.socialImage===next)return false;
  article.socialImage=next;
  return true;
}

async function ensureSocialPreviewForPath(pathname){
  if(!/^\/(?:n|news)\//.test(String(pathname||"")))return;
  const db=safeJson(await getState("db"),null);
  if(!db||!Array.isArray(db.articles))return;
  let article=null;
  if(pathname.startsWith("/news/")){
    let key="";
    try{key=decodeURIComponent(pathname.slice("/news/".length));}catch{key=pathname.slice("/news/".length);}
    article=db.articles.find(x=>x.status==="published"&&(x.slug===key||shortArticleCodeWorker(x.id)===key||previousShortArticleCodeWorker(x.id)===key||legacyShortArticleCodeWorker(x.id)===key))||null;
  }else{
    const key=pathname.slice("/n/".length).replace(/\/+$/,"");
    article=db.articles.find(x=>x.status==="published"&&(String(x.id)===key||shortArticleCodeWorker(x.id)===key||previousShortArticleCodeWorker(x.id)===key||legacyShortArticleCodeWorker(x.id)===key))||null;
  }
  if(!article)return;
  try{
    const beforeArticle=structuredClone(article);
    if(await ensureRasterSocialImage(article)){
      await publishing.commitChanges(D1(),{articles:[beforeArticle]},{articles:[article]});
      try{await invalidateFastArticleCache();}catch{} resetPublicDbCache();
    }
  }catch(err){
    console.error("social-preview-raster",article.id,String(err?.message||err));
  }
}

async function runtimeAuth() {
  const raw = await getState("admin_auth");
  const auth = safeJson(raw, null);
  if (!auth || auth.version !== 1 || !auth.user || !auth.salt || !auth.verifier) return null;
  return auth;
}

async function constantTimeTextEqual(a, b) {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(String(a || ""))),
    crypto.subtle.digest("SHA-256", enc.encode(String(b || "")))
  ]);
  const aa = new Uint8Array(ha), bb = new Uint8Array(hb);
  if (aa.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < aa.length; i++) diff |= aa[i] ^ bb[i];
  return diff === 0;
}

async function verifyRuntimePassword(user, password) {
  const runtime = await decryptRuntimeSecrets();
  const expectedUser = String(runtime.ADMIN_USER || "");
  const expectedPass = String(runtime.ADMIN_PASS || "");
  if (!expectedUser || !expectedPass) return false;
  if (!(await constantTimeTextEqual(user, expectedUser))) return false;
  return constantTimeTextEqual(password, expectedPass);
}

function base64Bytes(value = "") {
  const bin = atob(String(value));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function pemPkcs8Bytes(pem = "") {
  const b64 = String(pem).replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s+/g, "");
  return base64Bytes(b64);
}

async function decryptRuntimeSecrets() {
  const raw = await getState("runtime_secrets");
  const envelope = safeJson(raw, null);
  const privatePem = String(env.RUNTIME_PRIVATE_KEY || "");
  if (!envelope || envelope.version !== 1 || !privatePem) return {};
  try {
    const privateKey = await crypto.subtle.importKey(
      "pkcs8",
      pemPkcs8Bytes(privatePem),
      { name: "RSA-OAEP", hash: "SHA-256" },
      false,
      ["decrypt"]
    );
    const aesRaw = await crypto.subtle.decrypt(
      { name: "RSA-OAEP" },
      privateKey,
      base64Bytes(envelope.wrappedKey)
    );
    const aesKey = await crypto.subtle.importKey("raw", aesRaw, { name: "AES-GCM" }, false, ["decrypt"]);
    const data = base64Bytes(envelope.data);
    const tag = base64Bytes(envelope.tag);
    const combined = new Uint8Array(data.length + tag.length);
    combined.set(data, 0);
    combined.set(tag, data.length);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64Bytes(envelope.iv), tagLength: 128 },
      aesKey,
      combined
    );
    return safeJson(new TextDecoder().decode(plain), {}) || {};
  } catch (err) {
    console.error("runtime-secrets-decrypt", String(err?.message || err));
    return {};
  }
}

async function applyRuntimeEnv() {
  if (env.CLOUDFLARE_PRIMARY !== undefined) process.env.CLOUDFLARE_PRIMARY = String(env.CLOUDFLARE_PRIMARY);
  if (env.PREVIEW_READONLY !== undefined) process.env.PREVIEW_READONLY = String(env.PREVIEW_READONLY);
  if (env.PUBLIC_BASE_URL !== undefined) process.env.PUBLIC_BASE_URL = String(env.PUBLIC_BASE_URL);
  if (env.CLOUDFLARE_ASSET_VERSION !== undefined) process.env.CLOUDFLARE_ASSET_VERSION = String(env.CLOUDFLARE_ASSET_VERSION);
  const auth = await runtimeAuth();
  if (!auth) return false;
  process.env.ADMIN_USER = String(auth.user);
  process.env.ADMIN_PASS = String(auth.verifier);
  process.env.SESSION_SECRET = await sha256Hex(new TextEncoder().encode("nabzesardo-cf-session|" + String(auth.verifier)));
  const runtime = await decryptRuntimeSecrets();
  for (const [key, value] of Object.entries(runtime || {})) {
    if (key === "ADMIN_USER" || key === "ADMIN_PASS" || key === "SESSION_SECRET") continue;
    if (value !== undefined && value !== null && String(value).length) process.env[key] = String(value);
  }
  if (env.GOOGLE_SITE_VERIFICATION) process.env.GOOGLE_SITE_VERIFICATION = String(env.GOOGLE_SITE_VERIFICATION);
  return true;
}

async function ensureAppServer() {
  if (appReady) return;
  const authReady = await applyRuntimeEnv();
  if (isPrimary() && !authReady) throw new Error("cloudflare-admin-auth-not-ready");
  const originalListen = http.Server.prototype.listen;
  const originalSetTimeout = globalThis.setTimeout;
  const originalSetInterval = globalThis.setInterval;
  http.Server.prototype.listen = function(...args) {
    if (typeof args[1] === "string") {
      const callback = typeof args[2] === "function" ? args[2] : (typeof args[1] === "function" ? args[1] : undefined);
      return callback ? originalListen.call(this, args[0], callback) : originalListen.call(this, args[0]);
    }
    return originalListen.apply(this, args);
  };
  globalThis.setTimeout = () => 0;
  globalThis.setInterval = () => 0;
  try {
    articleTools.cleanMonitoredImage = async ({file,sourceUrl,sourceId}={}) => cleanMonitoredImage({file,ai:env.AI,sourceUrl,sourceId});
    articleTools.cleanMonitoredVideo = async ({file,sourceUrl,sourceId}={}) => cleanMonitoredVideo({file,ai:env.AI,sourceUrl,sourceId});
    articleTools.dispatchAndPersist = async (articleId,options={}) => {
      const db=store.load(),a=db.articles.find(x=>x.id===articleId);
      if(!a||a.status!=="published")return;
      a.shareKit=social.sharePackage(a);
      const manual=options.manual===true;
      if(!automaticDistributionEnabled()&&!manual){
        a.distributionAutoPausedAt=new Date().toISOString();
        store.save(db);
        return;
      }
      a.distributionRequest=options.retry&&a.distributionRequest?crypto.randomUUID():(a.distributionRequest||a.id+":initial");
      if(manual)a.distributionManualRequest=a.distributionRequest;
      store.save(db);
    };
    await import("../app.js");
    appReady = true;
  } finally {
    http.Server.prototype.listen = originalListen;
    globalThis.setTimeout = originalSetTimeout;
    globalThis.setInterval = originalSetInterval;
  }
}

const DATA_DIR = process.env.DATA_DIR || "/tmp/nabzesardo";
const DB_FILE = path.join(DATA_DIR, "db.json");
const ANALYTICS_FILE = path.join(DATA_DIR, "analytics.json");
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
const BACKUP_DIR = path.join(DATA_DIR, "backups");
const BACKUP_MANIFEST_FILE = path.join(DATA_DIR, "backups-manifest.json");

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

let schemaEnsured = false;
async function ensureSchema() {
  if (schemaEnsured) return;
  await D1().batch([
    D1().prepare("CREATE TABLE IF NOT EXISTS app_state (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')))"),
    D1().prepare("CREATE TABLE IF NOT EXISTS media_meta (name TEXT PRIMARY KEY, content_type TEXT NOT NULL, size INTEGER NOT NULL, chunk_count INTEGER NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')))"),
    D1().prepare("CREATE TABLE IF NOT EXISTS media_chunks (name TEXT NOT NULL, chunk_index INTEGER NOT NULL, chunk_data TEXT NOT NULL, PRIMARY KEY(name, chunk_index))")
  ]);
  schemaEnsured = true;
}

async function getState(key) {
  await ensureSchema();
  const row = await D1().prepare("SELECT value FROM app_state WHERE key = ? LIMIT 1")
    .bind(key)
    .first();
  return row && typeof row.value === "string" ? row.value : null;
}

async function putState(key, value) {
  await ensureSchema();
  await D1().prepare(
    "INSERT INTO app_state(key,value,updated_at) VALUES(?,?,datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at"
  ).bind(key, value).run();
}

function html(body, status = 200) {
  const headers = {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "x-frame-options": "SAMEORIGIN"
  };
  if (!isPrimary() && String(env.PREVIEW_READONLY || "") === "1") {
    headers["x-robots-tag"] = "noindex, nofollow, noarchive";
  }
  return new Response(body, { status, headers });
}

async function loadDbObject() {
  const text = await getState("db");
  const db=safeJson(text, { settings: {}, categories: [], articles: [], contacts: [], citizens: [] });
  return store.normalizeEditorialDb(db);
}

let trafficSchemaEnsured=false;
async function ensureTrafficSchema(){
  if(trafficSchemaEnsured)return;
  await D1().batch([
    D1().prepare("CREATE TABLE IF NOT EXISTS traffic_daily(day TEXT PRIMARY KEY,page_views INTEGER NOT NULL DEFAULT 0,google_entrances INTEGER NOT NULL DEFAULT 0,external_entrances INTEGER NOT NULL DEFAULT 0,direct_entrances INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL)"),
    D1().prepare("CREATE TABLE IF NOT EXISTS traffic_paths(day TEXT NOT NULL,path TEXT NOT NULL,views INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(day,path))"),
    D1().prepare("CREATE TABLE IF NOT EXISTS traffic_sources(day TEXT NOT NULL,source TEXT NOT NULL,views INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(day,source))"),
    D1().prepare("CREATE TABLE IF NOT EXISTS traffic_visitors(day TEXT NOT NULL,visitor_hash TEXT NOT NULL,PRIMARY KEY(day,visitor_hash))"),
    D1().prepare("CREATE TABLE IF NOT EXISTS article_view_counts(article_id TEXT PRIMARY KEY,views INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL)")
  ]);
  trafficSchemaEnsured=true;
}
function tehranDayFast(date=new Date()){
  try{
    const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Tehran",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
    const p=Object.fromEntries(parts.filter(x=>x.type!=="literal").map(x=>[x.type,x.value]));
    return p.year+"-"+p.month+"-"+p.day;
  }catch{return date.toISOString().slice(0,10);}
}
function fastTrackablePath(p=""){
  return /^\/$|^\/all-news$|^\/search$|^\/about$|^\/contact$|^\/send-news$|^\/news\/|^\/n\/|^\/category\/|^\/local\//.test(String(p||""));
}
function socialPreviewBot(ua=""){
  return /(telegrambot|whatsapp|facebookexternalhit|twitterbot|discordbot|bingpreview|skypeuripreview|snapchat|viber|vkshare)/i.test(String(ua||""));
}
function fastBot(ua=""){
  return /(bot|crawl|spider|slurp|bingpreview|facebookexternalhit|telegrambot|discordbot|preview|headless|lighthouse|pagespeed|uptime|monitor|cloudflare-sync)/i.test(String(ua||""));
}
function requiresSeoHtml(ua=""){
  // Real users and automated browsers must see the same premium React visual.
  // Search and social crawlers still receive the legacy server-rendered HTML
  // until the Gemini app provides equivalent per-article server-side metadata.
  // "Cubot" is a phone brand, not a crawler.
  return /(bot|crawl|spider|slurp|bingpreview|facebookexternalhit|telegrambot|discordbot|preview|lighthouse|pagespeed|uptime|monitor|cloudflare-sync)/i.test(String(ua||"").replace(/cubot/ig,"phone"));
}
// A real browser user agent (Safari/iPhone, Chrome, Firefox, in-app web views). Some iOS navigations and in-app
// browsers send "Accept: */*" (or no Accept) instead of text/html; they are still readers, not crawlers.
function realBrowserUa(ua=""){
  const s=String(ua||"");
  return /^Mozilla\/5\.0 \(/.test(s)&&/(?:AppleWebKit|Gecko\/|Firefox\/|Chrome\/|CriOS|FxiOS|Safari\/|Mobile\/)/.test(s)&&!requiresSeoHtml(s);
}
function wantsReaderHtml(request){
  const accept=String(request.headers.get("accept")||"");
  const ua=String(request.headers.get("user-agent")||"");
  if(requiresSeoHtml(ua))return false;
  if(accept.includes("text/html"))return true;
  return realBrowserUa(ua)&&(!accept||/(?:^|,)\s*\*\/\*/.test(accept));
}
async function fastVisitorHash(request){
  const ua=String(request.headers.get("user-agent")||"");
  const ip=String(request.headers.get("cf-connecting-ip")||request.headers.get("x-forwarded-for")||"").split(",")[0].trim();
  const bytes=new TextEncoder().encode(ip+"|"+ua+"|nabez-fast-analytics-v1");
  return sha256Hex(bytes).then(x=>x.slice(0,24));
}
async function recordFastVisit(request,pathname,articleId=""){
  if(request.method!=="GET"||!fastTrackablePath(pathname))return;
  const ua=String(request.headers.get("user-agent")||"");
  if(!ua||fastBot(ua))return;
  await ensureTrafficSchema();
  const day=tehranDayFast(),stamp=new Date().toISOString();
  const url=new URL(request.url);
  const ref=String(request.headers.get("referer")||"");
  let host="";try{host=ref?new URL(ref).hostname.toLowerCase().replace(/^www\./,""):"";}catch{}
  const utm=String(url.searchParams.get("utm_source")||"").toLowerCase().replace(/[^a-z0-9_-]/g,"").slice(0,40);
  const internal=!host||host==="nabzesardo.ir"||host.endsWith(".nabzesardo.ir");
  const google=host&&/(^|\.)google\.[a-z.]+$/i.test(host)?1:0;
  const direct=!host?1:0;
  const external=host&&!internal?1:0;
  const statements=[
    D1().prepare("INSERT INTO traffic_daily(day,page_views,google_entrances,external_entrances,direct_entrances,updated_at) VALUES(?,1,?,?,?,?) ON CONFLICT(day) DO UPDATE SET page_views=page_views+1,google_entrances=google_entrances+excluded.google_entrances,external_entrances=external_entrances+excluded.external_entrances,direct_entrances=direct_entrances+excluded.direct_entrances,updated_at=excluded.updated_at").bind(day,google,external,direct,stamp),
    D1().prepare("INSERT INTO traffic_paths(day,path,views) VALUES(?,?,1) ON CONFLICT(day,path) DO UPDATE SET views=views+1").bind(day,String(pathname).slice(0,700)),
    D1().prepare("INSERT OR IGNORE INTO traffic_visitors(day,visitor_hash) VALUES(?,?)").bind(day,await fastVisitorHash(request))
  ];
  if(utm)statements.push(D1().prepare("INSERT INTO traffic_sources(day,source,views) VALUES(?,?,1) ON CONFLICT(day,source) DO UPDATE SET views=views+1").bind(day,utm));
  if(articleId)statements.push(D1().prepare("INSERT INTO article_view_counts(article_id,views,updated_at) VALUES(?,1,?) ON CONFLICT(article_id) DO UPDATE SET views=views+1,updated_at=excluded.updated_at").bind(articleId,stamp));
  await D1().batch(statements);
}

// The admin dashboard's traffic card scans a week of traffic_visitors rows (one per visitor per day); every
// /admin load re-ran it. One copy per isolate for 2 minutes keeps the numbers current enough for the dashboard.
const TRAFFIC_SNAPSHOT_TTL_MS=120000;
let trafficSnapshotMemo={at:0,value:null,promise:null};
async function trafficSnapshotFast(){
  const now=Date.now();
  if(trafficSnapshotMemo.value&&now-trafficSnapshotMemo.at<TRAFFIC_SNAPSHOT_TTL_MS)return trafficSnapshotMemo.value;
  if(trafficSnapshotMemo.promise)return trafficSnapshotMemo.promise;
  const promise=trafficSnapshotRead().then(value=>{trafficSnapshotMemo={at:Date.now(),value,promise:null};return value;},err=>{trafficSnapshotMemo={...trafficSnapshotMemo,promise:null};throw err;});
  trafficSnapshotMemo={...trafficSnapshotMemo,promise};
  return promise;
}
async function trafficSnapshotRead(){
  await ensureTrafficSchema();
  const today=tehranDayFast();
  const keys=[];
  for(let i=6;i>=0;i--)keys.push(tehranDayFast(new Date(Date.now()-i*86400000)));
  const since=keys[0];
  const [dailyRows,visitorRows,pathRows,sourceRows,totalRow,legacyText]=await Promise.all([
    D1().prepare("SELECT day,page_views,google_entrances,external_entrances,direct_entrances,updated_at FROM traffic_daily WHERE day>=? ORDER BY day").bind(since).all(),
    D1().prepare("SELECT day,COUNT(*) AS visitors FROM traffic_visitors WHERE day>=? GROUP BY day").bind(since).all(),
    D1().prepare("SELECT path,views FROM traffic_paths WHERE day=? ORDER BY views DESC LIMIT 12").bind(today).all(),
    D1().prepare("SELECT source,views FROM traffic_sources WHERE day=? ORDER BY views DESC").bind(today).all(),
    D1().prepare("SELECT COALESCE(SUM(page_views),0) AS total,MIN(day) AS started,MAX(updated_at) AS updated FROM traffic_daily").first(),
    getState("analytics")
  ]);
  const legacy=safeJson(legacyText,{})||{};
  const legacyDays=legacy.days&&typeof legacy.days==="object"?legacy.days:{};
  const dailyMap=new Map((dailyRows.results||[]).map(x=>[String(x.day),x]));
  const visitorMap=new Map((visitorRows.results||[]).map(x=>[String(x.day),Number(x.visitors||0)]));
  const days=keys.map(day=>{
    const row=dailyMap.get(day)||{};
    const old=legacyDays[day]||{};
    return {
      date:day,
      pageViews:Number(old.pageViews||0)+Number(row.page_views||0),
      visitors:Object.keys(old.visitors||{}).length+Number(visitorMap.get(day)||0),
      googleEntrances:Number(old.googleEntrances||0)+Number(row.google_entrances||0)
    };
  });
  const oldToday=legacyDays[today]||{};
  const newToday=dailyMap.get(today)||{};
  const sourceMap={...(oldToday.sources||{})};
  for(const row of sourceRows.results||[])sourceMap[row.source]=Number(sourceMap[row.source]||0)+Number(row.views||0);
  const pathMap=new Map(Object.entries(oldToday.paths||{}).map(([path,views])=>[path,Number(views||0)]));
  for(const row of pathRows.results||[])pathMap.set(String(row.path),Number(pathMap.get(String(row.path))||0)+Number(row.views||0));
  const topPaths=[...pathMap.entries()].map(([path,views])=>({path,views})).sort((a,b)=>b.views-a.views).slice(0,8);
  const todaySummary={
    pageViews:Number(oldToday.pageViews||0)+Number(newToday.page_views||0),
    visitors:Object.keys(oldToday.visitors||{}).length+Number(visitorMap.get(today)||0),
    googleEntrances:Number(oldToday.googleEntrances||0)+Number(newToday.google_entrances||0),
    externalEntrances:Number(oldToday.externalEntrances||0)+Number(newToday.external_entrances||0),
    directEntrances:Number(oldToday.directEntrances||0)+Number(newToday.direct_entrances||0),
    sources:sourceMap
  };
  return {
    totalPageViews:Number(legacy.allTimePageViews||0)+Number(totalRow?.total||0),
    startedAt:legacy.startedAt||(totalRow?.started?String(totalRow.started)+"T00:00:00Z":new Date().toISOString()),
    updatedAt:totalRow?.updated||legacy.updatedAt||new Date().toISOString(),
    todayKey:today,
    today:todaySummary,
    sevenDays:{
      pageViews:days.reduce((s,x)=>s+x.pageViews,0),
      visitors:days.reduce((s,x)=>s+x.visitors,0),
      googleEntrances:days.reduce((s,x)=>s+x.googleEntrances,0)
    },
    days,
    topPaths
  };
}

// Same three numbers /api/live-stats always returned (legacy analytics + D1 traffic_daily), from ~one row per
// day of traffic_daily instead of the admin snapshot's five queries.
const LIVE_STATS_TTL_MS=60000;
async function liveStatsFast(){
  await ensureTrafficSchema();
  const today=tehranDayFast();
  const [row,legacyText]=await Promise.all([
    D1().prepare("SELECT COALESCE(SUM(page_views),0) AS total,MAX(updated_at) AS updated,COALESCE(SUM(CASE WHEN day=? THEN page_views ELSE 0 END),0) AS today FROM traffic_daily").bind(today).first(),
    getState("analytics")
  ]);
  const legacy=safeJson(legacyText,{})||{};
  const oldToday=(legacy.days&&typeof legacy.days==="object"&&legacy.days[today])||{};
  return {
    totalPageViews:Number(legacy.allTimePageViews||0)+Number(row?.total||0),
    todayPageViews:Number(oldToday.pageViews||0)+Number(row?.today||0),
    updatedAt:row?.updated||legacy.updatedAt||new Date().toISOString()
  };
}

const PUBLIC_DB_CACHE_TTL_MS=60000;
let publicDbCache={at:0,db:null,publishedList:null,articleByKey:null,summaryJson:null,fullJson:null,followupsJson:null,configJson:null};
function resetPublicDbCache(){
  publicDbCache={at:0,db:null,publishedList:null,articleByKey:null,summaryJson:null,fullJson:null,followupsJson:null,configJson:null};
}
async function getPublicSnapshot(){
  const nowMs=Date.now();
  if(publicDbCache.db&&nowMs-publicDbCache.at<PUBLIC_DB_CACHE_TTL_MS)return publicDbCache;
  const [text,viewRows,artNames]=await Promise.all([
    getState("db"),
    ensureTrafficSchema().then(()=>D1().prepare("SELECT article_id,views FROM article_view_counts").all()),
    publishedArt(D1()).catch(()=>new Set())
  ]);
  const db=store.normalizeEditorialDb(safeJson(text,{settings:{},categories:[],articles:[],contacts:[],citizens:[]}));
  const counts=new Map((viewRows.results||[]).map(x=>[String(x.article_id),Number(x.views||0)]));
  for(const a of db.articles||[])a.views=Number(a.views||0)+Number(counts.get(String(a.id))||0);
  const publishedList=store.published(db);
  const articleByKey=new Map();
  for(const a of publishedList){
    if(a.slug)articleByKey.set(String(a.slug),a);
    if(a.id){
      articleByKey.set(String(a.id),a);
      const code=geminiBridge.compactStoryCode(a.id);
      if(code)articleByKey.set(String(code),a);
    }
  }
  publicDbCache={
    at:Date.now(),
    db,
    publishedList,
    artNames,
    articleByKey,
    summaryJson:null,
    fullJson:null,
    followupsJson:null,
    configJson:null
  };
  return publicDbCache;
}
async function loadPublicDbFast(){
  const snap=await getPublicSnapshot();
  return snap.db;
}
function getCachedSummaryJson(snap){
  if(!snap.summaryJson){
    snap.summaryJson=JSON.stringify({
      ok:true,
      articles:snap.publishedList.map(a=>withArt(geminiBridge.mapArticle(a,{summary:true}),snap.artNames)),
      source:"cloudflare-d1"
    });
  }
  return snap.summaryJson;
}
// Use the same versioned 30s cache and invalidation as the public API.
async function frontEdition(ctx) {
  const key='/api/gemini/articles?summary=1';
  const hit=await fastGeminiApiGet(key);
  let payload;
  if (hit) {
    payload=await hit.text();
  } else {
    payload=getCachedSummaryJson(await getPublicSnapshot());
    if (ctx) ctx.waitUntil(fastGeminiApiPut(key,payload,{'x-nabzesardo-editorial':'verified-live-d1'}));
  }
  return editionMarkup(makeEdition(JSON.parse(payload).articles));
}

function getCachedFullArticlesJson(snap){
  if(!snap.fullJson){
    snap.fullJson=JSON.stringify({
      ok:true,
      articles:snap.publishedList.map(a=>withArt(geminiBridge.mapArticle(a,{summary:false}),snap.artNames)),
      source:"cloudflare-d1"
    });
  }
  return snap.fullJson;
}
function getCachedFollowupsJson(snap){
  if(!snap.followupsJson){
    const followups=[...(snap.db.followups||[])].sort((a,b)=>new Date(b.updatedAt||b.createdAt||0)-new Date(a.updatedAt||a.createdAt||0));
    snap.followupsJson=JSON.stringify({ok:true,followups});
  }
  return snap.followupsJson;
}
function getCachedConfigJson(snap){
  if(!snap.configJson){
    snap.configJson=JSON.stringify(geminiBridge.siteConfig(snap.db,env.TURNSTILE_SITE_KEY||""));
  }
  return snap.configJson;
}
function jsonStringResponse(body,extraHeaders={}){
  return new Response(body,{
    status:200,
    headers:{"content-type":"application/json; charset=utf-8",...extraHeaders}
  });
}
function securityHeaders(){
  return {
    "x-content-type-options":"nosniff",
    "x-frame-options":"SAMEORIGIN",
    "referrer-policy":"strict-origin-when-cross-origin",
    "strict-transport-security":"max-age=31536000; includeSubDomains",
    "permissions-policy":"camera=(), microphone=(), geolocation=()",
    "content-security-policy":"default-src 'self'; img-src 'self' data: blob: https:; media-src 'self' blob: https:; font-src 'self' data: https://fonts.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; frame-ancestors 'self'; base-uri 'self'; form-action 'self'"
  };
}
let publicRateSchemaReady=false;
async function enforcePublicRateLimit(request,pathname){
  const limits={"/send-news":3,"/contact":8,"/admin/login":12};
  const limit=limits[pathname];
  if(!limit||request.method!=="POST")return null;
  const len=Number(request.headers.get("content-length")||0);
  if(pathname==="/send-news"&&len>16*1024*1024){
    return new Response("حجم درخواست بیش از حد مجاز است.",{status:413,headers:{...securityHeaders(),"content-type":"text/plain; charset=utf-8"}});
  }
  if(!publicRateSchemaReady){
    await D1().prepare("CREATE TABLE IF NOT EXISTS request_rate_limits (rate_key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL)").run();
    publicRateSchemaReady=true;
  }
  const ip=String(request.headers.get("cf-connecting-ip")||request.headers.get("x-forwarded-for")||"unknown").split(",")[0].trim();
  const digest=await sha256Hex(new TextEncoder().encode(ip));
  const hour=Math.floor(Date.now()/3600000);
  const rateKey=pathname+":"+hour+":"+digest.slice(0,32);
  const expires=(hour+2)*3600000;
  await D1().prepare("INSERT INTO request_rate_limits(rate_key,count,expires_at) VALUES(?,1,?) ON CONFLICT(rate_key) DO UPDATE SET count=count+1").bind(rateKey,expires).run();
  const row=await D1().prepare("SELECT count FROM request_rate_limits WHERE rate_key=?").bind(rateKey).first();
  if(Number(row?.count||0)>limit){
    return new Response("تعداد درخواست‌ها بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید.",{status:429,headers:{...securityHeaders(),"content-type":"text/plain; charset=utf-8","retry-after":"3600"}});
  }
  if(Math.random()<0.02)D1().prepare("DELETE FROM request_rate_limits WHERE expires_at<?").bind(Date.now()).run().catch(()=>{});
  return null;
}
function fastHtml(body,status=200){
  return new Response(body,{status,headers:{
    ...securityHeaders(),
    "content-type":"text/html; charset=utf-8",
    "cache-control":"no-store, no-cache, must-revalidate",
    "pragma":"no-cache",
    "expires":"0",
    "x-nabzesardo-runtime":"cloudflare-fast-public-v1"
  }});
}

/* Article HTML edge cache. The article render is the most CPU-heavy path
   on the Worker, and a fast sequential crawler (SEO audit, search bots)
   can burn the CPU limit (error 1102 / 503s). Views are recorded through
   waitUntil so cached bodies do not affect analytics. Short TTL keeps
   publishes visible quickly. */
const FAST_ARTICLE_CACHE_TTL_MS=120000;
function fastArticleCacheKey(pathname){
  // Include deployed build version so updated templates and D1 cleanups never serve stale cached HTML.
  const ver=encodeURIComponent(String(env.CLOUDFLARE_ASSET_VERSION||"v14")+"-v14");
  return new Request("https://nabzesardo.ir"+encodeURI(pathname)+"?__cv="+ver,{method:"GET"});
}
async function fastArticleCacheGet(pathname){
  try{
    const hit=await caches.default.match(fastArticleCacheKey(pathname));
    if(hit){
      const age=Number(hit.headers.get("x-nabzesardo-article-cache-age")||0);
      if(Number.isFinite(age)&&Date.now()-age<FAST_ARTICLE_CACHE_TTL_MS)return hit;
    }
  }catch{}
  return null;
}
async function fastArticleCachePut(pathname,body){
  try{
    await caches.default.put(fastArticleCacheKey(pathname),new Response(body,{headers:{
      "content-type":"text/html; charset=utf-8",
      // Cache API requires a positive TTL. max-age=0 made every crawler
      // request re-render the expensive article HTML, triggering sporadic 503s.
      // Publication policy is still checked against the D1-backed index on hits.
      "cache-control":"public, max-age=120",
      "x-nabzesardo-article-cache":"1",
      "x-nabzesardo-article-cache-age":String(Date.now())
    }}));
  }catch{}
}

// Fresh for 2 minutes; the Cache API entry itself lives a day so staleCopyFor() can answer while D1 is refusing
// queries (daily row limit). Publishing still deletes these keys (invalidateFastArticleCache).
const FAST_GEMINI_API_TTL_MS=120000;
function fastGeminiApiCacheKey(pathAndQuery){
  const ver=encodeURIComponent(String(env.CLOUDFLARE_ASSET_VERSION||"v14")+"-v14");
  return new Request("https://nabzesardo.ir/__edge_api"+pathAndQuery+(pathAndQuery.includes("?")?"&":"?")+"__cv="+ver,{method:"GET"});
}
async function fastGeminiApiGet(pathAndQuery){
  try{
    const hit=await caches.default.match(fastGeminiApiCacheKey(pathAndQuery));
    if(hit){
      const age=Number(hit.headers.get("x-nabzesardo-api-cache-age")||0);
      if(Number.isFinite(age)&&Date.now()-age<FAST_GEMINI_API_TTL_MS)return hit;
    }
  }catch{}
  return null;
}
async function fastGeminiApiPut(pathAndQuery,body,extraHeaders={}){
  try{
    await caches.default.put(fastGeminiApiCacheKey(pathAndQuery),new Response(body,{
      status:200,
      headers:{
        "content-type":"application/json; charset=utf-8",
        "cache-control":"public, max-age=86400",
        "x-nabzesardo-api-cache-age":String(Date.now()),
        ...extraHeaders
      }
    }));
  }catch{}
}

async function invalidateFastArticleCache(){
  try{await caches.default.delete(new Request("https://nabzesardo.ir/news/",{method:"GET"}));}catch{}
  for(const k of ['/api/gemini/articles?summary=1','/api/gemini/articles','/api/gemini/config','/api/gemini/followups']){
    try{await caches.default.delete(fastGeminiApiCacheKey(k));}catch{}
  }
  // Cache API cannot bulk-delete by prefix; short TTL plus per-path delete on
  // mutation is enough. Mark the index stale too so codes rebuild.
  fastArticleIndexCache={at:0,promise:null};
}

/* Lookup index for article keys (slug/id/short codes) — avoids the O(n*4)
   string-code computation on every request; codes only change when the
   article id changes, so they are computed once per db snapshot. */
let fastArticleIndexCache={at:0,promise:null};
function buildFastArticleIndex(db){
  const index=new Map();
  for(const a of db.articles||[]){
    if(!store.publiclyVisibleArticle(a))continue;
    const id=String(a.id);
    index.set(id,a);
    if(a.slug)index.set(String(a.slug),a);
    index.set(shortArticleCodeWorker(id),a);
    index.set(previousShortArticleCodeWorker(id),a);
    index.set(legacyShortArticleCodeWorker(id),a);
  }
  return index;
}
async function fastArticleIndex(db){
  if(fastArticleIndexCache.promise&&Date.now()-fastArticleIndexCache.at<1500)return fastArticleIndexCache.promise;
  const promise=Promise.resolve().then(()=>buildFastArticleIndex(db));
  fastArticleIndexCache={at:Date.now(),promise};
  return promise;
}
async function handleFastPublic(request,url,pathname,ctx){
  if(request.method!=="GET"&&request.method!=="HEAD")return null;
  if(pathname==="/nabez60")return Response.redirect(new URL("/all-news",request.url).toString(),301);
  if(pathname==="/briefs")return Response.redirect(new URL("/category/short-news",request.url).toString(),301);
  // The regions, desks and categories hubs exist only as Vision Glass pages: crawlers and plain HTTP
  // clients get the same server-rendered, indexable HTML (200) instead of the legacy 404.
  if((pathname==="/regions"||pathname==="/categories"||pathname==="/desks")&&luxeEnabled()){
    const hub=await handleLuxePublic(request,url,pathname,ctx);
    if(hub)return hub;
  }
  const recognized=
    pathname==="/"||pathname==="/all-news"||pathname==="/search"||pathname==="/about"||pathname==="/editorial-policy"||pathname==="/follow-up"||pathname==="/contact"||pathname==="/send-news"||
    /^\/local\/(sardouiyeh|jiroft|anbarabad|kahnuj|south-kerman)$/.test(pathname)||/^\/(?:n|news)\//.test(pathname)||/^\/category\//.test(pathname);
  if(!recognized)return null;
  if(request.method==="GET"&&pathname.startsWith("/news/")){
    // Cached crawler article HTML is checked against the small public index instead of the 1.5 MB snapshot.
    const index=await publicIndexOrNull();
    if(index){
      const key=pathname.slice("/news/".length);
      const id=index.byKey.get(key);
      if(!id){
        const gone=await storyGoneStatus(D1(),key);
        try{await caches.default.delete(fastArticleCacheKey(pathname));}catch{}
        return new Response("خبر پیدا نشد.",{status:gone,headers:{...securityHeaders(),"content-type":"text/plain; charset=utf-8","cache-control":"no-store","x-robots-tag":"noindex, nofollow, noarchive"}});
      }
      const cached=await fastArticleCacheGet(pathname);
      if(cached){
        if(ctx&&fastTrackablePath(pathname)&&!fastBot(request.headers.get("user-agent")||"")){
          ctx.waitUntil(recordFastVisit(request,pathname,String(id)).catch(err=>console.error("fast-analytics",String(err?.message||err))));
        }
        return new Response(cached.body,{status:200,headers:{
          ...securityHeaders(),
          "content-type":"text/html; charset=utf-8",
          "cache-control":"no-store, no-cache, must-revalidate",
          "pragma":"no-cache",
          "expires":"0",
          "x-nabzesardo-runtime":"cloudflare-fast-public-v1",
          "x-nabzesardo-article-cache":"hit"
        }});
      }
    }
  }
  const {db,publishedList}=await getPublicSnapshot();
  let body="",status=200,articleId="";
  if(pathname==="/")body=views.home(db);
  else if(pathname==="/all-news")body=views.archive(db,Object.fromEntries(url.searchParams),publishedList);
  else if(pathname==="/search")body=views.search(db,url.searchParams.get("q")||"");
  else if(pathname==="/about")body=views.simple(db,"about");
  else if(pathname==="/editorial-policy")body=views.editorialPolicy(db);
  else if(pathname==="/follow-up")body=views.followup(db);
  else if(pathname==="/contact")body=views.simple(db,"contact",url.searchParams.get("ok")==="1");
  else if(pathname==="/send-news")body=views.simple(db,"send-news",url.searchParams.get("ok")==="1",url.searchParams.get("uploadError")||"");
  else if(pathname.startsWith("/local/")){
    body=views.localHub(db,pathname.slice("/local/".length));
    if(!body){body="صفحه پیدا نشد";status=404;}
  }else if(pathname.startsWith("/category/")){
    const key=pathname.slice("/category/".length);
    const cat=(db.categories||[]).find(x=>String(x.id)===key);
    if(cat)body=views.category(db,cat);else{body="دسته‌بندی یافت نشد";status=404;}
  }else{
    const prefix=pathname.startsWith("/news/")?"/news/":"/n/";
    const key=pathname.slice(prefix.length);
    if(request.method==="GET"){
      const cached=await fastArticleCacheGet(pathname);
      if(cached){
        // Re-check publication policy before serving cached HTML. A legacy
        // funeral notice or advertisement must not survive in the edge cache.
        const idx=await fastArticleIndex(db);
        const cachedArticle=idx.get(key);
        if(!cachedArticle){
          try{await caches.default.delete(fastArticleCacheKey(pathname));}catch{}
          const gone=(db.articles||[]).some(a=>a&&(a.slug===key||a.id===key||shortArticleCodeWorker(a.id)===key));
          return new Response("خبر پیدا نشد.",{status:gone?410:404,headers:{...securityHeaders(),"content-type":"text/plain; charset=utf-8","cache-control":"no-store","x-robots-tag":"noindex, nofollow, noarchive"}});
        }
        if(ctx&&fastTrackablePath(pathname)&&!fastBot(request.headers.get("user-agent")||"")){
          const cachedArticleId=String(cachedArticle.id);
          ctx.waitUntil(recordFastVisit(request,pathname,cachedArticleId).catch(err=>console.error("fast-analytics",String(err?.message||err))));
        }
        return new Response(cached.body,{status:200,headers:{
          ...securityHeaders(),
          "content-type":"text/html; charset=utf-8",
          "cache-control":"no-store, no-cache, must-revalidate",
          "pragma":"no-cache",
          "expires":"0",
          "x-nabzesardo-runtime":"cloudflare-fast-public-v1",
          "x-nabzesardo-article-cache":"hit"
        }});
      }
    }
    const idx=await fastArticleIndex(db);
    const article=idx.get(key);
    if(article){body=views.article(db,article);articleId=String(article.id);}
    else{
      const gone=(db.articles||[]).some(a=>a&&(a.slug===key||a.id===key||shortArticleCodeWorker(a.id)===key));
      return new Response("خبر یافت نشد",{status:gone?410:404,headers:{...securityHeaders(),"content-type":"text/plain; charset=utf-8","cache-control":"no-store","x-robots-tag":"noindex, nofollow, noarchive"}});
    }
  }
  if(status===200&&ctx&&fastTrackablePath(pathname)){
    ctx.waitUntil(recordFastVisit(request,pathname,articleId).catch(err=>console.error("fast-analytics",String(err?.message||err))));
    if(articleId){
      const ua=request.headers.get("user-agent")||"";
      // The Resvg rasterization in ensureSocialPreviewForPath is CPU-heavy;
      // run it only for crawlers that actually read social previews (or real
      // users), never for search/index bots hammering the sitemap.
      if(!fastBot(ua)||socialPreviewBot(ua)){
        ctx.waitUntil(ensureSocialPreviewForPath(pathname).catch(err=>console.error("fast-social-preview",String(err?.message||err))));
      }
      if(request.method==="GET"&&pathname.startsWith("/news/"))ctx.waitUntil(fastArticleCachePut(pathname,body).catch(()=>{}));
    }
  }
  if(request.method==="HEAD")return new Response(null,{status,headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store, no-cache, must-revalidate",
    "pragma":"no-cache",
    "expires":"0","x-nabzesardo-runtime":"cloudflare-fast-public-v1"}});
  return fastHtml(body,status);
}


/* Crawler and plain-HTTP HTML (handleFastPublic, non-story pages) and the XML feeds/sitemaps rendered by the
   Node app are built from the full snapshot. Serve them from the edge for 10 minutes, then keep serving the
   stale copy (up to a day) while one background render per isolate replaces it, so a crawler burst or a deploy
   never makes every request rebuild the snapshot. Query strings are part of the key. */
const EDGE_SWR_FRESH_MS=600000,EDGE_SWR_MAX_STALE_MS=86400000;
const edgeSwrRevalidating=new Map();
function edgeSwrKey(kind,url){
  return new Request("https://nabzesardo.ir/__edge_swr/"+kind+url.pathname+(url.search||""),{method:"GET"});
}
async function edgeSwr(kind,request,url,ctx,produce){
  if(request.method!=="GET"&&request.method!=="HEAD")return produce();
  let found=null;
  try{found=await caches.default.match(edgeSwrKey(kind,url));}catch{}
  const save=async res=>{
    if(!res||res.status!==200)return;
    const body=await res.clone().arrayBuffer();
    const h=new Headers(res.headers);
    h.set("x-nabzesardo-swr-at",String(Date.now()));
    h.set("cache-control","public, max-age=86400");
    h.delete("set-cookie");
    try{await caches.default.put(edgeSwrKey(kind,url),new Response(body,{status:200,headers:h}));}catch{}
  };
  if(found){
    const at=Number(found.headers.get("x-nabzesardo-swr-at")||0);
    const age=Date.now()-at;
    if(Number.isFinite(at)&&at>0&&age<EDGE_SWR_MAX_STALE_MS){
      if(age>=EDGE_SWR_FRESH_MS){
        const key=kind+url.pathname+url.search;
        if(Date.now()-(edgeSwrRevalidating.get(key)||0)>30000){
          edgeSwrRevalidating.set(key,Date.now());
          if(edgeSwrRevalidating.size>500)edgeSwrRevalidating.clear();
          const work=Promise.resolve().then(produce).then(save).catch(err=>console.error("edge-swr",kind,String(err?.message||err)));
          if(ctx)ctx.waitUntil(work);
        }
      }
      const h=new Headers(found.headers);
      h.delete("x-nabzesardo-swr-at");
      h.set("x-nabzesardo-edge-swr",age>=EDGE_SWR_FRESH_MS?"stale":"hit");
      if(kind==="crawl")h.set("cache-control","no-store, no-cache, must-revalidate");
      return new Response(request.method==="HEAD"?null:found.body,{status:200,headers:h});
    }
  }
  const res=await produce();
  if(res&&res.status===200&&request.method==="GET"){
    const copy=res.clone();
    if(ctx)ctx.waitUntil(save(copy));else await save(copy);
  }
  return res;
}
const EDGE_SWR_FEEDS=new Set(["/sitemap.xml","/news-sitemap.xml","/feed.xml","/robots.txt"]);

// Vision Glass 2027 (src/luxe): server-rendered public pages for browsers (replaces the client-side SPA shell
// for reader pages). Set PUBLIC_PRESENTATION="gemini" to roll back to the React shell instantly.
function luxeEnabled(){return String(env.PUBLIC_PRESENTATION||"luxe")!=="gemini";}
function luxeArticles(snap){
  if(!snap.luxeArticles)snap.luxeArticles=snap.publishedList.map(a=>withArt(geminiBridge.mapArticle(a,{summary:false}),snap.artNames));
  return snap.luxeArticles;
}
/* Vision Glass pages render the full article list per request (~100-400 ms CPU).
   Uncached, steady browser traffic burns the Worker CPU allowance (error 1102).
   Edge-cache the rendered HTML per colo for a short TTL; analytics still record via waitUntil. */
const LUXE_HTML_CACHE_TTL_MS=300000;
/* Stale-while-revalidate: a copy older than the fresh window (or from an earlier deploy, or rendered before the
   public index last changed) is still served at once, and one background render per isolate replaces it. The
   key no longer contains the deploy version, so a deploy never starts every colo from an empty cache.
   LUXE_CACHE_FORMAT changes only when cached HTML must never be reused (e.g. a markup contract change). */
const LUXE_HTML_MAX_STALE_MS=86400000;
// Free-plan D1 reads: a copy whose public list (index listHash) is still current stays fresh for 30 minutes; a new
// or edited story changes the listHash at the next index refresh, which makes every older copy stale at once
// (served once more while one background render replaces it), so new articles still appear within minutes.
const LUXE_HTML_SAME_LIST_TTL_MS=1800000;
const LUXE_CACHE_FORMAT="luxe2";
const luxeRevalidating=new Map();
function luxeCacheKey(url){
  const ver=LUXE_CACHE_FORMAT;
  const q=new URLSearchParams(url.searchParams);
  for(const key of [...q.keys()]){
    if(key==="__cv"||/^(utm_.*|fbclid|gclid|igshid|mc_cid|mc_eid)$/i.test(key))q.delete(key);
  }
  q.sort();
  const qs=q.toString();
  return new Request("https://nabzesardo.ir/__edge_luxe"+url.pathname+"?"+(qs?qs+"&":"")+"__cv="+ver,{method:"GET"});
}
function luxeBuildVersion(){return String(env.CLOUDFLARE_ASSET_VERSION||"v14");}
async function luxeCacheLookup(url){
  try{
    const hit=await caches.default.match(luxeCacheKey(url));
    if(hit){
      const age=Number(hit.headers.get("x-nabzesardo-luxe-cache-age")||0);
      if(!Number.isFinite(age)||Date.now()-age>=LUXE_HTML_MAX_STALE_MS)return null;
      const sameBuild=String(hit.headers.get("x-nabzesardo-luxe-build")||"")===luxeBuildVersion();
      return {hit,age:Date.now()-age,sameBuild,fresh:sameBuild&&Date.now()-age<LUXE_HTML_CACHE_TTL_MS,listHash:String(hit.headers.get("x-nabzesardo-luxe-list")||"")};
    }
  }catch{}
  return null;
}
async function luxeCacheGet(url){
  const found=await luxeCacheLookup(url);
  return found&&found.fresh?found.hit:null;
}
async function luxeCachePut(url,html,status,articleId,listHash=""){
  try{
    await caches.default.put(luxeCacheKey(url),new Response(html,{status,headers:{
      "content-type":"text/html; charset=utf-8",
      "cache-control":"public, max-age=86400",
      "x-nabzesardo-luxe-cache-age":String(Date.now()),
      "x-nabzesardo-luxe-build":luxeBuildVersion(),
      "x-nabzesardo-luxe-list":String(listHash||""),
      "x-nabzesardo-luxe-article":String(articleId||"")
    }}));
  }catch{}
}
// The public index when one is ready (small rows, no 1.5 MB snapshot), else null.
async function publicIndexOrNull(){
  if(String(env.PUBLIC_INDEX_DISABLED||"")==="1"||!D1())return null;
  try{return await loadPublicIndex(D1());}catch(err){console.error("public-index-load",String(err?.message||err));return null;}
}
function luxeRevalidate(request,url,p,ctx){
  const key=url.pathname+"?"+url.search;
  const last=luxeRevalidating.get(key)||0;
  if(Date.now()-last<30000)return;
  luxeRevalidating.set(key,Date.now());
  if(luxeRevalidating.size>500)luxeRevalidating.clear();
  const work=(async()=>{
    const out=await renderLuxePage(url,p);
    if(out&&out.status===200)await luxeCachePut(url,out.html,out.status,out.articleId,out.listHash);
  })().catch(err=>console.error("luxe-revalidate",String(err?.message||err)));
  if(ctx)ctx.waitUntil(work);
}
async function serveLuxeCached(request,url,p,ctx){
  if(url.searchParams.has("studio")||p==="/studio"||p==="/admin/login")return null;
  const found=await luxeCacheLookup(url);
  if(!found)return null;
  const hit=found.hit;
  const articleId=String(hit.headers.get("x-nabzesardo-luxe-article")||"");
  let fresh=found.fresh;
  const limited=d1Limited();
  const index=limited?null:await publicIndexOrNull();
  if(index){
    // A story taken down after this copy was made is never served from the cache.
    const m=p.match(/^\/(?:news|n)\/(.+)$/);
    if(m&&!index.byKey.has(m[1])){try{await caches.default.delete(luxeCacheKey(url));}catch{}return null;}
    if(found.listHash&&found.listHash!==index.meta.listHash)fresh=false;
    else if(!fresh&&found.listHash&&found.sameBuild&&found.age<LUXE_HTML_SAME_LIST_TTL_MS)fresh=true;
  }else if(limited||d1Limited()){
    // D1's daily row limit is spent (until 00:00 UTC): the last rendered copy, even a stale one, beats an error
    // page. Nothing is revalidated until D1 answers again. A story the last loaded index no longer lists is not
    // served.
    if(!staleStoryAllowed(p))return null;
    return luxeStaleResponse(request,hit,"d1-limit");
  }else if(!fresh&&/^\/(?:news|n)\//.test(p)){
    // Without the index, keep the previous rule for stories: only a fresh copy is served.
    return null;
  }
  if(!fresh)luxeRevalidate(request,url,p,ctx);
  if(ctx&&fastTrackablePath(p)&&!fastBot(request.headers.get("user-agent")||"")){
    ctx.waitUntil(recordFastVisit(request,p,articleId).catch(err=>console.error("luxe-analytics",String(err?.message||err))));
  }
  return new Response(request.method==="HEAD"?null:hit.body,{status:hit.status,headers:{
    ...securityHeaders(),
    "content-type":"text/html; charset=utf-8",
    "cache-control":"no-store",
    "x-nabzesardo-presentation":"vision-glass-2027",
    "x-nabzesardo-luxe-cache":fresh?"hit":"stale"
  }});
}
function staleStoryAllowed(p){
  const m=String(p||"").match(/^\/(?:news|n)\/(.+)$/);
  if(!m)return true;
  const last=lastPublicIndex();
  return !last||last.byKey.has(m[1]);
}
function luxeStaleResponse(request,hit,why){
  return new Response(request.method==="HEAD"?null:hit.body,{status:hit.status,headers:{
    ...securityHeaders(),
    "content-type":"text/html; charset=utf-8",
    "cache-control":"no-store",
    "x-nabzesardo-presentation":"vision-glass-2027",
    "x-nabzesardo-luxe-cache":"stale",
    "x-nabzesardo-stale-reason":why
  }});
}
/* Last-resort copies when D1 refuses queries (daily row limit): any cached rendering of this URL, newest format
   first (Vision Glass HTML, crawler HTML, XML feeds, the public JSON APIs). Returns null when none exists. */
async function staleCopyFor(request,url,p){
  if(request.method!=="GET"&&request.method!=="HEAD")return null;
  if(!staleStoryAllowed(p))return null;
  try{
    if(p.startsWith("/api/gemini/")){
      const key=p==="/api/gemini/articles"&&url.searchParams.get("summary")==="1"?"/api/gemini/articles?summary=1":p;
      const hit=await caches.default.match(fastGeminiApiCacheKey(key));
      if(hit)return new Response(request.method==="HEAD"?null:hit.body,{status:200,headers:{"content-type":"application/json; charset=utf-8","cache-control":"private,no-store","x-nabzesardo-api-cache":"stale","x-nabzesardo-stale-reason":"d1-limit"}});
      return null;
    }
    if(wantsReaderHtml(request)&&luxeEnabled()){
      const found=await luxeCacheLookup(url);
      if(found)return luxeStaleResponse(request,found.hit,"d1-limit");
    }
    for(const kind of ["crawl","feed"]){
      const hit=await caches.default.match(edgeSwrKey(kind,url));
      if(hit){
        const h=new Headers(hit.headers);h.delete("x-nabzesardo-swr-at");h.set("x-nabzesardo-edge-swr","stale");h.set("x-nabzesardo-stale-reason","d1-limit");
        if(kind==="crawl")h.set("cache-control","no-store, no-cache, must-revalidate");
        return new Response(request.method==="HEAD"?null:hit.body,{status:200,headers:h});
      }
    }
    if(/^\/news\//.test(p)){
      const hit=await caches.default.match(fastArticleCacheKey(p));
      if(hit)return new Response(request.method==="HEAD"?null:hit.body,{status:200,headers:{...securityHeaders(),"content-type":"text/html; charset=utf-8","cache-control":"no-store, no-cache, must-revalidate","x-nabzesardo-article-cache":"stale","x-nabzesardo-stale-reason":"d1-limit"}});
    }
  }catch{}
  return null;
}
// Reader pages with no news content (about, policy, forms) render without the 1.5 MB database snapshot:
// their only dynamic values (newsroom email/phone) come from an already-warm snapshot or the cached public
// config, otherwise from the same defaults the config uses. Their HTML is edge-cached like every Vision Glass page.
const LUXE_STATIC_PAGES=new Set(["/about","/editorial-policy","/contact","/send-news","/submit"]);
const LUXE_FOLLOWUP_PAGES=new Set(["/follow-up"]);
function luxeRoute(p){return String(p||"/").replace(/\/+$/,"")||"/";}
async function luxeStaticConfig(){
  try{
    if(publicDbCache.db&&Date.now()-publicDbCache.at<PUBLIC_DB_CACHE_TTL_MS)return JSON.parse(getCachedConfigJson(publicDbCache));
    const hit=await fastGeminiApiGet("/api/gemini/config");
    if(hit)return JSON.parse(await hit.text());
    if(String(env.PUBLIC_INDEX_DISABLED||"")!=="1"&&D1()){
      const row=await readDerivedRow(D1(),PUBLIC_INDEX_KEYS.config);
      if(row)return JSON.parse(row);
    }
  }catch{}
  return {};
}
// Renders one Vision Glass reader page from the public index (no snapshot): {status,html,articleId,listHash},
// null for an unknown route/story, or undefined when no index is ready (callers then use the snapshot path).
async function luxeFromIndex(url,p){
  const route=luxeRoute(p);
  if(LUXE_STATIC_PAGES.has(route))return undefined;
  const index=await publicIndexOrNull();
  if(!index)return undefined;
  let article=null,articleId="",followups=[],searchMatches;
  const m=p.match(/^\/(?:news|n)\/(.+)$/);
  if(m){
    article=await loadPublicArticle(D1(),index,m[1]);
    if(!article)return {status:await storyGoneStatus(D1(),m[1]),html:"",articleId:"",listHash:index.meta.listHash};
    articleId=String(article.id);
  }
  if(LUXE_FOLLOWUP_PAGES.has(route)){
    const row=await readDerivedRow(D1(),PUBLIC_INDEX_KEYS.followups);
    try{followups=JSON.parse(row||"{}").followups||[];}catch{followups=[];}
  }
  if(route==="/search")searchMatches=await searchPublicIds(D1(),searchQueryOf(url.searchParams.get("q")||""));
  const out=renderLuxe(p,url.searchParams,{articles:index.articles,article,followups,searchMatches,cacheList:true,version:String(env.CLOUDFLARE_ASSET_VERSION||"")||undefined});
  if(!out)return null;
  return {status:out.status,html:out.html,articleId,listHash:index.meta.listHash};
}
// Fresh render for the background revalidation: index first, the snapshot only when no index is ready.
async function renderLuxePage(url,p){
  const viaIndex=await luxeFromIndex(url,p);
  if(viaIndex!==undefined)return viaIndex&&viaIndex.html?viaIndex:null;
  const route=luxeRoute(p);
  let config={},followups=[],articles=[],article=null,articleId="";
  if(LUXE_STATIC_PAGES.has(route))config=await luxeStaticConfig();
  else{
    const snap=await getPublicSnapshot();
    articles=luxeArticles(snap);
    if(LUXE_FOLLOWUP_PAGES.has(route))followups=JSON.parse(getCachedFollowupsJson(snap)).followups||[];
    const m=p.match(/^\/(?:news|n)\/(.+)$/);
    if(m){
      const raw=snap.articleByKey.get(m[1]);
      if(!raw)return null;
      articleId=String(raw.id);
      article=articles.find(x=>String(x.id)===articleId)||null;
    }
  }
  const out=renderLuxe(p,url.searchParams,{articles,article,config,followups,cacheList:true,version:String(env.CLOUDFLARE_ASSET_VERSION||"")||undefined});
  return out?{status:out.status,html:out.html,articleId,listHash:""}:null;
}
function luxeHtmlResponse(request,out,extra={}){
  return new Response(request.method==="HEAD"?null:out.html,{status:out.status,headers:{
    ...securityHeaders(),
    "content-type":"text/html; charset=utf-8",
    "cache-control":"no-store",
    "x-nabzesardo-presentation":"vision-glass-2027",
    ...extra
  }});
}
async function handleLuxePublic(request,url,p,ctx){
  if(url.searchParams.has("studio")||p==="/studio"||p==="/admin/login")return null;
  const viaIndex=await luxeFromIndex(url,p);
  if(viaIndex===null)return null;
  if(viaIndex!==undefined){
    if(viaIndex.status!==200)return luxeErrorResponse(request,viaIndex.status);
    if(ctx)ctx.waitUntil(luxeCachePut(url,viaIndex.html,200,viaIndex.articleId,viaIndex.listHash));
    else await luxeCachePut(url,viaIndex.html,200,viaIndex.articleId,viaIndex.listHash);
    if(ctx&&fastTrackablePath(p)&&!fastBot(request.headers.get("user-agent")||"")){
      ctx.waitUntil(recordFastVisit(request,p,viaIndex.articleId).catch(err=>console.error("luxe-analytics",String(err?.message||err))));
    }
    return luxeHtmlResponse(request,viaIndex,{"x-nabzesardo-public-index":"1"});
  }
  const route=luxeRoute(p);
  let articles=[],article=null,articleId="",config={},followups=[];
  if(LUXE_STATIC_PAGES.has(route)){
    config=await luxeStaticConfig();
  }else{
    const snap=await getPublicSnapshot();
    articles=luxeArticles(snap);
    if(LUXE_FOLLOWUP_PAGES.has(route))followups=[...(snap.db.followups||[])].sort((a,b)=>new Date(b.updatedAt||b.createdAt||0)-new Date(a.updatedAt||a.createdAt||0));
    const m=p.match(/^\/(?:news|n)\/(.+)$/);
    if(m){
      const raw=snap.articleByKey.get(m[1]);
      if(!raw)return null;
      articleId=String(raw.id);
      article=articles.find(x=>String(x.id)===articleId)||withArt(geminiBridge.mapArticle(raw,{summary:false}),snap.artNames);
    }
  }
  const out=renderLuxe(p,url.searchParams,{articles,article,config,followups,cacheList:true,version:String(env.CLOUDFLARE_ASSET_VERSION||"")||undefined});
  if(!out)return null;
  if(out.status===200&&p!=="/admin/login"){
    if(ctx)ctx.waitUntil(luxeCachePut(url,out.html,out.status,articleId));
    else await luxeCachePut(url,out.html,out.status,articleId);
  }
  if(ctx&&fastTrackablePath(p)&&!fastBot(request.headers.get("user-agent")||"")){
    ctx.waitUntil(recordFastVisit(request,p,articleId).catch(err=>console.error("luxe-analytics",String(err?.message||err))));
  }
  return new Response(request.method==="HEAD"?null:out.html,{status:out.status,headers:{
    ...securityHeaders(),
    "content-type":"text/html; charset=utf-8",
    "cache-control":"no-store",
    "x-nabzesardo-presentation":"vision-glass-2027"
  }});
}
// Not-found (404) and removed (410) pages for readers' browsers use the Vision Glass error page. Crawlers,
// API, admin, uploads and assets keep their own responses. The page needs no database read.
function wantsLuxeHtml(request,p){
  if(!luxeEnabled()||(request.method!=="GET"&&request.method!=="HEAD"))return false;
  if(/^\/(?:api|admin|uploads|assets|fonts|src|__)/.test(p)||p==="/studio"||/\.(?:xml|txt|json|png|jpe?g|webp|gif|svg|ico|css|js|woff2?|mp4|webm|zip|pdf)$/i.test(p))return false;
  return wantsReaderHtml(request);
}
function luxeErrorResponse(request,status){
  let html;
  try{html=errorLuxe(status,{version:String(env.CLOUDFLARE_ASSET_VERSION||"")||undefined}).html;}catch{return null;}
  return new Response(request.method==="HEAD"?null:html,{status,headers:{
    ...securityHeaders(),
    "content-type":"text/html; charset=utf-8",
    "cache-control":"no-store",
    "x-robots-tag":"noindex, nofollow, noarchive",
    "x-nabzesardo-presentation":"vision-glass-2027"
  }});
}
function luxeizeError(request,p,res){
  if(!res||(res.status!==404&&res.status!==410)||!wantsLuxeHtml(request,p))return res;
  if(!/text\/(?:plain|html)/i.test(String(res.headers.get("content-type")||"")))return res;
  return luxeErrorResponse(request,res.status)||res;
}

async function handlePublicPreview(request, url, pathname) {
  if (request.method !== "GET") return null;
  const db = await loadDbObject();

  if (pathname === "/health") {
    return Response.json({ ok: true, name: "nabzesardo-cloudflare", migrated: true, primary: isPrimary(), origin: "cloudflare", railwayDependency: false, storage: arvanConfig() ? "arvan" : "d1" });
  }
  if (pathname === "/") return html(views.home(db));
  if (pathname === "/all-news") return html(views.archive(db,Object.fromEntries(url.searchParams)));
  if (pathname === "/search") return html(views.search(db, url.searchParams.get("q") || ""));
  if (pathname === "/about") return html(views.simple(db, "about"));
  if (pathname === "/contact") return html(views.simple(db, "contact", url.searchParams.get("ok") === "1"));
  if (pathname === "/send-news") return html(views.simple(db, "send-news", url.searchParams.get("ok") === "1", url.searchParams.get("uploadError") || ""));

  let m = pathname.match(/^\/news\/(.+)$/);
  if (m) {
    const slug = m[1];
    const a = (db.articles || []).find(x => store.publiclyVisibleArticle(x) && (x.slug === slug || (typeof views.shortArticleCode === "function" && views.shortArticleCode(x.id) === slug)));
    if (!a) return html("خبر یافت نشد", 404);
    // Render article pages with the current build so interactive controls and
    // versioned assets never get stuck on a stale HTML snapshot after deploys.
    return html(views.article(db, a));
  }

  m = pathname.match(/^\/category\/(.+)$/);
  if (m) {
    const cat = (db.categories || []).find(x => x.id === m[1]);
    return cat ? html(views.category(db, cat)) : html("دسته‌بندی یافت نشد", 404);
  }

  return null;
}

function safeJson(text, fallback = null) {
  try { return JSON.parse(text); } catch { return fallback; }
}

function uploadRefsFromText(text = "") {
  const out = new Set();
  const re = /\/uploads\/([a-zA-Z0-9._-]+)/g;
  let m;
  while ((m = re.exec(String(text)))) out.add(m[1]);
  return out;
}

function mimeFor(name = "") {
  const ext = path.extname(name).toLowerCase();
  return ({
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".ttf": "font/ttf",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".mov": "video/quicktime",
    ".json": "application/json; charset=utf-8"
  })[ext] || "application/octet-stream";
}


function arvanConfig() {
  const accessKey = String(env.ARVAN_ACCESS_KEY || "").trim();
  const secretKey = String(env.ARVAN_SECRET_KEY || "").trim();
  const endpoint = String(env.ARVAN_ENDPOINT || "").trim().replace(/\/+$/, "");
  const bucket = String(env.ARVAN_BUCKET || "").trim();
  if (!accessKey || !secretKey || !endpoint || !bucket) return null;
  let url;
  try { url = new URL(endpoint); } catch { return null; }
  const inferred = url.hostname.match(/^s3\.([^.]+)\.arvanstorage\.ir$/i);
  const region = String(env.ARVAN_REGION || inferred?.[1] || "ir-thr-at1").trim();
  return { accessKey, secretKey, endpoint, bucket, region, host: url.host };
}

function awsUriEncode(value = "") {
  return encodeURIComponent(String(value)).replace(/[!'()*]/g, ch =>
    "%" + ch.charCodeAt(0).toString(16).toUpperCase()
  );
}

function bytesToHex(bytes) {
  return [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
}

async function hmacSha256(key, value) {
  const rawKey = typeof key === "string" ? new TextEncoder().encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey(
    "raw", rawKey, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  return new Uint8Array(await crypto.subtle.sign(
    "HMAC", cryptoKey, new TextEncoder().encode(String(value))
  ));
}

function amzTimestamp(date = new Date()) {
  return date.toISOString().replace(/[:-]|\.\d{3}/g, "");
}

async function arvanRequest(method, name = null, { body = null, contentType = "", timeoutMs = 45000 } = {}) {
  const cfg = arvanConfig();
  if (!cfg) throw new Error("arvan-not-configured");

  const hasObject = name !== null && name !== undefined && String(name).length > 0;
  let safe = "";
  if (hasObject) {
    safe = path.basename(String(name || ""));
    if (!safe || safe !== name) throw new Error("invalid-media-name");
  }

  const canonicalUri = "/" + awsUriEncode(cfg.bucket) + (hasObject ? "/" + awsUriEncode(safe) : "");
  const url = cfg.endpoint + canonicalUri;
  const payload = body == null
    ? new Uint8Array()
    : (Buffer.isBuffer(body) ? new Uint8Array(body) : (body instanceof Uint8Array ? body : new Uint8Array(body)));
  const payloadHash = await sha256Hex(payload);
  const stamp = amzTimestamp();
  const dateStamp = stamp.slice(0, 8);
  const canonicalHeaders =
    "host:" + cfg.host + "\n" +
    "x-amz-content-sha256:" + payloadHash + "\n" +
    "x-amz-date:" + stamp + "\n";
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join("\n");
  const scope = dateStamp + "/" + cfg.region + "/s3/aws4_request";
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    stamp,
    scope,
    await sha256Hex(new TextEncoder().encode(canonicalRequest))
  ].join("\n");

  const kDate = await hmacSha256("AWS4" + cfg.secretKey, dateStamp);
  const kRegion = await hmacSha256(kDate, cfg.region);
  const kService = await hmacSha256(kRegion, "s3");
  const kSigning = await hmacSha256(kService, "aws4_request");
  const signature = bytesToHex(await hmacSha256(kSigning, stringToSign));

  const headers = new Headers({
    "x-amz-date": stamp,
    "x-amz-content-sha256": payloadHash,
    "authorization": "AWS4-HMAC-SHA256 Credential=" + cfg.accessKey + "/" + scope + ", SignedHeaders=" + signedHeaders + ", Signature=" + signature
  });
  if (contentType) headers.set("content-type", contentType);

  return fetch(url, {
    method: method.toUpperCase(),
    headers,
    body: method.toUpperCase() === "PUT" ? payload : undefined,
    signal: AbortSignal.timeout(timeoutMs)
  });
}

async function putArvanObject(name, data, contentType, timeoutMs=45000) {
  const res = await arvanRequest("PUT", name, { body: data, contentType, timeoutMs });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    throw new Error("arvan-put-" + res.status + (detail ? ":" + detail : ""));
  }
}

async function getArvanObject(name) {
  const res = await arvanRequest("GET", name);
  if (res.status === 404) return null;
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    throw new Error("arvan-get-" + res.status + (detail ? ":" + detail : ""));
  }
  const data = Buffer.from(await res.arrayBuffer());
  return {
    data,
    contentType: res.headers.get("content-type") || mimeFor(name),
    size: data.length
  };
}

async function deleteArvanObject(name) {
  const res = await arvanRequest("DELETE", name);
  if (res.status === 404) return;
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    throw new Error("arvan-delete-" + res.status + (detail ? ":" + detail : ""));
  }
}

async function probeArvan() {
  const cfg = arvanConfig();
  if (!cfg) return { configured: false, authenticated: false, status: null };
  try {
    const res = await arvanRequest("HEAD", null, { timeoutMs: 5000 });
    return { configured: true, authenticated: res.ok, status: res.status };
  } catch (err) {
    return { configured: true, authenticated: false, status: null, error: String(err?.message || err).slice(0, 180) };
  }
}

function backupCryptoMaterial() {
  const source = String(env.RUNTIME_PRIVATE_KEY || "");
  return source ? new TextEncoder().encode("nabzesardo-arvan-backup-v1|" + source) : null;
}

async function encryptBackupPayload(text) {
  const material = backupCryptoMaterial();
  if (!material) throw new Error("backup-encryption-key-unavailable");
  const rawKey = await crypto.subtle.digest("SHA-256", material);
  const key = await crypto.subtle.importKey("raw", rawKey, { name: "AES-GCM" }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(String(text));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
  return JSON.stringify({
    format: "nabzesardo-encrypted-backup",
    version: 1,
    algorithm: "AES-256-GCM",
    createdAt: new Date().toISOString(),
    iv: Buffer.from(iv).toString("base64"),
    data: Buffer.from(cipher).toString("base64"),
    sha256: await sha256Hex(plain)
  });
}

function utcDayOffset(days = 0) {
  const d = new Date(Date.now() + Number(days || 0) * 86400000);
  return d.toISOString().slice(0, 10);
}

function isoWeekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return String(d.getUTCFullYear()) + "-W" + String(week).padStart(2, "0");
}

async function createWeeklySiteBackup() {
  const week = isoWeekKey();
  if ((await getState("site_weekly_backup_week")) === week) {
    return {
      ok: true,
      skipped: true,
      week,
      at: await getState("site_weekly_backup_at"),
      key: await getState("site_weekly_backup_key")
    };
  }

  try {
    const [dbText, analyticsText, mediaRows] = await Promise.all([
      getState("db"),
      getState("analytics"),
      listMedia()
    ]);
    if (!dbText) throw new Error("weekly-backup-db-state-missing");

    const payload = JSON.stringify({
      format: "nabzesardo-weekly-site-backup",
      version: 1,
      createdAt: new Date().toISOString(),
      week,
      db: safeJson(dbText, {}),
      analytics: safeJson(analyticsText, {}),
      media: (mediaRows || []).map(x => ({
        name: String(x.name || ""),
        contentType: String(x.content_type || ""),
        size: Number(x.size || 0),
        provider: Number(x.chunk_count || 0) === 0 ? "arvan" : "d1"
      }))
    }, null, 2);

    const name = "weekly-" + week + ".json";
    await putState("backup:" + name, payload);
    await D1().prepare(
      "DELETE FROM app_state WHERE key IN (SELECT key FROM app_state WHERE key >= 'backup:weekly-' AND key < 'backup:weekly.' ORDER BY updated_at DESC LIMIT -1 OFFSET 12)"
    ).run();

    const stamp = new Date().toISOString();
    await putState("site_weekly_backup_week", week);
    await putState("site_weekly_backup_at", stamp);
    await putState("site_weekly_backup_key", name);
    await putState("site_weekly_backup_bytes", String(Buffer.byteLength(payload)));
    await putState("site_weekly_backup_error", "");
    return { ok: true, week, at: stamp, key: name, bytes: Buffer.byteLength(payload) };
  } catch (err) {
    const message = String(err?.message || err).slice(0, 500);
    await putState("site_weekly_backup_error", message);
    console.error("site-weekly-backup", message);
    return { ok: false, error: message };
  }
}

async function createDailyArvanBackup() {
  if (!arvanConfig()) return { ok: false, skipped: true, reason: "arvan-not-configured" };
  const day = utcDayOffset(0);
  if ((await getState("arvan_backup_day")) === day) {
    return { ok: true, skipped: true, day, at: await getState("arvan_backup_at") };
  }

  try {
    const [dbText, analyticsText] = await Promise.all([
      getState("db"),
      getState("analytics")
    ]);
    if (!dbText) throw new Error("backup-db-state-missing");

    const payload = JSON.stringify({
      format: "nabzesardo-database-backup",
      version: 1,
      createdAt: new Date().toISOString(),
      db: safeJson(dbText, {}),
      analytics: safeJson(analyticsText, {})
    });
    const encrypted = await encryptBackupPayload(payload);
    const objectName = "db-backup-" + day + ".json.enc";
    await putArvanObject(objectName, Buffer.from(encrypted, "utf8"), "application/octet-stream");

    // Flat object names let us retain exactly 30 days without needing bucket listing permissions.
    const expiredName = "db-backup-" + utcDayOffset(-31) + ".json.enc";
    try { await deleteArvanObject(expiredName); } catch {}

    const stamp = new Date().toISOString();
    await putState("arvan_backup_day", day);
    await putState("arvan_backup_at", stamp);
    await putState("arvan_backup_object", objectName);
    await putState("arvan_backup_bytes", String(Buffer.byteLength(encrypted)));
    await putState("arvan_backup_error", "");
    return { ok: true, day, at: stamp, object: objectName };
  } catch (err) {
    const message = String(err?.message || err).slice(0, 500);
    await putState("arvan_backup_error", message);
    console.error("arvan-daily-backup", message);
    return { ok: false, error: message };
  }
}

async function storageUsageStatus() {
  await ensureSchema();
  const [mediaRow, stateRow, chunkRow] = await Promise.all([
    D1().prepare("SELECT COUNT(*) AS count, COALESCE(SUM(size),0) AS bytes FROM media_meta").first(),
    D1().prepare("SELECT COALESCE(SUM(LENGTH(key)+LENGTH(value)),0) AS bytes FROM app_state").first(),
    D1().prepare("SELECT COALESCE(SUM(LENGTH(chunk_data)),0) AS bytes FROM media_chunks").first()
  ]);
  const mediaBytes = Number(mediaRow?.bytes || 0);
  const stateBytes = Number(stateRow?.bytes || 0);
  const chunkTextBytes = Number(chunkRow?.bytes || 0);
  return {
    mediaObjects: Number(mediaRow?.count || 0),
    arvanMediaBytes: mediaBytes,
    arvanFreeTierBytes: 5 * 1024 * 1024 * 1024,
    arvanUsagePercentOfFreeTier: Number(((mediaBytes / (5 * 1024 * 1024 * 1024)) * 100).toFixed(2)),
    d1TrackedBytesApprox: stateBytes + chunkTextBytes,
    d1FreeTierDatabaseLimitBytes: 500 * 1024 * 1024,
    d1UsagePercentApprox: Number((((stateBytes + chunkTextBytes) / (500 * 1024 * 1024)) * 100).toFixed(2))
  };
}

const MEDIA_CHUNK_BYTES = 1350000;

async function putMediaD1(safe, buf, contentType) {
  const chunks = [];
  for (let offset = 0; offset < buf.length; offset += MEDIA_CHUNK_BYTES) {
    chunks.push(buf.subarray(offset, Math.min(offset + MEDIA_CHUNK_BYTES, buf.length)).toString("base64"));
  }
  await D1().prepare("DELETE FROM media_chunks WHERE name = ?").bind(safe).run();
  await D1().prepare("DELETE FROM media_meta WHERE name = ?").bind(safe).run();
  await D1().prepare(
    "INSERT INTO media_meta(name,content_type,size,chunk_count,updated_at) VALUES(?,?,?,?,datetime('now'))"
  ).bind(safe, contentType, buf.length, chunks.length).run();
  for (let i = 0; i < chunks.length; i++) {
    await D1().prepare(
      "INSERT INTO media_chunks(name,chunk_index,chunk_data) VALUES(?,?,?)"
    ).bind(safe, i, chunks[i]).run();
  }
}

async function putMedia(name, data, contentType = mimeFor(name)) {
  await ensureSchema();
  const safe = path.basename(String(name || ""));
  if (!safe || safe !== name) throw new Error("invalid-media-name");
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);

  if (arvanConfig()) {
    try {
      await putArvanObject(safe, buf, contentType, 15000);
      await D1().prepare("DELETE FROM media_chunks WHERE name = ?").bind(safe).run();
      await D1().prepare("DELETE FROM media_meta WHERE name = ?").bind(safe).run();
      await D1().prepare(
        "INSERT INTO media_meta(name,content_type,size,chunk_count,updated_at) VALUES(?,?,?,?,datetime('now'))"
      ).bind(safe, contentType, buf.length, 0).run();
      await putState("arvan_last_success", new Date().toISOString());
      await putState("arvan_last_error", "");
      return;
    } catch (err) {
      const message = String(err?.message || err).slice(0, 500);
      console.error("arvan-put-fallback", safe, message);
      await putState("arvan_last_error", message);
    }
  }

  await putMediaD1(safe, buf, contentType);
}

async function getMedia(name) {
  await ensureSchema();
  const safe = path.basename(String(name || ""));
  if (!safe || safe !== name) return null;
  const meta = await D1().prepare(
    "SELECT name,content_type,size,chunk_count FROM media_meta WHERE name = ? LIMIT 1"
  ).bind(safe).first();
  if (!meta) return null;

  if (Number(meta.chunk_count || 0) === 0 && arvanConfig()) {
    try {
      const remote = await getArvanObject(safe);
      if (!remote) return null;
      return {
        name: safe,
        contentType: String(meta.content_type || remote.contentType || mimeFor(safe)),
        size: Number(remote.size || meta.size || 0),
        data: remote.data
      };
    } catch (err) {
      console.error("arvan-get", safe, String(err?.message || err));
      return null;
    }
  }

  const rows = await D1().prepare(
    "SELECT chunk_data FROM media_chunks WHERE name = ? ORDER BY chunk_index ASC"
  ).bind(safe).all();
  const parts = (rows.results || []).map(r => Buffer.from(String(r.chunk_data || ""), "base64"));
  return {
    name: safe,
    contentType: String(meta.content_type || mimeFor(safe)),
    size: Number(meta.size || 0),
    data: Buffer.concat(parts)
  };
}

async function listMedia() {
  await ensureSchema();
  const rows = await D1().prepare(
    "SELECT name,content_type,size,chunk_count FROM media_meta ORDER BY name ASC"
  ).all();
  return rows.results || [];
}

async function deleteMedia(names) {
  await ensureSchema();
  for (const raw of Array.isArray(names) ? names : [names]) {
    const safe = path.basename(String(raw || ""));
    if (!safe || safe !== raw) continue;
    if (arvanConfig()) {
      try { await deleteArvanObject(safe); }
      catch (err) { console.error("arvan-delete", safe, String(err?.message || err)); }
    }
    await D1().prepare("DELETE FROM media_chunks WHERE name = ?").bind(safe).run();
    await D1().prepare("DELETE FROM media_meta WHERE name = ?").bind(safe).run();
  }
}

async function clearMedia() {
  await ensureSchema();
  if (arvanConfig()) {
    const rows = await D1().prepare("SELECT name FROM media_meta ORDER BY name ASC").all();
    for (const row of rows.results || []) {
      const safe = path.basename(String(row.name || ""));
      if (!safe) continue;
      try { await deleteArvanObject(safe); }
      catch (err) { console.error("arvan-clear-delete", safe, String(err?.message || err)); }
    }
  }
  await D1().prepare("DELETE FROM media_chunks").run();
  await D1().prepare("DELETE FROM media_meta").run();
}

async function migrateLegacyMediaBatch(limit = 2) {
  await ensureSchema();
  if (!arvanConfig()) return { migrated: 0, pending: null };
  const rows = await D1().prepare(
    "SELECT name,content_type,size,chunk_count FROM media_meta WHERE chunk_count > 0 ORDER BY updated_at ASC LIMIT ?"
  ).bind(Math.max(1, Math.min(10, Number(limit || 2)))).all();
  let migrated = 0;
  for (const row of rows.results || []) {
    const safe = path.basename(String(row.name || ""));
    if (!safe) continue;
    try {
      const media = await getMedia(safe);
      if (!media || !media.data?.length) continue;
      await putArvanObject(safe, media.data, media.contentType || mimeFor(safe), 30000);
      await D1().prepare("DELETE FROM media_chunks WHERE name = ?").bind(safe).run();
      await D1().prepare(
        "UPDATE media_meta SET chunk_count = 0, updated_at = datetime('now') WHERE name = ?"
      ).bind(safe).run();
      migrated++;
      await putState("arvan_last_success", new Date().toISOString());
      await putState("arvan_last_error", "");
    } catch (err) {
      const message = String(err?.message || err).slice(0, 500);
      console.error("arvan-migrate", safe, message);
      await putState("arvan_last_error", message);
    }
  }
  const pendingRow = await D1().prepare(
    "SELECT COUNT(*) AS count FROM media_meta WHERE chunk_count > 0"
  ).first();
  const pending = Number(pendingRow?.count || 0);
  await putState("arvan_media_pending", String(pending));
  await putState("arvan_media_last_migrated", String(migrated));
  if (migrated) await putState("arvan_media_last_run", new Date().toISOString());
  return { migrated, pending };
}

async function hydrateBackups() {
  ensureDirs();
  const rows = await D1().prepare("SELECT key,value FROM app_state WHERE key >= 'backup:' AND key < 'backup;' ORDER BY updated_at DESC LIMIT 30").all();
  for (const row of rows.results || []) {
    const name = String(row.key || "").slice("backup:".length);
    const safe = path.basename(name);
    if (!safe || safe !== name || !safe.endsWith(".json")) continue;
    fs.writeFileSync(path.join(BACKUP_DIR, safe), String(row.value || ""), "utf8");
  }
}

async function hydrateBackupManifest() {
  ensureDirs();
  const rows = await D1().prepare(
    "SELECT key,length(value) AS size,updated_at FROM app_state WHERE key >= 'backup:' AND key < 'backup;' ORDER BY updated_at DESC LIMIT 12"
  ).all();
  const manifest = (rows.results || []).map(row => ({
    name: String(row.key || "").slice("backup:".length),
    size: Number(row.size || 0),
    updatedAt: row.updated_at ? new Date(String(row.updated_at).replace(" ","T")+"Z").toISOString() : new Date().toISOString()
  })).filter(x => x.name && path.basename(x.name) === x.name && x.name.endsWith(".json"));
  fs.writeFileSync(BACKUP_MANIFEST_FILE, JSON.stringify(manifest), "utf8");
}

async function persistBackups() {
  ensureDirs();
  const names = fs.readdirSync(BACKUP_DIR).filter(x => x.endsWith(".json")).slice(-30);
  for (const name of names) {
    const value = fs.readFileSync(path.join(BACKUP_DIR, name), "utf8");
    await putState("backup:" + name, value);
  }
  // Retention is enforced inside D1. We never hydrate or compare every historical
  // backup during a normal request, which keeps editor saves and cron ticks light.
  await D1().prepare(
    "DELETE FROM app_state WHERE key IN (SELECT key FROM app_state WHERE key >= 'backup:' AND key < 'backup;' ORDER BY updated_at DESC LIMIT -1 OFFSET 30)"
  ).run();
}

async function hydrateState({ includeUploads = false, includeBackups = false, includeAnalytics = false } = {}) {
  ensureDirs();
  const [dbText, analyticsText] = await Promise.all([
    getState("db"),
    includeAnalytics ? getState("analytics") : Promise.resolve("")
  ]);
  if (dbText) fs.writeFileSync(DB_FILE, dbText, "utf8");
  if (includeAnalytics && analyticsText) fs.writeFileSync(ANALYTICS_FILE, analyticsText, "utf8");
  if (includeBackups) await hydrateBackups();

  if (includeUploads) {
    const items = await listMedia();
    for (const item of items) {
      const media = await getMedia(item.name);
      if (!media) continue;
      fs.writeFileSync(path.join(UPLOAD_DIR, path.basename(item.name)), media.data);
      uploadedMediaHashes.set(item.name,await sha256Hex(media.data));
    }
  }
  return { dbText: dbText || "", analyticsText: analyticsText || "", analyticsLoaded: includeAnalytics };
}

async function uploadTempFiles(onlyNames = null) {
  ensureDirs();
  const requested = onlyNames ? [...new Set(onlyNames.map(x=>path.basename(String(x||""))).filter(Boolean))] : fs.readdirSync(UPLOAD_DIR);
  let count = 0;
  for (const name of requested) {
    const file = path.join(UPLOAD_DIR, name);
    if(!fs.existsSync(file))continue;
    const stat=fs.statSync(file);
    if (!stat.isFile()) continue;
    const signature=String(stat.size)+":"+String(Math.trunc(stat.mtimeMs));
    if(uploadedMediaSignatures.get(name)===signature)continue;
    const data = fs.readFileSync(file);
    const hash=await sha256Hex(data);
    if(uploadedMediaHashes.get(name)===hash){
      uploadedMediaSignatures.set(name,signature);
      continue;
    }
    await putMedia(name, data, mimeFor(name));
    uploadedMediaHashes.set(name,hash);
    uploadedMediaSignatures.set(name,signature);
    count++;
  }
  return count;
}

async function flushState(before, request, response) {
  ensureDirs();
  const afterDbText = fs.existsSync(DB_FILE) ? fs.readFileSync(DB_FILE, "utf8") : "";
  const afterAnalyticsText = before.analyticsLoaded && fs.existsSync(ANALYTICS_FILE) ? fs.readFileSync(ANALYTICS_FILE, "utf8") : "";

  // Persist media first so a queued publication never points at missing files.
  let committedDb=safeJson(afterDbText,{});
  if (before.analyticsLoaded && afterAnalyticsText && afterAnalyticsText !== before.analyticsText) await putState("analytics", afterAnalyticsText);

  const url = new URL(request.url);
  const restored = request.method === "POST" &&
    url.pathname === "/admin/backup/restore" &&
    response.status >= 300 && response.status < 400 &&
    String(response.headers.get("location") || "").includes("restored=1");

  if (restored) {
    await clearMedia();
    uploadedMediaHashes.clear();
    uploadedMediaSignatures.clear();
    await uploadTempFiles();
  } else if(request.method!=="GET"&&request.method!=="HEAD") {
    const oldRefs=uploadRefsFromText(before.dbText||"");
    const newRefs=uploadRefsFromText(afterDbText||"");
    const added=[...newRefs].filter(name=>!oldRefs.has(name));
    if(added.length)await uploadTempFiles(added);
  }
  if (afterDbText && afterDbText !== before.dbText) {
    committedDb=await publishing.commitChanges(D1(),safeJson(before.dbText,{}),committedDb);
    fs.writeFileSync(DB_FILE,JSON.stringify(committedDb),"utf8");
    // The public index refreshes on the 5-minute cron; a save asks for an earlier refresh in its own delivery.
    try{await requestIndexRefresh();}catch{}
  }

  if (before.dbText && afterDbText) {
    const oldRefs = uploadRefsFromText(before.dbText);
    const newRefs = uploadRefsFromText(JSON.stringify(committedDb));
    const removed = [...oldRefs].filter(x => !newRefs.has(x));
    if (removed.length) await deleteMedia(removed);
  }

  return { beforeDb: safeJson(before.dbText, {}), afterDb: committedDb };
}

function isAuthorizedMigration(request) {
  const token = String(env.MIGRATION_TOKEN || "");
  if (!token) return false;
  return request.headers.get("authorization") === "Bearer " + token;
}

async function sha256Hex(buffer) {
  const hash = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(hash)].map(x => x.toString(16).padStart(2, "0")).join("");
}

async function migrationPage() {
  const done = await getState("migration_complete");
  const disabled = done === "1";
  const body = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>انتقال آزمایشی نبض ساردو</title><style>body{font-family:system-ui;background:#0d1015;color:#f5f1e8;margin:0;padding:32px}.box{max-width:720px;margin:auto;background:#151922;border:1px solid #343b49;border-radius:20px;padding:24px}h1{font-size:24px}.ok{color:#9fe3b1}.warn{color:#f2cd78}input,button{width:100%;box-sizing:border-box;margin-top:14px;padding:14px;border-radius:12px;border:1px solid #394152;background:#0f131a;color:#fff}button{background:#b48a3c;border:0;font-weight:700;cursor:pointer}button:disabled{opacity:.45;cursor:not-allowed}pre{white-space:pre-wrap;background:#0b0e13;padding:12px;border-radius:10px;min-height:48px}</style></head><body><div class="box"><h1>انتقال آزمایشی نبض ساردو به Cloudflare</h1><p>این صفحه فقط فایل بکاپ تأییدشده امروز را می‌پذیرد. سایت Railway هیچ تغییری نمی‌کند.</p>${disabled?'<p class="ok">انتقال این نسخه قبلاً انجام شده و مسیر Import بسته است.</p>':'<p class="warn">فایل nabezsardo-backup-2026-09-21.json را انتخاب کن و «انتقال کپی» را بزن.</p><input id="file" type="file" accept=".json,application/json"><button id="go">انتقال کپی</button>'}<pre id="out"></pre></div><script>const go=document.getElementById("go"),file=document.getElementById("file"),out=document.getElementById("out");if(go)go.onclick=async()=>{if(!file.files[0]){out.textContent="فایل را انتخاب کن.";return}go.disabled=true;out.textContent="در حال انتقال کپی...";try{const b=await file.files[0].arrayBuffer();const r=await fetch("/__migration/import",{method:"POST",headers:{"content-type":"application/json"},body:b});const j=await r.json().catch(()=>({ok:false,error:"HTTP "+r.status}));out.textContent=j.ok?("انجام شد — خبرها: "+j.articles+" | فایل‌ها: "+j.uploads):("خطا: "+(j.error||r.status));}catch(e){out.textContent="خطا: "+e.message}finally{go.disabled=false}};</script></body></html>`;
  return new Response(body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

async function syncPush(request) {
  const supplied = String(request.headers.get("x-nabzesardo-sync") || "");
  if (!supplied) return Response.json({ ok: false, error: "missing-sync-token" }, { status: 401 });
  const suppliedHash = await sha256Hex(new TextEncoder().encode(supplied));
  if (suppliedHash !== SYNC_TOKEN_SHA256) {
    return Response.json({ ok: false, error: "invalid-sync-token" }, { status: 403 });
  }
  let payload;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ ok: false, error: "invalid-json" }, { status: 400 });
  }
  if (!payload || payload.format !== "nabezsardo-full-backup" || payload.version !== 1 || !payload.db) {
    return Response.json({ ok: false, error: "invalid-backup" }, { status: 400 });
  }

  if (payload.runtimeAuth && payload.runtimeAuth.version === 1 && payload.runtimeAuth.user && payload.runtimeAuth.salt && payload.runtimeAuth.verifier) {
    await putState("admin_auth", JSON.stringify(payload.runtimeAuth));
  }
  if (payload.runtimeSecrets && payload.runtimeSecrets.version === 1 && payload.runtimeSecrets.wrappedKey && payload.runtimeSecrets.data) {
    await putState("runtime_secrets", JSON.stringify(payload.runtimeSecrets));
  }
  if (isPrimary()) {
    return Response.json({ ok: true, skippedData: true, refreshedRuntime: true, primary: true, syncedAt: new Date().toISOString() });
  }

  await putState("db", JSON.stringify(payload.db, null, 2));
  if (typeof payload.analytics === "string" && payload.analytics.trim()) {
    await putState("analytics", payload.analytics);
  }
  await clearMedia();

  let uploaded = 0;
  for (const item of Array.isArray(payload.uploads) ? payload.uploads : []) {
    const name = path.basename(String(item.name || ""));
    if (!name || name !== item.name || !item.data) continue;
    const data = Buffer.from(item.data, "base64");
    await putMedia(name, data, mimeFor(name));
    uploaded++;
  }

  const stamp = new Date().toISOString();
  await putState("last_sync_at", stamp);
  await putState("last_sync_source", "railway");
  await putState("last_sync_articles", String(Array.isArray(payload.db.articles) ? payload.db.articles.length : 0));
  await putState("last_sync_uploads", String(uploaded));

  return Response.json({
    ok: true,
    syncedAt: stamp,
    articles: Array.isArray(payload.db.articles) ? payload.db.articles.length : 0,
    uploads: uploaded
  });
}

async function importBackup(request) {
  const done = await getState("migration_complete");
  if (done === "1") return Response.json({ ok: false, error: "migration-already-complete" }, { status: 409 });

  const raw = await request.arrayBuffer();
  const digest = await sha256Hex(raw);
  if (digest !== EXPECTED_BACKUP_SHA256) {
    return Response.json({ ok: false, error: "backup-checksum-mismatch" }, { status: 403 });
  }

  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return Response.json({ ok: false, error: "invalid-json" }, { status: 400 });
  }
  if (!payload || payload.format !== "nabezsardo-full-backup" || payload.version !== 1 || !payload.db) {
    return Response.json({ ok: false, error: "invalid-backup" }, { status: 400 });
  }

  await putState("db", JSON.stringify(payload.db, null, 2));
  await clearMedia();

  let uploaded = 0;
  for (const item of Array.isArray(payload.uploads) ? payload.uploads : []) {
    const name = path.basename(String(item.name || ""));
    if (!name || name !== item.name || !item.data) continue;
    const data = Buffer.from(item.data, "base64");
    await putMedia(name, data, mimeFor(name));
    uploaded++;
  }

  await putState("migration_complete", "1");
  await putState("migration_source_sha256", digest);

  return Response.json({
    ok: true,
    articles: Array.isArray(payload.db.articles) ? payload.db.articles.length : 0,
    uploads: uploaded,
    checksum: digest
  });
}

async function exportBackup(request) {
  if (!isAuthorizedMigration(request)) return new Response("Unauthorized", { status: 401 });
  const dbText = await getState("db");
  const db = safeJson(dbText, null);
  if (!db) return Response.json({ ok: false, error: "no-db" }, { status: 404 });

  const uploads = [];
  for (const item of await listMedia()) {
    if (Number(item.size || 0) > 12 * 1024 * 1024) continue;
    const media = await getMedia(item.name);
    if (!media) continue;
    uploads.push({
      name: item.name,
      data: media.data.toString("base64")
    });
  }

  return Response.json({
    format: "nabezsardo-full-backup",
    version: 1,
    createdAt: new Date().toISOString(),
    db,
    uploads
  });
}

async function serveUpload(name,request=null,ctx=null) {
  const safe = path.basename(name);
  if (!safe || safe !== name) return new Response("Not found", { status: 404 });
  const range=String(request?.headers?.get("range")||"");
  const cache = caches.default;
  const cacheKey = new Request("https://media.nabzesardo.invalid/uploads/" + encodeURIComponent(safe));
  if(!range){
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  }
  const media = await getMedia(safe);
  if (!media) return new Response("Not found", { status: 404 });
  const total=media.data.length;
  const baseHeaders=new Headers({
    "content-type": media.contentType,
    "cache-control": "public, max-age=31536000, immutable",
    "accept-ranges":"bytes",
    "x-content-type-options":"nosniff"
  });
  if(range){
    const m=range.match(/^bytes=(\d*)-(\d*)$/i);
    if(!m)return new Response(null,{status:416,headers:{...Object.fromEntries(baseHeaders),"content-range":"bytes */"+total}});
    let start=m[1]?Number(m[1]):null,end=m[2]?Number(m[2]):null;
    if(start===null){
      const suffix=Math.max(1,Math.min(total,end||0));
      start=Math.max(0,total-suffix);end=total-1;
    }else{
      if(!Number.isFinite(start)||start<0||start>=total)return new Response(null,{status:416,headers:{...Object.fromEntries(baseHeaders),"content-range":"bytes */"+total}});
      end=Number.isFinite(end)?Math.min(end,total-1):total-1;
      if(end<start)return new Response(null,{status:416,headers:{...Object.fromEntries(baseHeaders),"content-range":"bytes */"+total}});
    }
    const chunk=media.data.subarray(start,end+1);
    baseHeaders.set("content-length",String(chunk.length));
    baseHeaders.set("content-range","bytes "+start+"-"+end+"/"+total);
    return new Response(chunk,{status:206,headers:baseHeaders});
  }
  baseHeaders.set("content-length",String(total));
  const response = new Response(media.data, { headers:baseHeaders });
  // Do not block the first reader on a cache write, or fail the image on a cache error.
  const put=cache.put(cacheKey,response.clone()).catch(()=>{});
  if(ctx)ctx.waitUntil(put);else await put;
  return response;
}

async function serveAsset(request, pathname) {
  if (pathname === "/hero-mosque.jpg") {
    const persisted = await getMedia("hero-mosque-hq.jpg");
    if (persisted) {
      const headers = new Headers({
        "content-type": persisted.contentType,
        "content-length": String(persisted.data.length),
        "cache-control": "public, max-age=3600"
      });
      return new Response(persisted.data, { headers });
    }
  }
  const u = new URL(request.url);
  let assetResponse;
  if (pathname.startsWith("/assets/")) {
    assetResponse = await env.ASSETS.fetch(new Request(u, request));
    if (!assetResponse.ok) {
      u.pathname = pathname.slice("/assets".length);
      assetResponse = await env.ASSETS.fetch(new Request(u, request));
    }
  } else if (pathname.startsWith("/src/assets/")) {
    assetResponse = await env.ASSETS.fetch(new Request(u, request));
    if (!assetResponse.ok) {
      u.pathname = "/assets/gemini-design/" + path.basename(pathname);
      assetResponse = await env.ASSETS.fetch(new Request(u, request));
    }
  } else {
    if (pathname === "/hero-mosque.jpg") u.pathname = "/header-mosque-fixed.jpg";
    assetResponse = await env.ASSETS.fetch(new Request(u, request));
    if (!assetResponse.ok && (pathname === "/header-mosque-fixed.jpg" || pathname === "/hero-mosque.jpg")) {
      u.pathname = "/assets/gemini-design/hero_sarduiyeh_highlands_1795255635485.jpg";
      assetResponse = await env.ASSETS.fetch(new Request(u, request));
    }
  }
  if ((request.method !== "GET" && request.method !== "HEAD") || !assetResponse.ok) return assetResponse;
  const headers = new Headers(assetResponse.headers);
  if (u.searchParams.has("v")) {
    headers.set("cache-control", "public, max-age=31536000, immutable");
  } else {
    headers.set("cache-control", "public, max-age=86400, stale-while-revalidate=604800");
  }
  headers.set("x-content-type-options", "nosniff");
  return new Response(assetResponse.body, {
    status: assetResponse.status,
    statusText: assetResponse.statusText,
    headers
  });
}

function decodeHtml(v = "") {
  return String(v)
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function articleLinksFromHtml(html = "") {
  const out = [];
  const seen = new Set();
  const re = /href=["'](\/news\/[^"'?#]+)["']/g;
  let m;
  while ((m = re.exec(String(html)))) {
    const pathValue = m[1];
    if (seen.has(pathValue)) continue;
    seen.add(pathValue);
    out.push(pathValue);
  }
  return out;
}

function uploadLinksFromHtml(html = "") {
  const out = new Set();
  const re = /(?:src|href)=["'](\/uploads\/[^"'?#]+)["']/g;
  let m;
  while ((m = re.exec(String(html)))) out.add(m[1]);
  return [...out];
}

function newsSchemaFromHtml(html = "") {
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(String(html)))) {
    try {
      const data = JSON.parse(decodeHtml(m[1]));
      const list = Array.isArray(data) ? data : [data];
      const news = list.find(x => x && x["@type"] === "NewsArticle");
      if (news) return news;
    } catch {}
  }
  return null;
}

function categoryIdFromArticleHtml(html = "") {
  const nav = String(html).match(/<nav[^>]*class=["'][^"']*article-breadcrumbs[^"']*["'][^>]*>([\s\S]*?)<\/nav>/i);
  const hay = nav ? nav[1] : "";
  const m = hay.match(/href=["']\/category\/([^"']+)["']/i);
  return m ? decodeURIComponent(m[1]) : "";
}

async function syncPublicMedia(sourceBase, paths) {
  let count = 0;
  for (const raw of [...new Set(paths)].slice(0, 24)) {
    try {
      const u = new URL(raw, sourceBase);
      const name = path.basename(decodeURIComponent(u.pathname));
      if (!name) continue;
      const res = await fetch(u.toString(), { headers: { "user-agent": "NabezSardo-Cloudflare-Sync/1.0" } });
      if (!res.ok) continue;
      const data = Buffer.from(await res.arrayBuffer());
      if (!data.length || data.length > 12 * 1024 * 1024) continue;
      await putMedia(name, data, res.headers.get("content-type") || mimeFor(name));
      count++;
    } catch {}
  }
  return count;
}

async function publicPull() {
  if (isPrimary()) return { ok: true, skipped: true, reason: "cloudflare-primary" };
  const sourceBase = String(env.LEGACY_SYNC_SOURCE_URL || "").replace(/\/+$/, "");
  if (!sourceBase) return { ok: true, skipped: true, reason: "legacy-sync-disabled" };
  const previous = await getState("last_public_sync_at");
  if (previous && Date.now() - Date.parse(previous) < 60000) {
    return { ok: true, skipped: true, syncedAt: previous };
  }

  const common = { headers: { "user-agent": "NabezSardo-Cloudflare-Sync/1.0", "cache-control": "no-cache" } };
  const [homeRes, archiveRes] = await Promise.all([
    fetch(sourceBase + "/", common),
    fetch(sourceBase + "/all-news", common)
  ]);
  if (!homeRes.ok || !archiveRes.ok) {
    throw new Error("source-http-" + homeRes.status + "-" + archiveRes.status);
  }

  const [homeHtml, archiveHtml] = await Promise.all([homeRes.text(), archiveRes.text()]);
  if (!homeHtml.includes("نبض ساردو") || !archiveHtml.includes("نبض ساردو")) {
    throw new Error("source-content-validation-failed");
  }

  const db = await loadDbObject();
  db.settings = db.settings || {};
  db.categories = Array.isArray(db.categories) ? db.categories : [];
  db.articles = Array.isArray(db.articles) ? db.articles : [];
  db.contacts = Array.isArray(db.contacts) ? db.contacts : [];
  db.citizens = Array.isArray(db.citizens) ? db.citizens : [];

  const links = [...new Set([
    ...articleLinksFromHtml(homeHtml),
    ...articleLinksFromHtml(archiveHtml)
  ])].slice(0, 15);

  const mediaPaths = new Set([
    ...uploadLinksFromHtml(homeHtml),
    ...uploadLinksFromHtml(archiveHtml)
  ]);

  let syncedArticles = 0;
  for (const articlePath of links) {
    try {
      const articleUrl = new URL(articlePath, sourceBase);
      const res = await fetch(articleUrl.toString(), common);
      if (!res.ok) continue;
      const articleHtml = await res.text();
      const schema = newsSchemaFromHtml(articleHtml);
      if (!schema || !schema.headline) continue;

      const slugEncoded = articleUrl.pathname.replace(/^\/news\//, "");
      const slug = decodeURIComponent(slugEncoded);
      const categoryId = categoryIdFromArticleHtml(articleHtml);
      const existing = db.articles.find(a => a.slug === slug);
      const id = existing?.id || ("sync-" + (await sha256Hex(new TextEncoder().encode(slug))).slice(0, 16));
      const schemaImage = Array.isArray(schema.image) ? schema.image[0] : schema.image;
      let sourceImage = "";
      let sourceImagePath = "";
      if (schemaImage) {
        try {
          const iu = new URL(String(schemaImage), sourceBase);
          sourceImagePath = iu.pathname;
          sourceImage = iu.hostname === new URL(sourceBase).hostname ? iu.pathname : iu.toString();
        } catch {
          sourceImage = String(schemaImage || "");
        }
      }

      const baseArticle = {
        ...(existing || {}),
        id,
        slug,
        title: String(schema.headline || existing?.title || ""),
        lead: String(schema.description || existing?.lead || ""),
        body: existing?.body || String(schema.description || ""),
        bodyHtml: existing?.bodyHtml || "",
        categoryId: categoryId || existing?.categoryId || "",
        author: String(schema.author?.name || existing?.author || "تحریریه نبض ساردو"),
        status: "published",
        publishedAt: schema.datePublished || existing?.publishedAt || existing?.createdAt || new Date().toISOString(),
        updatedAt: schema.dateModified || new Date().toISOString(),
        createdAt: existing?.createdAt || schema.datePublished || new Date().toISOString(),
        featured: existing?.featured === true,
        views: Number(existing?.views || 0)
      };
      const category = db.categories.find(x => x.id === baseArticle.categoryId) || {};
      const smart = await ensureSmartCover({
        article: baseArticle, category, sourceImage, env,
        getMedia, putMedia, sha256Hex
      });
      const next = { ...baseArticle, ...smart };

      if (existing) Object.assign(existing, next);
      else db.articles.unshift(next);

      let storedArticleHtml = articleHtml;
      if (sourceImagePath && next.image && next.image !== sourceImage) {
        storedArticleHtml = storedArticleHtml.split(sourceImagePath).join(next.image);
        storedArticleHtml = storedArticleHtml.split(String(schemaImage)).join(next.image);
      } else if (!sourceImage && next.image) {
        const figure = '<figure class="article-cover-wrap"><div class="cover-frame landscape" data-adaptive-media style="--image-ratio:1.77778"><img class="cover" src="' + next.image + '" alt="" loading="eager" decoding="async" fetchpriority="high"></div><figcaption><span class="lang-fa">کاور خودکار خبر · نبض ساردو</span><span class="lang-en">Automatic news cover · Nabez Sardo</span></figcaption></figure>';
        storedArticleHtml = storedArticleHtml.replace('<div class="article-reading-zone">', figure + '<div class="article-reading-zone">');
      }
      await putState("snapshot_article:" + slug, storedArticleHtml);
      if (sourceImage && !isFallbackSourceImage(sourceImage)) {
        for (const p of uploadLinksFromHtml(articleHtml)) mediaPaths.add(p);
      }
      syncedArticles++;
    } catch (err) {
      console.error("public-sync-article", articlePath, String(err?.message || err));
    }
  }

  await putState("db", JSON.stringify(db, null, 2));
  await putState("snapshot_home", homeHtml);
  await putState("snapshot_archive", archiveHtml);
  const syncedMedia = await syncPublicMedia(sourceBase, [...mediaPaths]);
  const stamp = new Date().toISOString();
  await putState("last_public_sync_at", stamp);
  await putState("last_public_sync_articles", String(syncedArticles));
  await putState("last_public_sync_media", String(syncedMedia));
  return { ok: true, syncedAt: stamp, articles: syncedArticles, media: syncedMedia, discovered: links.length };
}

async function publicSyncStatus() {
  const [at, articles, media] = await Promise.all([
    getState("last_public_sync_at"),
    getState("last_public_sync_articles"),
    getState("last_public_sync_media")
  ]);
  const db = await loadDbObject();
  const monitorState=newsMonitor.snapshot(db);
  const runtimeSecrets = await decryptRuntimeSecrets();
  const analyticsState = safeJson(await getState("analytics"), {});
  const auto = (db.articles || []).filter(a => a.imageAuto === true);
  const storageCfg = arvanConfig();
  const storageProbe = await probeArvan();
  const legacyRow = await D1().prepare("SELECT COUNT(*) AS count FROM media_meta WHERE chunk_count > 0").first();
  const [arvanLastSuccess, arvanLastError, backupAt, backupObject, backupBytes, backupError, weeklyAt, weeklyKey, weeklyBytes, weeklyError, usage] = await Promise.all([
    getState("arvan_last_success"),
    getState("arvan_last_error"),
    getState("arvan_backup_at"),
    getState("arvan_backup_object"),
    getState("arvan_backup_bytes"),
    getState("arvan_backup_error"),
    getState("site_weekly_backup_at"),
    getState("site_weekly_backup_key"),
    getState("site_weekly_backup_bytes"),
    getState("site_weekly_backup_error"),
    storageUsageStatus()
  ]);
  return {
    ok: true,
    source: "cloudflare-d1+arvan",
    cutoverMode: String(env.CUTOVER_MODE || "cloudflare-only"),
    cloudflarePrimary: isPrimary(),
    railwayDependency: false,
    legacySyncEnabled: Boolean(String(env.LEGACY_SYNC_SOURCE_URL || "").trim()),
    syncedAt: at || null,
    articles: Array.isArray(db.articles) ? db.articles.length : Number(articles || 0),
    media: Number(usage.mediaObjects || media || 0),
    aiCovers: auto.filter(a => a.autoCoverSource === "ai").length,
    templateCovers: auto.filter(a => a.autoCoverSource === "template").length,
    fallbackCovers: auto.filter(a => a.autoCoverSource === "fallback").length,
    adminReady: Boolean(await runtimeAuth()),
    analyticsTotal: Number(analyticsState.allTimePageViews || 0),
    newsMonitor: {
      enabled: monitorState.settings?.enabled !== false,
      autoPublish: monitorState.settings?.autoPublish === true,
      intervalMinutes: Number(monitorState.settings?.intervalMinutes || 15),
      maxPerHour: Number(monitorState.settings?.maxPerHour || 4),
      maxAgeHours: Number(monitorState.settings?.maxAgeHours || 48),
      lastRunAt: monitorState.lastRunAt || null,
      lastRunResult: monitorState.lastRunResult || null,
      counts: monitorState.counts || {},
      sources: (monitorState.sources || []).map(s=>({
        id:s.id,name:s.name,enabled:s.enabled!==false,type:s.type,scope:s.scope,
        lastCheckedAt:s.lastCheckedAt||null,lastSuccessAt:s.lastSuccessAt||null,
        lastDiscovered:Number(s.lastDiscovered||0),lastError:s.lastError||''
      }))
    },
    integrationsReady: {
      telegram: Boolean(runtimeSecrets.TELEGRAM_BOT_TOKEN && runtimeSecrets.TELEGRAM_CHAT_ID),
      rubika: Boolean(runtimeSecrets.RUBIKA_BOT_TOKEN && runtimeSecrets.RUBIKA_CHAT_ID),
      whatsapp: Boolean(runtimeSecrets.WHATSAPP_ACCESS_TOKEN && runtimeSecrets.WHATSAPP_PHONE_NUMBER_ID && runtimeSecrets.WHATSAPP_TO),
      googleVerification: Boolean(runtimeSecrets.GOOGLE_SITE_VERIFICATION)
    },
    fastLoginReady: Boolean(runtimeSecrets.ADMIN_USER && runtimeSecrets.ADMIN_PASS),
    storage: {
      provider: storageCfg ? "arvan" : "d1",
      arvanConfigured: Boolean(storageCfg),
      arvanAuthenticated: Boolean(storageProbe.authenticated),
      probeStatus: storageProbe.status,
      bucket: storageCfg?.bucket || null,
      region: storageCfg?.region || null,
      legacyPending: Number(legacyRow?.count || 0),
      lastSuccessAt: arvanLastSuccess || null,
      lastError: arvanLastError || null
    },
    backup: {
      enabled: Boolean(arvanConfig() && backupCryptoMaterial()),
      encrypted: true,
      retentionDays: 30,
      cadence: "daily",
      lastAt: backupAt || null,
      object: backupObject || null,
      bytes: Number(backupBytes || 0),
      lastError: backupError || null,
      weeklySite: {
        enabled: true,
        cadence: "weekly",
        retentionWeeks: 12,
        lastAt: weeklyAt || null,
        key: weeklyKey || null,
        bytes: Number(weeklyBytes || 0),
        lastError: weeklyError || null
      }
    },
    usage,
    primary: isPrimary()
  };
}

async function prepareDistribution(a) {
  const initial=structuredClone(a);
  const db=safeJson(await getState("db"),{});
  try {
    if(a.autoCoverEnabled===true&&(a.imageAuto===true||isFallbackSourceImage(a.image||""))){
      const category=(db.categories||[]).find(x=>x.id===a.categoryId)||{};
      Object.assign(a,await ensureSmartCover({article:a,category,sourceImage:a.image||"",env,getMedia,putMedia,sha256Hex}));
    }
    if(a.imageAuto&&/\.svg(?:\?|$)/i.test(a.image||"")){
      await ensureRasterSocialImage(a);
    }
  }catch(err){console.error("publication-cover",a.id,String(err?.message||err));}
  await publishing.commitChanges(D1(),{articles:[initial]},{articles:[a]});
  return a;
}
async function queuePublications(db){
  const automatic=automaticDistributionEnabled();
  for(const a of db.articles||[]){
    if(!a.distributionRequest||a.distributionCompletedRequest===a.distributionRequest)continue;
    if(!automatic&&a.distributionManualRequest!==a.distributionRequest)continue;
    await publishing.enqueue(D1(),a);
  }
}
async function suppressPendingAutomaticPublications(){
  if(automaticDistributionEnabled())return false;
  const db=safeJson(await getState("db"),{});
  const beforeArticles=[],afterArticles=[];
  const pausedAt=new Date().toISOString();
  for(const a of db.articles||[]){
    if(!a.distributionRequest||a.distributionCompletedRequest===a.distributionRequest)continue;
    if(a.distributionManualRequest===a.distributionRequest)continue;
    beforeArticles.push(structuredClone(a));
    a.distributionCompletedRequest=a.distributionRequest;
    a.distributionAutoPausedAt=pausedAt;
    afterArticles.push(structuredClone(a));
  }
  if(afterArticles.length){
    await publishing.commitChanges(D1(),{articles:beforeArticles},{articles:afterArticles});
    try{await invalidateFastArticleCache();}catch{} resetPublicDbCache();
  }
  return afterArticles.length>0;
}
async function drainPublications(){
  await applyRuntimeEnv();
  if(!automaticDistributionEnabled()){
    await D1().prepare("CREATE TABLE IF NOT EXISTS publication_jobs(article_id TEXT PRIMARY KEY,request TEXT NOT NULL,status TEXT NOT NULL,distribution TEXT NOT NULL,updated_at INTEGER NOT NULL)").run();
    await D1().prepare("DELETE FROM publication_jobs WHERE status='pending' OR status='running'").run();
  }
  await queuePublications(safeJson(await getState("db"),{}));
  await publishing.drain(D1(),{
    read:async id=>(safeJson(await getState("db"),{}).articles||[]).find(a=>a.id===id),
    prepare:prepareDistribution,
    dispatch:social.dispatch,
    persist:async(a,patch)=>{
      await publishing.commitChanges(D1(),{articles:[a]},{articles:[{...a,...patch}]});
    }
  });
}

async function refreshOpinionSocialWording(){
  await applyRuntimeEnv();
  const db=safeJson(await getState("db"),{});
  const beforeArticles=[],afterArticles=[];
  for(const a of db.articles||[]){
    if(a.status!=='published'||String(a.categoryId||'')!=='opinion')continue;
    if(Number(a.socialWordingVersion||0)>=2)continue;
    beforeArticles.push(structuredClone(a));
    let result={telegram:{status:'skipped'},rubika:{status:'skipped'}};
    try{result=await social.updateExisting(a);}
    catch(err){result={error:String(err&&err.message||err)};}
    a.socialWordingVersion=2;
    a.socialWordingRefresh={version:2,at:new Date().toISOString(),result};
    afterArticles.push(structuredClone(a));
  }
  if(afterArticles.length){
    await publishing.commitChanges(D1(),{articles:beforeArticles},{articles:afterArticles});
    try{invalidateFastArticleCache();}catch{} resetPublicDbCache();
  }
  return afterArticles.length>0;
}

async function handleCloudflareAdminLogin(request) {
  const auth = await runtimeAuth();
  if (!auth) return new Response("Cloudflare admin authentication is not ready.", { status: 503 });
  const clone = request.clone();
  let fields;
  try {
    fields = new URLSearchParams(await clone.text());
  } catch {
    return new Response("Invalid login request.", { status: 400 });
  }
  const ok = await verifyRuntimePassword(fields.get("username"), fields.get("password"));
  const isGemini = new URL(request.url).searchParams.get("gemini") === "1";
  if (!ok) return Response.redirect(new URL(isGemini ? "/admin/login?gemini=1&error=1" : "/admin/login?error=1", request.url).toString(), 302);
  const body = new URLSearchParams({ username: String(auth.user), password: String(auth.verifier) }).toString();
  const headers = new Headers(request.headers);
  headers.set("content-type", "application/x-www-form-urlencoded");
  headers.delete("content-length");
  return handleApp(new Request(request.url, { method: "POST", headers, body, redirect: "manual" }));
}

let liveNonNewsCleanupEnsured=false;
async function ensureLiveNonNewsCleanup(){
  if(liveNonNewsCleanupEnsured)return;
  const marker=await getState("live_nonnews_cleanup_v15");
  if(marker==="1"){liveNonNewsCleanupEnsured=true;return;}
  const raw=await getState("db");
  if(!raw){return;}
  const before=safeJson(raw,{settings:{},categories:[],articles:[],contacts:[],citizens:[]});
  const after=structuredClone(before);
  newsMonitor.ensure(after);
  store.normalizeEditorialDb(after);
  const beforeCount=Array.isArray(before.articles)?before.articles.length:0;
  const afterCount=Array.isArray(after.articles)?after.articles.length:0;
  if(JSON.stringify(before)!==JSON.stringify(after)){
    await publishing.commitChanges(D1(),before,after);
    try{await invalidateFastArticleCache();}catch{}
    resetPublicDbCache();
  }
  await putState("live_nonnews_cleanup_v15","1");
  const quarantined=Number(after.newsMonitor?.nonNewsPolicyQuarantinedCount||0);
  console.log("live-nonnews-cleanup-v15","quarantined="+String(quarantined),"removed="+String(Math.max(0,beforeCount-afterCount)));
  liveNonNewsCleanupEnsured=true;
}

let privacyCleanupEnsured=false;
async function ensurePrivacyCleanup(){
  if(privacyCleanupEnsured)return;
  const done=await getState("privacy_cleanup_v1");
  if(done==="1"){privacyCleanupEnsured=true;return;}
  const raw=await getState("db");
  const before=safeJson(raw,null);
  if(!before||typeof before!=="object"){privacyCleanupEnsured=true;return;}
  const after=structuredClone(before);
  const cutoff=Date.now()-180*24*60*60*1000;
  const removedMedia=[];
  after.citizens=(Array.isArray(after.citizens)?after.citizens:[]).filter(item=>{
    if(item&&Object.prototype.hasOwnProperty.call(item,"rewardCard"))delete item.rewardCard;
    const keep=(Date.parse(item?.createdAt||"")||Date.now())>=cutoff;
    if(!keep&&item?.mediaUrl)removedMedia.push(path.basename(String(item.mediaUrl)));
    return keep;
  });
  after.contacts=(Array.isArray(after.contacts)?after.contacts:[]).filter(item=>(Date.parse(item?.createdAt||"")||Date.now())>=cutoff);
  if(JSON.stringify(before)!==JSON.stringify(after)){
    await publishing.commitChanges(D1(),before,after);
    for(const name of removedMedia){try{await deleteMedia(name);}catch{}}
    try{await invalidateFastArticleCache();}catch{} resetPublicDbCache();
  }
  await putState("privacy_cleanup_v1","1");
  privacyCleanupEnsured=true;
}

let cutoverBackupEnsured=false;
async function ensureCutoverBackup() {
  if(cutoverBackupEnsured)return;
  const done = await getState("cutover_backup_created");
  if (done === "1") {cutoverBackupEnsured=true;return;}
  const dbText = await getState("db");
  if (!dbText) return;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  await putState("backup:cutover-" + stamp + ".json", dbText);
  await putState("cutover_backup_created", "1");
  cutoverBackupEnsured=true;
}

let primaryHousekeepingEnsured=false;
async function ensurePrimaryHousekeeping(){
  if(primaryHousekeepingEnsured)return;
  // Most isolates start against an already migrated database. Verify all
  // three persisted markers in one read. Missing markers use the original
  // ordered setup, including schema creation on a fresh installation.
  const markers=await D1().prepare(
    "SELECT COUNT(*) AS done FROM app_state WHERE value='1' AND key IN ('cutover_backup_created','privacy_cleanup_v1','live_nonnews_cleanup_v15')"
  ).first().catch(()=>null);
  if(Number(markers?.done)===3){
    primaryHousekeepingEnsured=true;
    return;
  }
  await ensureCutoverBackup();
  await ensurePrivacyCleanup();
  await ensureLiveNonNewsCleanup();
  primaryHousekeepingEnsured=true;
}

function handleApp(request){return withLocalState(()=>handleAppSerial(request));}
async function handleAppSerial(request) {
  const url = new URL(request.url);
  if (!isPrimary() && String(env.PREVIEW_READONLY || "") === "1" && url.pathname.startsWith("/admin")) {
    return new Response("Preview admin is disabled until migration verification is complete.", { status: 403 });
  }
  if((request.method==="GET"||request.method==="HEAD")&&/^\/(?:n|news)\//.test(url.pathname)){
    await ensureSocialPreviewForPath(url.pathname);
  }
  const includeUploads = request.method === "GET" && url.pathname === "/admin/backup/download";
  const backupMutation = request.method === "POST" && (url.pathname === "/admin/backup/create" || url.pathname === "/admin/backup/restore");
  const includeBackupManifest = request.method === "GET" && url.pathname === "/admin";
  const before = await hydrateState({ includeUploads, includeBackups: false });
  if (includeBackupManifest) await hydrateBackupManifest();
  if(request.method==="GET"&&url.pathname==="/admin"){
    try{globalThis.__NABEZ_ANALYTICS_SNAPSHOT=await trafficSnapshotFast();}
    catch(err){console.error("admin-fast-analytics",String(err?.message||err));}
  }
  await ensureAppServer();
  const response = await handleAsNodeRequest(PORT, request);
  const states = await flushState(before, request, response);
  if (backupMutation) await persistBackups();
  return response;
}

// Derived public index (src/public-index.mjs): rebuilt from the 'db' row by the scheduled refresh, incrementally
// and in bounded chunks. It only writes pub:v1:* rows; the editorial document is never modified.
async function runPublicIndexRefresh({force=false}={}){
  if(String(env.PUBLIC_INDEX_DISABLED||"")==="1"||!D1())return {ok:false,reason:"disabled"};
  try{
    await ensureSchema();
    // Illustration names are read only when the refresh actually rebuilds (not on the skip path).
    const artNames=()=>publishedArt(D1()).catch(()=>new Set());
    const out=await refreshPublicIndex({DB:D1(),artNames,turnstileKey:String(env.TURNSTILE_SITE_KEY||""),force});
    if(out&&!out.skipped){
      resetPublicIndexMemo();
      console.log("public-index",JSON.stringify(out.stats||out.reason||{}),out.meta?.complete?"complete":"partial");
    }
    return out;
  }catch(err){
    console.error("public-index-refresh",String(err?.stack||err?.message||err).slice(0,400));
    return {ok:false,error:String(err?.message||err)};
  }
}

async function renderMissingNewsArt(){
  if(!env.AI || String(env.DISABLE_EDITORIAL_ART||"")==="1")return;
  // Newest 60 public stories as summaries: from the public index when ready (no snapshot), else the snapshot.
  const index=await publicIndexOrNull();
  const articles=index
    ?index.articles.slice(0,60).map(a=>{const x={};for(const k of Object.keys(a))if(k[0]!=="_"&&k!=="illustrationUrl")x[k]=a[k];x.body={fa:[],en:[]};return x;})
    :(await getPublicSnapshot()).publishedList.slice(0,60).map(a=>geminiBridge.mapArticle(a,{summary:true}));
  const created=await generateOne({db:D1(),ai:env.AI,articles,save:putMedia});
  if(created){
    resetPublicDbCache();
    await invalidateFastArticleCache();
  }
}

/* Free-plan CPU: most one-minute ticks have nothing to do (no monitor source due, nothing scheduled, nothing to
   distribute), yet the full path hydrates and parses the 2.3 MB document several times and loads the Node app,
   which exceeds the CPU limit on every run. D1 answers these three questions with json_extract/json_each on its
   side; the Worker parses only the small monitor state. Any doubt or error runs the full, unchanged path. */
async function maintenancePrecheck(){
  try{
    // Free-plan D1 reads: this query reads ONE row (json_extract only, no json_each). The article counters
    // (scheduled, due, waiting for distribution) come from docStats(), which walks the articles once and only when
    // the document's stamp (updated_at + length) changed, instead of three json_each passes on every tick.
    const row=await D1().prepare(
      "SELECT json_extract(value,'$.newsMonitor.monitorRecoveryVersion') AS mrv, json_type(value,'$.categories') AS ct,"+
      " json_extract(value,'$.newsMonitor.regionalCadenceVersion') AS rcv, json_extract(value,'$.newsMonitor.settings') AS settings,"+
      " json_extract(value,'$.newsMonitor.sources') AS sources, updated_at AS at, length(value) AS len"+
      " FROM app_state WHERE key='db'"
    ).first();
    if(!row)return {monitorIdle:false,scheduled:true,scheduledDue:true,distributionIdle:false,leanReady:false};
    const stats=await docStats(D1(),stampOf(row));
    if(!stats)return {monitorIdle:false,scheduled:true,scheduledDue:true,distributionIdle:false,leanReady:false};
    const parse=v=>{if(v===null||v===undefined)return v;try{return JSON.parse(v);}catch{return undefined;}};
    const nm={monitorRecoveryVersion:row.mrv,regionalCadenceVersion:row.rcv,settings:parse(row.settings),sources:parse(row.sources)};
    const reason=nm.settings===undefined||nm.sources===undefined?"":newsMonitor.idleReason({newsMonitor:nm,categoriesIsArray:row.ct==="array"},Date.now());
    let jobs=1;
    try{
      // idx_publication_jobs_status (cloudflare/read-indexes.sql) turns this into an index range read.
      const j=await D1().prepare("SELECT COUNT(*) AS n FROM publication_jobs WHERE status='pending' OR (status='running' AND updated_at<?)").bind(Date.now()-10*60*1000).first();
      jobs=Number(j?.n||0);
    }catch{jobs=1;}
    // The lean intake step needs the same migrated monitor state tick() treats as eligible for its fast path.
    const leanReady=Boolean(nm.monitorRecoveryVersion&&row.ct==="array"&&nm.regionalCadenceVersion&&Array.isArray(nm.sources)&&nm.sources.length&&nm.settings);
    return {monitorIdle:Boolean(reason),reason,scheduled:Number(stats.scheduled||0)>0,scheduledDue:scheduledDueFrom(stats),distributionIdle:Number(stats.distribution||0)===0&&jobs===0,leanReady,settings:nm.settings||null,stats};
  }catch(err){
    console.error("maintenance-precheck",String(err?.message||err).slice(0,200));
    return {monitorIdle:false,scheduled:true,scheduledDue:true,distributionIdle:false,leanReady:false};
  }
}
async function legacyBackgroundMaintenance(preIn){
  const pre=preIn||(String(env.MAINTENANCE_PRECHECK_DISABLED||"")==="1"?{monitorIdle:false,scheduled:true,distributionIdle:false}:await maintenancePrecheck());
  if(!pre.monitorIdle||pre.scheduled)await withLocalState(async()=>{
    let before=await hydrateState({includeBackups:false});
    await ensureAppServer();
    const input=JSON.parse(before.dbText||"null");
    if(!Array.isArray(input?.articles))throw new Error("missing-newsroom-state");
    const hasScheduled=input.articles.some(a=>a?.status==="scheduled"&&a.scheduledAt&&Date.parse(a.scheduledAt)<=Date.now());
    // Fast path for a monitor-only scan. Compare the exact input at commit
    // time so a concurrent editor, publication or manual run always wins.
    const saveScan=async state=>{
      if(hasScheduled||state!==input||!before.dbText)return false;
      const next=JSON.stringify(state);
      let result;
      try{
        result=await D1().prepare("UPDATE app_state SET value=?,updated_at=datetime('now') WHERE key='db' AND value=?")
          .bind(next,before.dbText).run();
      }catch{return false;}
      if(result.meta?.changes!==1)return false;
      before={...before,dbText:next};
      fs.writeFileSync(DB_FILE,next,"utf8");
      return true;
    };
    let changed=false;
    const checkpoint=async()=>{
      changed=true;
      const saved=await flushState(before,new Request("https://nabzesardo.ir/__cron",{method:"POST"}),new Response(null,{status:204}));
      before={...before,dbText:JSON.stringify(saved.afterDb)};
    };
    try{
      const scan=await newsMonitor.tick({recover:true,checkpoint,input,saveScan});
      if(scan.scanCommitted)return;
      changed=changed||(scan.reason!=="not-due"&&scan.reason!=="disabled");
    }catch(err){
      changed=true;
      console.error("news-monitor-tick",String(err?.message||err));
    }
    if(!changed&&!hasScheduled&&fs.readFileSync(DB_FILE,"utf8")===before.dbText)return;
    try{if(hasScheduled)await articleTools.schedulerTick();}catch(err){console.error("scheduler-tick",String(err?.message||err));}
    const changes=await flushState(before,new Request("https://nabzesardo.ir/__cron",{method:"POST"}),new Response(null,{status:204}));
    if(JSON.stringify(changes.beforeDb.articles)!==JSON.stringify(changes.afterDb.articles)){resetPublicDbCache();await invalidateFastArticleCache();}
  });
  try{await suppressPendingAutomaticPublications();if(!pre.distributionIdle)await drainPublications();}catch(err){console.error("publication-drain",String(err?.message||err));}
  if(isPrimary()){
    // Stagger non-urgent work. Keep scheduled publication and delivery on every tick.
    const slot=slotIndex();
    if(slot===0&&automaticDistributionEnabled()){
      try{await refreshOpinionSocialWording();}catch(err){console.error("opinion-social-refresh",String(err?.message||err));}
    }
    if(slot===1)try{await migrateLegacyMediaBatch(10);}catch(err){console.error("arvan-migrate-batch",String(err?.message||err));}
    if(slot===2)try{await createWeeklySiteBackup();}catch(err){console.error("site-weekly-backup-tick",String(err?.message||err));}
    if(slot===3)try{await createDailyArvanBackup();}catch(err){console.error("arvan-backup-tick",String(err?.message||err));}
    if(slot===4)try{await renderMissingNewsArt();}catch(err){console.error("editorial-art-tick",String(err?.message||err).slice(0,160));}
  }
}

/* ---------- Free-plan intake (Workers Free: a queue delivery is stopped at ~50 ms CPU) ----------
   The newsroom maintenance used to hydrate and JSON-parse the whole editorial document, load the Node app and
   scan four sources in one queue delivery. That never fit, so the delivery was killed on every attempt, no
   source's lastCheckedAt was ever saved, every source stayed "due" and each tick died the same way.
   Now one delivery does small, resumable steps:
     1. lean scan: ONE due source per tick (the most overdue), at most 2 article-page fetches. The Worker reads
        only compact summaries (settings, sources, seen URLs, queue/article summaries) with json_extract on the
        D1 side, runs the unchanged news-monitor rules (lib/news-monitor.js run(), lean mode) and writes back
        with one compare-and-swap json_set UPDATE. The 1.6 MB document is never parsed or stringified here.
     2. heavy steps that need the full editorial app (auto-publishing one approved candidate, due scheduled
        stories, Telegram/Rubika distribution, backups, media migration, editorial art) run only when D1 says
        there is something to do, through a loopback fetch to this same Worker (ctx.exports; separate CPU
        limit), i.e. the same code path an editor's admin request uses. Without a loopback they run inline.
   INTAKE_LEAN_DISABLED="1" restores the previous single-delivery path. */
const INTAKE_TOKEN_KEY="intake:v1:token";
const INTAKE_STATE_KEY="intake:v1:state";
async function intakeToken(){
  let t=await getState(INTAKE_TOKEN_KEY);
  if(t&&t.length>=32)return t;
  const bytes=crypto.getRandomValues(new Uint8Array(24));
  t=[...bytes].map(x=>x.toString(16).padStart(2,"0")).join("");
  await D1().prepare("INSERT INTO app_state(key,value,updated_at) VALUES(?,?,datetime('now')) ON CONFLICT(key) DO NOTHING").bind(INTAKE_TOKEN_KEY,t).run();
  return (await getState(INTAKE_TOKEN_KEY))||t;
}
function leanEnabled(){return String(env.INTAKE_LEAN_DISABLED||"")!=="1";}
// Two ticks per source (INTAKE_SPLIT_DISABLED="1" = fetch and judge in one delivery, as in a1b04f8):
// tick 1 fetches and parses one due source into `intake:v1:fetch`, tick 2 judges it and commits.
function splitEnabled(){return String(env.INTAKE_SPLIT_DISABLED||"")!=="1";}
async function leanIntakeScan(monitorIdle){
  if(!splitEnabled()){
    if(monitorIdle)return null;
    const out=await leanScanStep({DB:D1(),newsMonitor});
    if(out.summary)console.log("intake-scan",JSON.stringify(out.summary));
    else if(out.reason&&out.reason!=="not-due")console.log("intake-scan",out.reason);
    return out;
  }
  const out=await leanIntakeTick({DB:D1(),newsMonitor,monitorIdle});
  if(out.summary)console.log("intake-"+out.phase,JSON.stringify(out.summary));
  else if(out.reason&&out.reason!=="not-due")console.log("intake-"+out.phase,out.reason);
  return out;
}
async function readIntakeState(){return safeJson(await getState(INTAKE_STATE_KEY),{})||{};}
// The signal's json_each passes (articles + queue) run only when the document changed or the last answer for this
// same document still had candidates: with no approved candidate, time alone can never create one.
async function autoPublishSignal(settings,stats){
  if(!settings||settings.enabled===false||!settings.autoPublish)return null;
  if(signalKnownEmpty(stats))return null;
  const probe=await leanAutoPublishProbe(D1(),settings);
  // Remember only "no approved candidate at all" (a full hourly cap frees up with time, so it is not cached).
  if(stats&&!probe.missing&&probe.auto===0)await rememberSignal(D1(),stats,0);
  return probe.signal;
}
async function slotWork(stats){
  if(!isPrimary())return [];
  // One slot per cron tick (every 5 minutes), so each slot comes round every 25 minutes.
  const slot=slotIndex(),out=[];
  try{
    if(slot===0&&automaticDistributionEnabled()){
      // From the cached article counters (same condition as the former json_each query).
      if(stats&&Number.isFinite(Number(stats.opinion))){if(Number(stats.opinion)>0)out.push("opinion");}
      else{
        const r=await D1().prepare("SELECT COUNT(*) AS n FROM app_state, json_each(app_state.value,'$.articles') a WHERE app_state.key='db' AND json_extract(a.value,'$.status')='published' AND json_extract(a.value,'$.categoryId')='opinion' AND COALESCE(json_extract(a.value,'$.socialWordingVersion'),0)<2").first();
        if(Number(r?.n||0)>0)out.push("opinion");
      }
    }
    if(slot===1&&arvanConfig()){
      // idx_media_meta_pending (partial index, chunk_count > 0) reads only the rows still waiting.
      const r=await D1().prepare("SELECT COUNT(*) AS n FROM media_meta WHERE chunk_count > 0").first().catch(()=>null);
      if(Number(r?.n||0)>0)out.push("media");
    }
    if(slot===2&&(await getState("site_weekly_backup_week"))!==isoWeekKey())out.push("weekly");
    if(slot===3&&arvanConfig()&&(await getState("arvan_backup_day"))!==utcDayOffset(0))out.push("daily");
    if(slot===4&&env.AI&&String(env.DISABLE_EDITORIAL_ART||"")!=="1")out.push("art");
  }catch(err){console.error("intake-slot-check",String(err?.message||err).slice(0,160));}
  return out;
}
// Heavy steps (full editorial app). Runs in the loopback fetch invocation, or inline as a fallback.
async function runIntakeHeavy(job={}){
  const out={};
  if(job.publish||job.scheduled){
    await withLocalState(async()=>{
      const before=await hydrateState({includeBackups:false});
      await ensureAppServer();
      const input=JSON.parse(before.dbText||"null");
      if(!Array.isArray(input?.articles))throw new Error("missing-newsroom-state");
      if(job.publish){
        try{out.publish=await newsMonitor.publishDue({input});}
        catch(err){out.publish={ok:false,error:String(err?.message||err).slice(0,200)};console.error("intake-publish",out.publish.error);}
      }
      const current=JSON.parse(fs.readFileSync(DB_FILE,"utf8"));
      if((current.articles||[]).some(a=>a?.status==="scheduled"&&a.scheduledAt&&Date.parse(a.scheduledAt)<=Date.now())){
        try{await articleTools.schedulerTick();out.scheduled=true;}catch(err){console.error("scheduler-tick",String(err?.message||err));}
      }
      if(fs.readFileSync(DB_FILE,"utf8")===before.dbText)return;
      const changes=await flushState(before,new Request("https://nabzesardo.ir/__cron",{method:"POST"}),new Response(null,{status:204}));
      if(JSON.stringify(changes.beforeDb.articles)!==JSON.stringify(changes.afterDb.articles)){resetPublicDbCache();await invalidateFastArticleCache();}
    });
  }
  if(job.distribution||out.publish?.published||out.scheduled){
    try{await suppressPendingAutomaticPublications();await drainPublications();out.distribution=true;}
    catch(err){console.error("publication-drain",String(err?.message||err));}
  }
  for(const slot of job.slots||[]){
    try{
      if(slot==="opinion")await refreshOpinionSocialWording();
      else if(slot==="media")await migrateLegacyMediaBatch(10);
      else if(slot==="weekly")await createWeeklySiteBackup();
      else if(slot==="daily")await createDailyArvanBackup();
      else if(slot==="art")await renderMissingNewsArt();
    }catch(err){console.error("intake-slot-"+slot,String(err?.message||err).slice(0,160));}
  }
  return out;
}
async function handleIntakeRun(request){
  const supplied=String(request.headers.get("x-nabz-intake")||"");
  const token=await getState(INTAKE_TOKEN_KEY);
  if(!supplied||!token||!(await constantTimeTextEqual(supplied,token)))return new Response("Not found",{status:404,headers:securityHeaders()});
  let job={};try{job=await request.json();}catch{}
  const out=await runIntakeHeavy({publish:job.publish===true,scheduled:job.scheduled===true,distribution:job.distribution===true,slots:Array.isArray(job.slots)?job.slots.filter(x=>typeof x==="string").slice(0,5):[]});
  return Response.json({ok:true,...out},{headers:{"cache-control":"no-store"}});
}
async function callIntakeHeavy(job,ctx){
  const loop=ctx?.exports?.default||env.SELF;
  if(!loop||typeof loop.fetch!=="function"||String(env.INTAKE_LOOPBACK_DISABLED||"")==="1")return runIntakeHeavy(job);
  const res=await loop.fetch(new Request("https://nabzesardo.ir/__intake/run",{method:"POST",headers:{"content-type":"application/json","x-nabz-intake":await intakeToken()},body:JSON.stringify(job)}));
  const text=await res.text().catch(()=>"");
  if(!res.ok)throw new Error("intake-heavy HTTP "+res.status+" "+text.slice(0,120));
  return safeJson(text,{});
}
/* Cron runs every 5 minutes (free-plan D1 reads). So that intake keeps its pace, a cron delivery that fetched a
   source queues the judge tick as its own short delivery (~20 s later, separate CPU budget), and a judge that
   committed queues the next fetch, up to INTAKE_CHAIN_MAX follow-ups per cron tick (default 3, i.e. two sources
   per 5 minutes; "0" turns chaining off). A follow-up runs only the lean intake tick: auto-publishing, scheduled
   stories, distribution, backups and slot work stay on the cron delivery. Follow-ups older than 4 minutes stop. */
const INTAKE_CHAIN_STALE_MS=4*60*1000;
function intakeChainMax(){const n=Number(env.INTAKE_CHAIN_MAX??3);return Number.isFinite(n)?Math.max(0,Math.min(6,Math.floor(n))):3;}
async function chainIntake(scan,{origin,step}){
  if(!env.BACKGROUND_QUEUE||!splitEnabled()||!scan)return false;
  if(step>=intakeChainMax()||Date.now()-origin>INTAKE_CHAIN_STALE_MS)return false;
  const next=(scan.phase==="fetch"&&scan.ok&&scan.staged)||(scan.phase==="judge"&&scan.committed);
  if(!next)return false;
  await env.BACKGROUND_QUEUE.send({type:"intake-followup",origin,step:step+1},{delaySeconds:20});
  return true;
}
async function runIntakeFollowup(body){
  const origin=Number(body?.origin||0),step=Number(body?.step||0);
  if(!leanEnabled()||!splitEnabled()||!origin||Date.now()-origin>INTAKE_CHAIN_STALE_MS)return {skipped:"stale"};
  // monitorIdle=false: the fetch tick itself answers "not-due" (reads only the small monitor fields).
  const scan=await leanIntakeScan(false);
  await chainIntake(scan,{origin,step});
  return {scan};
}
// A cron message that waited longer than one cadence is superseded by a newer tick.
const MAINTENANCE_STALE_MS=4*60*1000;
function staleMaintenance(body,now=Date.now()){
  const at=Number(body?.scheduledTime||0);
  return at>0&&now-at>MAINTENANCE_STALE_MS;
}
// Admin saves and newsroom commits ask for an index refresh in its own queue delivery, so a new story reaches the
// public pages within about a minute instead of waiting for the next 5-minute cron tick (deduplicated per isolate).
let lastIndexRefreshRequest=0;
function requestIndexRefresh(){
  if(!env.BACKGROUND_QUEUE||String(env.PUBLIC_INDEX_DISABLED||"")==="1")return null;
  if(Date.now()-lastIndexRefreshRequest<30000)return null;
  lastIndexRefreshRequest=Date.now();
  return env.BACKGROUND_QUEUE.send({type:"index-refresh",at:Date.now()},{delaySeconds:5}).catch(err=>console.error("index-refresh-request",String(err?.message||err).slice(0,120)));
}

async function runBackgroundMaintenance(ctx,message={}){
  if(!leanEnabled())return legacyBackgroundMaintenance();
  const pre=await maintenancePrecheck();
  if(!pre.leanReady)return legacyBackgroundMaintenance(pre);
  let scan=null;
  try{scan=await leanIntakeScan(pre.monitorIdle);}
  catch(err){console.error("intake-scan",String(err?.stack||err?.message||err).slice(0,300));}
  try{await chainIntake(scan,{origin:Number(message?.scheduledTime||Date.now()),step:0});}
  catch(err){console.error("intake-chain",String(err?.message||err).slice(0,160));}
  const job={};
  try{
    const signal=await autoPublishSignal(pre.settings,pre.stats);
    if(signal){
      const st=await readIntakeState();
      const age=Date.now()-(Date.parse(st.publishAt||"")||0);
      // A new approved candidate is tried at once; an unchanged one is retried at most every 10 minutes
      // (e.g. held back by the Telegram 15-minute or local/national mix rules).
      if(st.publishSig!==signal.sig||age>=10*60*1000){
        job.publish=true;
        await putState(INTAKE_STATE_KEY,JSON.stringify({...st,publishSig:signal.sig,publishAt:new Date().toISOString()}));
      }
    }
  }catch(err){console.error("intake-publish-check",String(err?.message||err).slice(0,200));}
  if(pre.scheduledDue)job.scheduled=true;
  if(!pre.distributionIdle)job.distribution=true;
  const slots=await slotWork(pre.stats);
  if(slots.length)job.slots=slots;
  if(!Object.keys(job).length)return {scan};
  try{
    const out=await callIntakeHeavy(job,ctx);
    console.log("intake-heavy",JSON.stringify({job,out:{published:out?.publish?.published??null,selected:out?.publish?.selected??null,scheduled:!!out?.scheduled,distribution:!!out?.distribution}}));
  }catch(err){console.error("intake-heavy",String(err?.message||err).slice(0,240));}
  return {scan,job};
}

function safeDecodePath(pathname){
  try{return decodeURIComponent(pathname);}
  catch{return pathname;}
}

export default {
  async fetch(request, _bindings, ctx) {
    const url = new URL(request.url);
    const p = safeDecodePath(url.pathname);
    try{
    if (url.hostname.toLowerCase() === "www.nabzesardo.ir") {
      url.protocol = "https:";
      url.hostname = "nabzesardo.ir";
      return Response.redirect(url.toString(), 301);
    }
    if (url.protocol === "http:") {
      url.protocol = "https:";
      return Response.redirect(url.toString(), 301);
    }
    if (typeof process !== "undefined" && process.env) {
      if (env.CLOUDFLARE_PRIMARY !== undefined) process.env.CLOUDFLARE_PRIMARY = String(env.CLOUDFLARE_PRIMARY);
      if (env.PREVIEW_READONLY !== undefined) process.env.PREVIEW_READONLY = String(env.PREVIEW_READONLY);
      if (env.PUBLIC_BASE_URL !== undefined) process.env.PUBLIC_BASE_URL = String(env.PUBLIC_BASE_URL);
      if (env.CLOUDFLARE_ASSET_VERSION !== undefined) process.env.CLOUDFLARE_ASSET_VERSION = String(env.CLOUDFLARE_ASSET_VERSION);
    }
    const internalRoute=(p==="/__migration"||p.startsWith("/__migration/")||p==="/__sync/status"||p==="/__sync/public-pull"||p.startsWith("/__cutover/"));
    if(internalRoute&&!isAuthorizedMigration(request)){
      return new Response("Not found",{status:404,headers:securityHeaders()});
    }

    if (p === "/__intake/run" && request.method === "POST") return handleIntakeRun(request);
    if (p === "/health" && request.method === "GET") {
      return Response.json({
        ok: true,
        name: "nabzesardo-cloudflare",
        primary: isPrimary(),
        origin: "cloudflare",
        railwayDependency: false,
        cutoverMode: String(env.CUTOVER_MODE || "cloudflare-only"),
        storage: arvanConfig() ? "arvan" : "d1",
        time: new Date().toISOString()
      });
    }
    if (p === "/__index/refresh" && request.method === "POST") {
      if (!isAuthorizedMigration(request)) return new Response("Not found", { status: 404, headers: securityHeaders() });
      return Response.json(await runPublicIndexRefresh({ force: url.searchParams.get("force") === "1" }), { headers: { "cache-control": "no-store" } });
    }
    if (p === "/__migration" && request.method === "GET") return migrationPage();
    if (p === "/__migration/import" && request.method === "POST") return importBackup(request);
    if (p === "/__sync/push" && request.method === "POST") return syncPush(request);
    if (p === "/__migration/export" && request.method === "GET") return exportBackup(request);
    if (p === "/__sync/status" && request.method === "GET") return Response.json(await publicSyncStatus());
    if (p === "/api/live-stats" && request.method === "GET") {
      // Polled every 20 s by the legacy public header. It returns three numbers, so it reads only traffic_daily and
      // the legacy analytics row (not the 7-day visitor scan of the admin dashboard) and is edge-cached for 60 s.
      const key=new Request("https://nabzesardo.ir/__edge_api/live-stats",{method:"GET"});
      try{
        const hit=await caches.default.match(key);
        const at=Number(hit?.headers.get("x-nabzesardo-api-cache-age")||0);
        if(hit&&(Date.now()-at<LIVE_STATS_TTL_MS||d1Limited()))return new Response(hit.body,{headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-nabzesardo-runtime":"cloudflare-fast-stats-v1","x-nabzesardo-api-cache":"hit"}});
      }catch{}
      const body=JSON.stringify(await liveStatsFast());
      const put=caches.default.put(key,new Response(body,{headers:{"content-type":"application/json; charset=utf-8","cache-control":"public, max-age=86400","x-nabzesardo-api-cache-age":String(Date.now())}})).catch(()=>{});
      if(ctx)ctx.waitUntil(put);else await put;
      return new Response(body,{headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-nabzesardo-runtime":"cloudflare-fast-stats-v1"}});
    }
    if (p === "/__cutover/status" && request.method === "GET") {
      const status = await publicSyncStatus();
      const ready = Boolean(
        status.cloudflarePrimary &&
        status.railwayDependency === false &&
        status.adminReady &&
        status.storage?.arvanConfigured &&
        status.storage?.arvanAuthenticated &&
        !status.storage?.lastError &&
        !status.backup?.lastError
      );
      return Response.json({ ...status, readyForRailwayShutdown: ready });
    }
    if (p === "/__sync/public-pull" && request.method === "POST") {
      if (isPrimary()) return Response.json({ ok: true, skipped: true, primary: true });
      try { return Response.json(await publicPull()); }
      catch (err) { return Response.json({ ok: false, error: String(err?.message || err) }, { status: 502 }); }
    }

    if (isPrimary() && request.method === "POST" && ["/admin/login","/contact","/send-news","/api/gemini/citizen"].includes(p)) {
      const limited=await enforcePublicRateLimit(request,p==="/api/gemini/citizen"?"/send-news":p);
      if(limited)return limited;
    }

    if (isPrimary() && p === "/admin/login" && request.method === "POST") {
      return handleCloudflareAdminLogin(request);
    }

    if (!isPrimary() && String(env.PREVIEW_READONLY || "") === "1" && p === "/__preview/admin" && request.method === "GET") {
      process.env.PREVIEW_READONLY = String(env.PREVIEW_READONLY);
      if (env.PUBLIC_BASE_URL !== undefined) process.env.PUBLIC_BASE_URL = String(env.PUBLIC_BASE_URL);
      const db = await loadDbObject();
      const dashboard = views.admin(
        db,
        [],
        new URLSearchParams(),
        { telegram: false, rubika: false, whatsapp: false, baseUrl: true },
        { totalPageViews: 0, today: { pageViews: 0 } },
        { settings: { enabled: false, keywords: "" }, sources: [], queue: [], counts: { pending: 0, sourcesOn: 0, sources: 0 } }
      );
      const banner = '<div class="rb-preview-banner" role="status">پیش‌نمایش آزمایشی نبض ساردو — اطلاعات نمونه است و همه عملیات ذخیره و انتشار غیرفعال‌اند.</div>';
      const styled = dashboard
        .replace('<body class="rb-admin-body">', '<body class="rb-admin-body">' + banner)
        .replace('</head>', '<style>.rb-preview-banner{position:sticky;top:0;z-index:99999;padding:12px 18px;background:#f6d36a;color:#171717;text-align:center;font:700 13px Vazirmatn,sans-serif;border-bottom:1px solid #171717}.rb-admin-body form button,.rb-admin-body form input[type=submit]{pointer-events:none;opacity:.55}</style></head>');
      return new Response(styled, {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
          "x-robots-tag": "noindex, nofollow, noarchive",
          "x-content-type-options": "nosniff"
        }
      });
    }

    if (!isPrimary() && (p.startsWith("/admin") || (request.method !== "GET" && request.method !== "HEAD"))) {
      return new Response("Preview is read-only. Production writes run only on Cloudflare primary.", { status: 403 });
    }

    if (p.startsWith("/uploads/") && request.method === "GET") {
      return serveUpload(path.basename(p),request,ctx);
    }

    if ((p.startsWith("/assets/") || p.startsWith("/fonts/") || p.startsWith("/src/assets/") || p === "/hero-mosque.jpg" || p === "/header-mosque-fixed.jpg") && (request.method === "GET" || request.method === "HEAD")) {
      return serveAsset(request, p);
    }


    if(isPrimary()&&p==='/api/gemini/admin/state'&&request.method==='GET'){
      const cookie=String(request.headers.get('cookie')||'');
      if(!cookie.includes('nabez_admin=')){
        return Response.json({ok:false,error:'auth-required'},{status:401,headers:{'cache-control':'no-store'}});
      }
    }
    // Editorial React presentation reads only published, vetted Cloudflare D1 news.
    // The admin JSON mutation endpoints fall through to the signed-cookie Node newsroom.
    if(isPrimary()&&p==='/api/gemini/articles'&&request.method==='GET'){
      await ensurePrimaryHousekeeping();
      const summary=url.searchParams.get('summary')==='1';
      const cacheKey=summary?'/api/gemini/articles?summary=1':'/api/gemini/articles';
      const cached=await fastGeminiApiGet(cacheKey);
      if(cached){
        return jsonStringResponse(await cached.text(),{
          'cache-control':'private,no-store',
          'x-nabzesardo-editorial':'verified-live-d1',
          'x-nabzesardo-api-cache':'hit'
        });
      }
      const apiIndex=await publicIndexOrNull();
      let payload=null;
      if(apiIndex){
        try{payload=summary?await readDerivedRow(D1(),PUBLIC_INDEX_KEYS.summary):await fullArticlesJson(D1(),apiIndex);}
        catch(err){console.error("public-index-api",String(err?.message||err));payload=null;}
      }
      if(!payload){
        const snap=await getPublicSnapshot();
        payload=summary?getCachedSummaryJson(snap):getCachedFullArticlesJson(snap);
      }
      if(ctx)ctx.waitUntil(fastGeminiApiPut(cacheKey,payload,{'x-nabzesardo-editorial':'verified-live-d1'}));
      else await fastGeminiApiPut(cacheKey,payload,{'x-nabzesardo-editorial':'verified-live-d1'});
      return jsonStringResponse(payload,{
        'cache-control':'private,no-store',
        'x-nabzesardo-editorial':'verified-live-d1'
      });
    }
    if(isPrimary()&&p==='/api/gemini/article'&&request.method==='GET'){
      await ensurePrimaryHousekeeping();
      const key=String(url.searchParams.get('slug')||url.searchParams.get('key')||url.searchParams.get('id')||'').trim().slice(0,200);
      const apiIndex=await publicIndexOrNull();
      if(apiIndex){
        const story=await loadPublicArticle(D1(),apiIndex,key);
        if(!story)return Response.json({ok:false,error:'not-found'},{status:404,headers:{'cache-control':'no-store'}});
        return Response.json({ok:true,article:story,source:'cloudflare-d1'},{headers:{'cache-control':'private,no-store','x-nabzesardo-editorial':'verified-live-d1'}});
      }
      const snap=await getPublicSnapshot();
      const found=snap.articleByKey.get(key);
      if(!found)return Response.json({ok:false,error:'not-found'},{status:404,headers:{'cache-control':'no-store'}});
      return Response.json({ok:true,article:withArt(geminiBridge.mapArticle(found),snap.artNames),source:'cloudflare-d1'},{
        headers:{'cache-control':'private,no-store','x-nabzesardo-editorial':'verified-live-d1'}
      });
    }
    if(isPrimary()&&p==='/api/gemini/followups'&&request.method==='GET'){
      await ensurePrimaryHousekeeping();
      const cached=await fastGeminiApiGet('/api/gemini/followups');
      if(cached)return jsonStringResponse(await cached.text(),{'cache-control':'private,no-store','x-nabzesardo-api-cache':'hit'});
      const derived=(await publicIndexOrNull())?await readDerivedRow(D1(),PUBLIC_INDEX_KEYS.followups):null;
      const payload=derived||getCachedFollowupsJson(await getPublicSnapshot());
      if(ctx)ctx.waitUntil(fastGeminiApiPut('/api/gemini/followups',payload));
      else await fastGeminiApiPut('/api/gemini/followups',payload);
      return jsonStringResponse(payload,{'cache-control':'private,no-store'});
    }
    if(isPrimary()&&p==='/api/gemini/config'&&request.method==='GET'){
      await ensurePrimaryHousekeeping();
      const cached=await fastGeminiApiGet('/api/gemini/config');
      if(cached)return jsonStringResponse(await cached.text(),{'cache-control':'private,no-store','x-nabzesardo-api-cache':'hit'});
      const derived=(await publicIndexOrNull())?await readDerivedRow(D1(),PUBLIC_INDEX_KEYS.config):null;
      const payload=derived||getCachedConfigJson(await getPublicSnapshot());
      if(ctx)ctx.waitUntil(fastGeminiApiPut('/api/gemini/config',payload));
      else await fastGeminiApiPut('/api/gemini/config',payload);
      return jsonStringResponse(payload,{'cache-control':'private,no-store'});
    }
    if(isPrimary()&&p==='/api/gemini/view'&&request.method==='GET'){
      await ensurePrimaryHousekeeping();
      const key=String(url.searchParams.get('slug')||'').slice(0,200);
      const viewIndex=await publicIndexOrNull();
      const article=viewIndex?viewIndex.byId.get(String(viewIndex.byKey.get(key)||'')):(await getPublicSnapshot()).articleByKey.get(key);
      if(!article)return new Response(null,{status:404});
      if(ctx)ctx.waitUntil(recordFastVisit(request,'/news/'+encodeURIComponent(article.slug||key),String(article.id)).catch(()=>{}));
      return new Response(null,{status:204,headers:{'cache-control':'no-store'}});
    }

    if (isPrimary()) {
      // Serve the React SPA to real browsers, while preserving SSR,
      // canonical metadata, sitemaps and social bot HTML from the Worker.
      const accept=String(request.headers.get('accept')||'');
      const ua=String(request.headers.get('user-agent')||'');
      const geminiCategory=/^\/category\/[a-z0-9-]+$/i.test(p);
      const geminiLocal=/^\/(?:local|region)\/[a-z0-9-]+$/i.test(p);
      const geminiPage=p==='/'||p==='/all-news'||p==='/send-news'||p==='/search'||p==='/about'||p==='/contact'||p==='/editorial-policy'||p==='/follow-up'||p==='/regions'||p==='/categories'||p==='/desks'||p==='/archive'||p==='/submit'||p==='/studio'||p==='/admin/login'||
        p.startsWith('/news/')||p.startsWith('/n/')||geminiCategory||geminiLocal;
      const browserPage=request.method==='GET'&&geminiPage&&wantsReaderHtml(request);
      // Only a vetted, versioned public HTML hit can skip the D1 setup check.
      if(browserPage&&luxeEnabled()){
        const hit=await serveLuxeCached(request,url,p,ctx);
        if(hit)return hit;
      }
      await ensurePrimaryHousekeeping();
      if(browserPage){
        // A removed or blocked article must not receive a successful SPA shell.
        // Older short-code aliases are resolved by the existing server route.
        const articleRoute=p.match(/^\/(?:news|n)\/(.+)$/);
        const readerIndex=luxeEnabled()?await publicIndexOrNull():null;
        if(articleRoute&&!readerIndex){
          const snap=await getPublicSnapshot();
          if(!snap.articleByKey.has(articleRoute[1])){
            const resolved=await handleFastPublic(request,url,p,ctx);
            if(resolved)return luxeizeError(request,p,resolved);
          }
        }
        if(luxeEnabled()){
          const luxe=await handleLuxePublic(request,url,p,ctx);
          if(luxe)return luxe;
          // An unknown desk or region gets the Vision Glass 404 instead of the old reader shell.
          if(!url.searchParams.has('studio')&&p!=='/studio'&&p!=='/admin/login'&&!articleRoute){
            const nf=luxeErrorResponse(request,404);
            if(nf)return nf;
          }
        }
        const edition=p==='/' ? boundedEdition(frontEdition(ctx)) : null;
        const htmlUrl=new URL('/gemini/',request.url);
        const page=await env.ASSETS.fetch(new Request(htmlUrl.toString(),{method:'GET'}));
        if(page.ok){
          const shell=new Response(page.body,{status:200,headers:{
            ...securityHeaders(),
            'content-type':'text/html; charset=utf-8','cache-control':'no-store',
            'x-nabzesardo-presentation':'gemini-live-d1'
          }});
          if(!edition)return shell;
          return new HTMLRewriter().on('body',{
            async element(body){
              const markup=await edition;
              if(markup)body.append(markup,{html:true});
            }
          }).transform(shell);
        }
      }
      // The public login form has no dependency on the editorial database.
      // POST, sessions and protected routes continue through the existing handlers.
      if(request.method==='GET'&&p==='/admin/login'){
        const form=views.login(url.searchParams.get('error')==='1');
        return fastHtml(url.searchParams.get('gemini')==='1'
          ?form.replace('action="/admin/login"','action="/admin/login?gemini=1"'):form);
      }
      const crawlerListPage=request.method==='GET'&&!/^\/(?:n|news)\//.test(p)&&(p==='/'||p==='/all-news'||p==='/search'||p==='/about'||p==='/editorial-policy'||p==='/follow-up'||p==='/contact'||p==='/send-news'||/^\/local\/[a-z-]+$/.test(p)||/^\/category\/[a-z0-9-]+$/i.test(p));
      const fastPublic=crawlerListPage
        ?await edgeSwr('crawl',request,url,ctx,()=>handleFastPublic(request,url,p,null))
        :await handleFastPublic(request,url,p,ctx);
      if(fastPublic)return luxeizeError(request,p,fastPublic);
      if(EDGE_SWR_FEEDS.has(p)&&request.method==='GET')return await edgeSwr('feed',request,url,ctx,()=>handleApp(request));
      return luxeizeError(request,p,await handleApp(request));
    }

    const publicResponse = await handlePublicPreview(request, url, p);
    if (publicResponse) return publicResponse;

    if (String(env.PREVIEW_READONLY || "") === "1") {
      if (request.method === "GET" || request.method === "HEAD") return handleApp(request);
      return new Response("Preview is read-only.", { status: 403 });
    }

    return handleApp(request);
    } catch (err) {
      console.error("worker-fetch-error", request.method, p, String(err?.stack || err?.message || err));
      if(isD1LimitError(err)||d1Limited()){
        if(isD1LimitError(err))noteD1Error(err);
        const stale=await staleCopyFor(request,url,p);
        if(stale)return stale;
      }
      if (p.startsWith("/api/")) {
        return Response.json(
          { ok: false, error: "service-temporarily-unavailable" },
          { status: 503, headers: { "cache-control": "no-store", "retry-after": "2" } }
        );
      }
      if(luxeEnabled()){
        try{return fastHtml(errorLuxe(503,{version:String(env.CLOUDFLARE_ASSET_VERSION||"")||undefined}).html,503);}catch{}
      }
      return fastHtml(
        '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>خطای موقت سرویس | نبض ساردو</title></head><body style="font-family:Vazirmatn,Tahoma,sans-serif;background:#fbf9f4;color:#141414;padding:40px 20px;text-align:center"><h1>اختلال موقت در پردازش درخواست</h1><p>سرویس در حال همگام‌سازی است؛ لطفاً چند ثانیه دیگر صفحه را تازه کنید.</p><p><a href="/">بازگشت به صفحه اصلی</a></p></body></html>',
        503
      );
    }
  },

  async scheduled(controller, _bindings, ctx) {
    if (!isPrimary() && String(env.PREVIEW_READONLY || "") === "1") {
      return;
    }
    const mark=budgetMark();
    try{
    // A performance preview runs only the public-index refresh (no intake, publication or distribution).
    if(String(env.PUBLIC_INDEX_ONLY_CRON||"")==="1"){
      await runPublicIndexRefresh();
      return;
    }
    if(env.BACKGROUND_QUEUE){
      await env.BACKGROUND_QUEUE.send({
        type:"scheduled-maintenance",
        scheduledTime:Number(controller?.scheduledTime||Date.now()),
        cron:String(controller?.cron||"")
      });
      // The cron invocation itself only enqueues the newsroom maintenance (which runs in the queue consumer),
      // so it has its own CPU budget for the small derived-index refresh.
      await runPublicIndexRefresh();
      return;
    }
    await runBackgroundMaintenance(ctx);
    await runPublicIndexRefresh();
    }finally{logBudget("cron",mark);}
  },

  async queue(batch, _bindings, ctx) {
    for(const message of batch.messages){
      const body=message.body&&typeof message.body==="object"?message.body:{};
      const type=String(body.type||"scheduled-maintenance");
      const mark=budgetMark();
      let note;
      try{
        // Free-plan D1 reads: a redelivered maintenance message (its first delivery was stopped, usually at the CPU
        // limit) is never run again; the next cron tick does the same work once. Its steps are idempotent anyway
        // (compare-and-swap commits, publication_jobs claims, delivery checkpoints), but each repeat re-reads D1.
        if(type==="index-refresh"){
          note=(await runPublicIndexRefresh())?.skipped?"skipped":"refreshed";
        }else if(Number(message.attempts||1)>1){
          note="redelivery-dropped";
        }else if(type==="intake-followup"){
          const out=await runIntakeFollowup(body);
          note=out.skipped||out.scan?.phase||"none";
        }else if(staleMaintenance(body)){
          note="stale-dropped";
        }else{
          await runBackgroundMaintenance(ctx,body);
        }
      }catch(err){
        note="error";
        console.error("background-queue",type,String(err?.stack||err?.message||err));
      }
      // Always acknowledged: a failed run is repeated by the next cron tick, never by a queue retry.
      message.ack();
      logBudget("queue:"+type,mark,note?{note}:undefined);
    }
  }
};
