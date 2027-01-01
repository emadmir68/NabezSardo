-- Free-plan D1 read reduction (owner-approved 2027-01-01). Idempotent: every statement is IF NOT EXISTS, safe to
-- run on every deploy. The tables are created with the exact schemas the Worker already uses (it creates them
-- lazily), so an index never fails on a fresh database. Building these indexes walks a few hundred rows each
-- (publication jobs, media metadata, rate-limit keys); nothing reads app_state's values.
-- No index is added to a table written on every page view (it would raise rows written, limit 100,000/day).
-- The Worker works without them (same results, more rows scanned), so a failed run never blocks a deploy.
CREATE TABLE IF NOT EXISTS publication_jobs(article_id TEXT PRIMARY KEY,request TEXT NOT NULL,status TEXT NOT NULL,distribution TEXT NOT NULL,updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS media_meta (name TEXT PRIMARY KEY, content_type TEXT NOT NULL, size INTEGER NOT NULL, chunk_count INTEGER NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS request_rate_limits (rate_key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL);
-- Maintenance precheck / publication drain: status='pending' OR (status='running' AND updated_at<?).
CREATE INDEX IF NOT EXISTS idx_publication_jobs_status ON publication_jobs(status, updated_at);
-- Slot work "media" and storage status: COUNT(*) ... WHERE chunk_count > 0 reads only rows still waiting.
CREATE INDEX IF NOT EXISTS idx_media_meta_pending ON media_meta(chunk_count) WHERE chunk_count > 0;
-- Expired rate-limit keys: DELETE ... WHERE expires_at<? without a full scan.
CREATE INDEX IF NOT EXISTS idx_request_rate_limits_expires ON request_rate_limits(expires_at);
