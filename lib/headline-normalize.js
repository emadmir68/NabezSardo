'use strict';
// Conservative typographic cleanup for Persian headlines. Never rewords: only characters,
// spacing and punctuation runs change. Shared by the one-off D1 headline cleanup workflow
// (scripts/headline-clean.cjs) and the news monitor's intake normalization.

const ZWNJ = '\u200c';

function cleanHeadline(input) {
  let s = String(input ?? '');
  const original = s;
  // Invisible junk and odd spaces.
  s = s.replace(/[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '');
  s = s.replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000\t\r\n]+/g, ' ');
  // Kashida / tatweel stretching.
  s = s.replace(/\u0640+/g, '');
  // Arabic letters → Persian.
  s = s.replace(/[\u064a\u0649]/g, 'ی').replace(/\u0643/g, 'ک');
  // Arabic-Indic digits → Persian digits (keep Latin digits as typed).
  s = s.replace(/[\u0660-\u0669]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d.charCodeAt(0) - 0x0660]);
  // ZWNJ hygiene: no doubles, none next to spaces or at the ends.
  s = s.replace(/\u200c{2,}/g, ZWNJ).replace(/ +\u200c+ */g, ' ').replace(/\u200c+ +/g, ' ').replace(/^\u200c+|\u200c+$/g, '');
  // Clearly needed ZWNJ: detached plural/comparative suffixes and the verbal prefix می/نمی.
  s = s.replace(/([\u0600-\u06ff]) (ها|های|هایی|هایم|هایت|هایش|هایمان|هایتان|هایشان|تر|ترین|ترها)(?=$|[\s.,،؛:!?؟»)\]\-–—/])/g, `$1${ZWNJ}$2`);
  s = s.replace(/(^|[\s«(\[])(ن?می) (?=[\u0600-\u06ff]{2,})/g, (m, pre, mi) => `${pre}${mi}${ZWNJ}`);
  // Repeated punctuation.
  s = s.replace(/([!؟?])\1+/g, '$1').replace(/([،,؛;])\1+/g, '$1').replace(/\.{4,}/g, '…').replace(/(?<!\.)\.\.(?!\.)/g, '.');
  s = s.replace(/-{2,}/g, '-').replace(/_{2,}/g, '_');
  // Space before punctuation, and after it when followed by a letter.
  s = s.replace(/ +([،,؛;:!؟?.»)\]])/g, '$1');
  s = s.replace(/([«(\[]) +/g, '$1');
  s = s.replace(/([،؛])(?=[^\s\d۰-۹»)])/g, '$1 ');
  // Digit-colon-space-digit (times like 9: 30) → 9:30.
  s = s.replace(/(\d|[۰-۹]) ?: (\d|[۰-۹])/g, '$1:$2');
  // Collapse spaces, trim.
  s = s.replace(/ {2,}/g, ' ').trim();
  // Trailing colon / dangling separators / unmatched wrapping quotes.
  s = s.replace(/[\s:：،,؛;\-–—_/|]+$/g, '').trim();
  const pairs = [['«', '»'], ['"', '"'], ['“', '”']];
  for (const [o, c] of pairs) {
    const opens = s.split(o).length - 1, closes = o === c ? opens : s.split(c).length - 1;
    if (o === c) {
      if (opens === 1 && (s.startsWith(o) || s.endsWith(o))) s = s.replace(o, '').trim();
    } else {
      if (opens === 1 && closes === 0 && s.startsWith(o)) s = s.slice(1).trim();
      if (closes === 1 && opens === 0 && s.endsWith(c)) s = s.slice(0, -1).trim();
      if (opens === 1 && closes === 1 && s.startsWith(o) && s.endsWith(c) && s.indexOf(c) === s.length - 1) s = s.slice(1, -1).trim();
    }
  }
  if (!s) return original;
  return s;
}

// Intake normalization: the same typography as cleanHeadline, plus removal of channel debris that
// never belongs in a headline (emoji, hashtags, @handles, links, bullet glyphs, «فوری» stickers).
function normalizeIntakeHeadline(input) {
  let s = String(input ?? '');
  s = s.replace(/https?:\/\/\S+|\bwww\.\S+|\b(?:t|telegram)\.me\/\S+/gi, ' ');
  s = s.replace(/(^|\s)@[A-Za-z0-9_]{3,}\b/g, '$1');
  s = s.replace(/(?:\s*#[\p{L}\p{N}_‌]+)+\s*$/u, '');
  s = s.replace(/#([\p{L}\p{N}_‌]+)/gu, (m, w) => w.replace(/_/g, ' '));
  s = s.replace(/(\p{L})\s*_\s*(\p{L})/gu, '$1-$2');
  s = s.replace(/[\uFE0E\uFE0F\u200D\u20E3]/g, '').replace(/\p{Extended_Pictographic}/gu, ' ');
  s = s.replace(/[▪◾◼■□●•○◆◇♦►▶◀✅☑✔❌⭕️🔸🔹🔺🔻]+/gu, ' ');
  s = s.replace(/^\s*(?:فوری|خبر\s+فوری|مهم|توجه|اطلاعیه\s+مهم)\s*[:：|\-–—!]+\s*/u, '');
  s = s.replace(/[:：]{2,}/g, ':').replace(/\s*[|｜]\s*$/u, '');
  s = cleanHeadline(s.replace(/\s+/g, ' ').trim());
  // A headline is not a sentence: drop a single closing full stop.
  return s.replace(/([^.])\.$/u, '$1').trim();
}

module.exports = { cleanHeadline, normalizeIntakeHeadline };
