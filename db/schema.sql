-- DriveEase Vehicle Rental System — SQLite Database Schema
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'admin')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS vehicles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('Car', 'SUV', 'Bike', 'Scooter', 'Van')),
  price_per_day INTEGER NOT NULL CHECK (price_per_day >= 100),
  seats INTEGER NOT NULL CHECK (seats >= 1 AND seats <= 20),
  fuel TEXT NOT NULL,
  transmission TEXT NOT NULL,
  available INTEGER NOT NULL DEFAULT 1,
  rating REAL NOT NULL DEFAULT 4.8,
  color TEXT NOT NULL DEFAULT '#2563eb',
  description TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  vehicle_id TEXT,
  vehicle_name TEXT NOT NULL,
  vehicle_type TEXT NOT NULL,
  pickup_date TEXT NOT NULL,
  return_date TEXT NOT NULL,
  days INTEGER NOT NULL,
  rate_per_day INTEGER NOT NULL,
  subtotal INTEGER NOT NULL,
  coupon_code TEXT NOT NULL DEFAULT '',
  discount_amount INTEGER NOT NULL DEFAULT 0,
  gst_amount INTEGER NOT NULL DEFAULT 0,
  total_price INTEGER NOT NULL,
  pickup_location TEXT NOT NULL,
  driver_name TEXT NOT NULL,
  driver_phone TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('Confirmed', 'Completed', 'Cancelled')),
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_bookings_vehicle ON bookings(vehicle_id, status);
CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
