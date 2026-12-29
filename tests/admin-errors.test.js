'use strict';
// Admin failures (401 expired session, 403 origin/header checks) show a clear, recoverable Persian
// message instead of a raw "HTTP 403" or server code.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const api = fs.readFileSync('gemini-source/src/services/api.ts', 'utf8');
const app = fs.readFileSync('gemini-source/src/App.tsx', 'utf8');

test('admin actions never surface raw HTTP status codes', () => {
  assert.equal(/HTTP \$\{res(?:ponse)?\.status\}/.test(api), false);
  assert.match(api, /:\s*adminFailure\(res\.status, data\.error\)/);
});

test('expired session and 403 checks map to recoverable Persian messages', () => {
  for (const code of ['auth-required', 'origin-required', 'cross-site-request', 'editorial-header-required']) assert.ok(api.includes(`'${code}':`), code);
  assert.match(api, /authExpired = status === 401 \|\| raw === 'auth-required'/);
  assert.match(api, /\/admin\/login\?gemini=1/);
  assert.match(api, /هیچ تغییری ذخیره نشده است/);
});

test('failure toasts stay on screen long enough to read the recovery steps', () => {
  assert.match(app, /tone === 'warning' \? Math\.min\(15000/);
});
