CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT,
  password_hash TEXT NOT NULL,
  email_verified_at INTEGER,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'closed')),
  status_reason TEXT NOT NULL DEFAULT '',
  date_of_birth TEXT,
  district TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT '',
  division TEXT NOT NULL DEFAULT '',
  profile_description TEXT NOT NULL DEFAULT '',
  profile_photo_asset_id TEXT,
  show_phone INTEGER NOT NULL DEFAULT 0,
  show_email INTEGER NOT NULL DEFAULT 0,
  show_dob INTEGER NOT NULL DEFAULT 0,
  show_sold INTEGER NOT NULL DEFAULT 1,
  notify_messages INTEGER NOT NULL DEFAULT 1,
  notify_favorites INTEGER NOT NULL DEFAULT 1,
  notify_deals INTEGER NOT NULL DEFAULT 1,
  last_login_at INTEGER,
  password_changed_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_users_created ON users (created_at DESC);
CREATE INDEX idx_users_status ON users (status, created_at DESC);
CREATE INDEX idx_users_location ON users (division, district, area);

CREATE TABLE admin_roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  permissions TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(permissions)),
  is_system INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE admin_members (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  role_id TEXT NOT NULL REFERENCES admin_roles (id) ON DELETE RESTRICT,
  granted_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_admin_members_role ON admin_members (role_id);

CREATE TABLE user_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  user_agent TEXT NOT NULL DEFAULT '',
  ip_hash TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX idx_sessions_user ON user_sessions (user_id, revoked_at, expires_at);
CREATE INDEX idx_sessions_expiry ON user_sessions (expires_at);

CREATE TABLE email_otps (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_otps_user ON email_otps (user_id, purpose, created_at DESC);
CREATE INDEX idx_otps_expiry ON email_otps (expires_at);

CREATE TABLE rate_limits (
  bucket TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  window_ends_at INTEGER NOT NULL
);
CREATE INDEX idx_rate_limits_window ON rate_limits (window_ends_at);

CREATE TABLE media_assets (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('advertisement', 'profile', 'message', 'payment_proof', 'delivery_proof', 'site')),
  bucket TEXT NOT NULL CHECK (bucket IN ('public', 'private')),
  object_key TEXT NOT NULL UNIQUE,
  thumb_key TEXT,
  mime TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_media_owner ON media_assets (owner_id, created_at DESC);
CREATE INDEX idx_media_purpose ON media_assets (purpose, created_at DESC);

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  parent_id TEXT REFERENCES categories (id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT 'package',
  position INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_categories_parent ON categories (parent_id, position);
CREATE INDEX idx_categories_active ON categories (is_active, position);

CREATE TABLE locations (
  id TEXT PRIMARY KEY,
  division TEXT NOT NULL,
  district TEXT NOT NULL DEFAULT '',
  upazila TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT '',
  level TEXT NOT NULL CHECK (level IN ('division', 'district', 'upazila', 'area')),
  is_active INTEGER NOT NULL DEFAULT 1,
  UNIQUE (division, district, upazila, area, level)
);
CREATE INDEX idx_locations_division ON locations (division, level, district);
CREATE INDEX idx_locations_district ON locations (district, level, area);

CREATE TABLE advertisements (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES categories (id) ON DELETE RESTRICT,
  subcategory_id TEXT REFERENCES categories (id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  condition TEXT NOT NULL CHECK (condition IN ('new', 'used', 'refurbished')),
  price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
  negotiable INTEGER NOT NULL DEFAULT 0,
  specifications_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(specifications_json)),
  warranty TEXT NOT NULL DEFAULT '',
  district TEXT NOT NULL,
  area TEXT NOT NULL DEFAULT '',
  division TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'reserved', 'sold', 'expired', 'removed')),
  moderation_status TEXT NOT NULL DEFAULT 'approved' CHECK (moderation_status IN ('pending', 'approved', 'rejected')),
  moderation_note TEXT NOT NULL DEFAULT '',
  is_featured INTEGER NOT NULL DEFAULT 0,
  published_at INTEGER,
  expires_at INTEGER NOT NULL,
  delivery_available INTEGER NOT NULL DEFAULT 0,
  delivery_methods_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(delivery_methods_json)),
  delivery_charge_minor INTEGER NOT NULL DEFAULT 0,
  payment_config_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(payment_config_json)),
  payment_methods_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(payment_methods_json)),
  payment_instructions TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_ads_public ON advertisements (status, moderation_status, published_at DESC);
CREATE INDEX idx_ads_seller ON advertisements (seller_id, status, updated_at DESC);
CREATE INDEX idx_ads_category ON advertisements (category_id, status, price_minor);
CREATE INDEX idx_ads_location ON advertisements (division, district, area, status);
CREATE INDEX idx_ads_expiry ON advertisements (expires_at, status);
CREATE INDEX idx_ads_featured ON advertisements (is_featured, status, published_at DESC);

CREATE TABLE advertisement_targets (
  advertisement_id TEXT NOT NULL REFERENCES advertisements (id) ON DELETE CASCADE,
  division TEXT NOT NULL DEFAULT '',
  district TEXT NOT NULL DEFAULT '',
  upazila TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (advertisement_id, division, district, upazila, area)
);
CREATE INDEX idx_targets_district ON advertisement_targets (district, area, advertisement_id);

CREATE TABLE advertisement_images (
  advertisement_id TEXT NOT NULL REFERENCES advertisements (id) ON DELETE CASCADE,
  asset_id TEXT NOT NULL REFERENCES media_assets (id) ON DELETE CASCADE,
  alt TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (advertisement_id, asset_id)
);
CREATE INDEX idx_ad_images_position ON advertisement_images (advertisement_id, position);

CREATE TABLE favorites (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  advertisement_id TEXT NOT NULL REFERENCES advertisements (id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, advertisement_id)
);
CREATE INDEX idx_favorites_ad ON favorites (advertisement_id, user_id);

CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  advertisement_id TEXT NOT NULL REFERENCES advertisements (id) ON DELETE CASCADE,
  buyer_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  seller_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  buyer_unread INTEGER NOT NULL DEFAULT 0,
  seller_unread INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (advertisement_id, buyer_id, seller_id)
);
CREATE INDEX idx_conversations_buyer ON conversations (buyer_id, updated_at DESC);
CREATE INDEX idx_conversations_seller ON conversations (seller_id, updated_at DESC);

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  body TEXT NOT NULL DEFAULT '',
  asset_id TEXT REFERENCES media_assets (id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  read_at INTEGER
);
CREATE INDEX idx_messages_conversation ON messages (conversation_id, created_at);
CREATE INDEX idx_messages_sender ON messages (sender_id, created_at DESC);

CREATE TABLE blocks (
  id TEXT PRIMARY KEY,
  blocker_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  reason TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  UNIQUE (blocker_id, blocked_id)
);
CREATE INDEX idx_blocks_blocked ON blocks (blocked_id, blocker_id);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  link TEXT NOT NULL DEFAULT '',
  read_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_notifications_user ON notifications (user_id, read_at, created_at DESC);

CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  advertisement_id TEXT REFERENCES advertisements (id) ON DELETE SET NULL,
  reporter_id TEXT REFERENCES users (id) ON DELETE SET NULL,
  reason TEXT NOT NULL CHECK (reason IN ('fake', 'scam', 'incorrect', 'duplicate', 'stolen', 'spam', 'prohibited', 'other')),
  comments TEXT NOT NULL DEFAULT '',
  ip_hash TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'investigating', 'rejected', 'resolved')),
  moderation_note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_reports_status ON reports (status, created_at DESC);
CREATE INDEX idx_reports_ad ON reports (advertisement_id, created_at DESC);

CREATE TABLE moderation_actions (
  id TEXT PRIMARY KEY,
  report_id TEXT REFERENCES reports (id) ON DELETE SET NULL,
  actor_id TEXT REFERENCES users (id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_moderation_created ON moderation_actions (created_at DESC);
CREATE INDEX idx_moderation_report ON moderation_actions (report_id, created_at DESC);

CREATE TABLE advertisement_views (
  id TEXT PRIMARY KEY,
  advertisement_id TEXT NOT NULL REFERENCES advertisements (id) ON DELETE CASCADE,
  viewer_hash TEXT NOT NULL,
  day INTEGER NOT NULL,
  viewed_at INTEGER NOT NULL,
  UNIQUE (advertisement_id, viewer_hash, day)
);
CREATE INDEX idx_views_ad_day ON advertisement_views (advertisement_id, day);

CREATE TABLE advertisement_daily_stats (
  advertisement_id TEXT NOT NULL REFERENCES advertisements (id) ON DELETE CASCADE,
  day INTEGER NOT NULL,
  views INTEGER NOT NULL DEFAULT 0,
  unique_reach INTEGER NOT NULL DEFAULT 0,
  contact_clicks INTEGER NOT NULL DEFAULT 0,
  message_inquiries INTEGER NOT NULL DEFAULT 0,
  favorites INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (advertisement_id, day)
);
CREATE INDEX idx_daily_stats_day ON advertisement_daily_stats (day);

CREATE TABLE platform_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL CHECK (json_valid(value)),
  updated_by TEXT REFERENCES users (id) ON DELETE SET NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE email_templates (
  key TEXT PRIMARY KEY,
  subject TEXT NOT NULL DEFAULT '',
  heading TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  is_enabled INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);

CREATE TABLE email_log (
  id TEXT PRIMARY KEY,
  template TEXT NOT NULL,
  recipient_masked TEXT NOT NULL,
  status TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_email_log_created ON email_log (created_at DESC);

CREATE TABLE security_events (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  ip_hash TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_security_events_user ON security_events (user_id, created_at DESC);

CREATE TABLE admin_audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT REFERENCES users (id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT '',
  target_id TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  metadata TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata)),
  ip_hash TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_audit_created ON admin_audit_logs (created_at DESC);
CREATE INDEX idx_audit_target ON admin_audit_logs (target_type, target_id, created_at DESC);
