CREATE TABLE deals (
  id TEXT PRIMARY KEY,
  advertisement_id TEXT NOT NULL REFERENCES advertisements (id) ON DELETE CASCADE,
  conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  buyer_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  seller_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'accepted', 'agreed', 'confirmed', 'delivery_scheduled', 'completed', 'cancelled')),
  agreed_price_minor INTEGER NOT NULL DEFAULT 0 CHECK (agreed_price_minor >= 0),
  advance_minor INTEGER NOT NULL DEFAULT 0 CHECK (advance_minor >= 0),
  remaining_minor INTEGER NOT NULL DEFAULT 0 CHECK (remaining_minor >= 0),
  delivery_charge_minor INTEGER NOT NULL DEFAULT 0 CHECK (delivery_charge_minor >= 0),
  payment_arrangement TEXT NOT NULL DEFAULT 'cod' CHECK (payment_arrangement IN ('full_advance', 'partial_advance', 'custom', 'cod', 'cod_with_advance')),
  payment_method TEXT NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('bkash', 'nagad', 'rocket', 'bank', 'cash', 'other')),
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'partially_paid', 'paid', 'cod_due')),
  payment_instructions TEXT NOT NULL DEFAULT '',
  payment_reference TEXT NOT NULL DEFAULT '',
  payment_proof_asset_id TEXT REFERENCES media_assets (id) ON DELETE SET NULL,
  delivery_proof_asset_id TEXT REFERENCES media_assets (id) ON DELETE SET NULL,
  delivery_method TEXT NOT NULL DEFAULT 'pickup' CHECK (delivery_method IN ('courier', 'local', 'pickup')),
  delivery_destination TEXT NOT NULL DEFAULT '',
  delivery_instructions TEXT NOT NULL DEFAULT '',
  delivery_status TEXT NOT NULL DEFAULT 'not_scheduled' CHECK (delivery_status IN ('not_scheduled', 'scheduled', 'in_transit', 'delivered')),
  buyer_confirmed_at INTEGER,
  seller_confirmed_at INTEGER,
  completed_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_deals_buyer ON deals (buyer_id, updated_at DESC);
CREATE INDEX idx_deals_seller ON deals (seller_id, updated_at DESC);
CREATE INDEX idx_deals_ad ON deals (advertisement_id, status);
CREATE INDEX idx_deals_status ON deals (status, created_at DESC);

CREATE TABLE deal_events (
  id TEXT PRIMARY KEY,
  deal_id TEXT NOT NULL REFERENCES deals (id) ON DELETE CASCADE,
  actor_id TEXT REFERENCES users (id) ON DELETE SET NULL,
  event TEXT NOT NULL,
  from_status TEXT NOT NULL DEFAULT '',
  to_status TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_deal_events_deal ON deal_events (deal_id, created_at);

CREATE TABLE reviews (
  id TEXT PRIMARY KEY,
  deal_id TEXT NOT NULL UNIQUE REFERENCES deals (id) ON DELETE CASCADE,
  reviewer_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  seller_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden')),
  seller_response TEXT NOT NULL DEFAULT '',
  seller_responded_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_reviews_seller ON reviews (seller_id, status, created_at DESC);
CREATE INDEX idx_reviews_reviewer ON reviews (reviewer_id, created_at DESC);
