#!/usr/bin/env ruby
# frozen_string_literal: true

require 'webrick'
require 'sqlite3'
require 'json'
require 'securerandom'
require 'digest'
require 'date'
require 'uri'
require 'fileutils'

ROOT_DIR = File.expand_path(__dir__)
DB_DIR = File.join(ROOT_DIR, 'db')
DB_PATH = ENV.fetch('DB_PATH', File.join(DB_DIR, 'rental.db'))
SCHEMA_PATH = File.join(DB_DIR, 'schema.sql')
BIND_ADDRESS = ENV.fetch('BIND_ADDRESS', '0.0.0.0')
PORT = Integer(ENV.fetch('PORT', '8123'))

BLOCKED_FILES = %w[
  server.rb
  Dockerfile
  .dockerignore
  .gitignore
  render.yaml
  README.md
].freeze

GST_RATE = 0.18
COUPONS = {
  'SAVE10' => 0.10,
  'FIRST20' => 0.20,
  'WEEKEND15' => 0.15
}.freeze

VALID_TYPES = %w[Car SUV Bike Scooter Van].freeze
VALID_STATUSES = %w[Confirmed Completed Cancelled].freeze

MIME_TYPES = {
  '.html' => 'text/html; charset=utf-8',
  '.css' => 'text/css; charset=utf-8',
  '.js' => 'application/javascript; charset=utf-8',
  '.json' => 'application/json; charset=utf-8',
  '.svg' => 'image/svg+xml',
  '.png' => 'image/png',
  '.jpg' => 'image/jpeg',
  '.jpeg' => 'image/jpeg',
  '.ico' => 'image/x-icon'
}.freeze

DB_MUTEX = Mutex.new

def hash_password(password)
  salt = SecureRandom.hex(16)
  digest = Digest::SHA256.hexdigest("#{salt}:#{password}")
  "#{salt}:#{digest}"
end

def verify_password(password, stored_hash)
  salt, expected = stored_hash.to_s.split(':', 2)
  return false if salt.nil? || expected.nil?

  actual = Digest::SHA256.hexdigest("#{salt}:#{password}")
  return false unless actual.bytesize == expected.bytesize

  # Constant-time comparison
  diff = 0
  actual.bytes.zip(expected.bytes) { |a, b| diff |= (a ^ b) }
  diff.zero?
end

def open_db
  FileUtils.mkdir_p(File.dirname(DB_PATH))
  db = SQLite3::Database.new(DB_PATH)
  db.results_as_hash = true
  db.busy_timeout = 3000
  db.execute('PRAGMA foreign_keys = ON;')
  db
end

def serialize_user(row)
  return nil unless row

  {
    id: row['id'],
    userId: row['id'],
    username: row['username'],
    name: row['name'],
    email: row['email'],
    role: row['role']
  }
end

def serialize_vehicle(row)
  return nil unless row

  {
    id: row['id'],
    name: row['name'],
    type: row['type'],
    pricePerDay: row['price_per_day'].to_i,
    seats: row['seats'].to_i,
    fuel: row['fuel'],
    transmission: row['transmission'],
    available: row['available'].to_i == 1,
    rating: row['rating'].to_f,
    color: row['color'],
    description: row['description'],
    createdAt: row['created_at']
  }
end

def serialize_booking(row)
  return nil unless row

  {
    id: row['id'],
    userId: row['user_id'],
    userName: row['user_name'] || row['driver_name'],
    vehicleId: row['vehicle_id'],
    vehicleName: row['vehicle_name'],
    vehicleType: row['vehicle_type'],
    pickupDate: row['pickup_date'],
    returnDate: row['return_date'],
    days: row['days'].to_i,
    ratePerDay: row['rate_per_day'].to_i,
    subtotal: row['subtotal'].to_i,
    couponCode: row['coupon_code'].to_s,
    discountAmount: row['discount_amount'].to_i,
    gstAmount: row['gst_amount'].to_i,
    totalPrice: row['total_price'].to_i,
    pickupLocation: row['pickup_location'],
    driverName: row['driver_name'],
    driverPhone: row['driver_phone'],
    notes: row['notes'].to_s,
    status: row['status'],
    createdAt: row['created_at']
  }
end

def seed_database(db)
  schema_sql = File.read(SCHEMA_PATH)
  db.execute_batch(schema_sql)

  now_iso = Date.today.iso8601

  user_count = db.get_first_value('SELECT COUNT(*) FROM users').to_i
  if user_count.zero?
    users = [
      ['u-admin', 'admin', 'System Admin', 'admin@vrs.local', hash_password('admin123'), 'admin', now_iso],
      ['u-alex', 'alex', 'Alex Morgan', 'alex@example.com', hash_password('user123'), 'user', now_iso]
    ]
    users.each do |u|
      db.execute(
        'INSERT INTO users (id, username, name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        u
      )
    end
  end

  vehicle_count = db.get_first_value('SELECT COUNT(*) FROM vehicles').to_i
  if vehicle_count.zero?
    vehicles = [
      ['v-1', 'Honda City ZX', 'Car', 2200, 5, 'Petrol', 'Automatic', 1, 4.9, '#2563eb', 'Refined sedan with sunroof, cruise control, and spacious rear cabin.'],
      ['v-2', 'Hyundai Creta SX', 'SUV', 3100, 5, 'Diesel', 'Automatic', 1, 4.8, '#0f766e', 'Versatile compact SUV built for city streets and highway road trips.'],
      ['v-3', 'Tata Nexon EV Max', 'SUV', 2900, 5, 'Electric', 'Automatic', 1, 4.9, '#06b6d4', 'Zero-emission electric SUV with fast charging and whisper-quiet cabin.'],
      ['v-4', 'Maruti Swift VXi', 'Car', 1500, 5, 'Petrol', 'Manual', 1, 4.6, '#dc2626', 'Fuel-efficient city hatchback that is easy to park anywhere.'],
      ['v-5', 'Toyota Innova Hycross', 'Van', 4200, 7, 'Hybrid', 'Automatic', 1, 4.9, '#475569', '7-seater hybrid MPV ideal for family vacations and airport transfers.'],
      ['v-6', 'Royal Enfield Classic 350', 'Bike', 950, 2, 'Petrol', 'Manual', 1, 4.8, '#92400e', 'Iconic thumper cruiser for scenic coastal and mountain rides.'],
      ['v-7', 'Honda Activa 6G', 'Scooter', 450, 2, 'Petrol', 'Automatic', 1, 4.7, '#1d4ed8', 'Light, reliable scooter for quick errands and traffic-beating commutes.'],
      ['v-8', 'Ather 450X Pro', 'Scooter', 650, 2, 'Electric', 'Automatic', 1, 4.9, '#10b981', 'Smart electric scooter with touchscreen navigation and warp mode.'],
      ['v-9', 'Mahindra Thar 4x4', 'SUV', 3800, 4, 'Diesel', 'Manual', 1, 4.8, '#b91c1c', 'Rugged off-road 4x4 adventure SUV with removable hardtop.'],
      ['v-10', 'KTM Duke 390', 'Bike', 1250, 2, 'Petrol', 'Manual', 1, 4.7, '#ea580c', 'Agile performance streetfighter with ABS and TFT display.'],
      ['v-11', 'Kia Carens Prestige', 'Van', 3600, 7, 'Diesel', 'Manual', 1, 4.7, '#334155', 'Modern 7-seater family van with dedicated AC vents for every row.'],
      ['v-12', 'Toyota Camry Hybrid', 'Car', 4800, 5, 'Hybrid', 'Automatic', 1, 5.0, '#1e293b', 'Executive luxury hybrid sedan with ventilated seats and JBL audio.'],
      ['v-13', 'Yamaha MT-15 V2', 'Bike', 900, 2, 'Petrol', 'Manual', 0, 4.6, '#4f46e5', 'Lightweight naked street bike undergoing scheduled maintenance.'],
      ['v-14', 'Force Traveller 12S', 'Van', 5500, 12, 'Diesel', 'Manual', 1, 4.5, '#0369a1', 'Spacious 12-seater group van for corporate offsites and group tours.']
    ]
    vehicles.each do |v|
      db.execute(
        'INSERT INTO vehicles (id, name, type, price_per_day, seats, fuel, transmission, available, rating, color, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        v + [now_iso]
      )
    end
  end

  booking_count = db.get_first_value('SELECT COUNT(*) FROM bookings').to_i
  if booking_count.zero?
    today = Date.today
    bookings = [
      [
        'VRS-2026-1001', 'u-alex', 'v-4', 'Maruti Swift VXi', 'Car',
        (today - 10).iso8601, (today - 7).iso8601, 3, 1500, 4500, '', 0, 810, 5310,
        'Downtown Hub — Main St', 'Alex Morgan', '9876543210', 'Weekend trip',
        'Completed', (today - 12).iso8601
      ],
      [
        'VRS-2026-1002', 'u-alex', 'v-2', 'Hyundai Creta SX', 'SUV',
        (today + 14).iso8601, (today + 17).iso8601, 3, 3100, 9300, 'SAVE10', 930, 1507, 9877,
        'International Airport Terminal 2', 'Alex Morgan', '9876543210', 'Need roof rack if available',
        'Confirmed', today.iso8601
      ],
      [
        'VRS-2026-1003', 'u-admin', 'v-8', 'Ather 450X Pro', 'Scooter',
        (today + 5).iso8601, (today + 7).iso8601, 2, 650, 1300, '', 0, 234, 1534,
        'Tech Park West Gate', 'System Admin', '9988776655', 'Helmet included',
        'Confirmed', today.iso8601
      ]
    ]
    bookings.each do |b|
      db.execute(
        'INSERT INTO bookings (id, user_id, vehicle_id, vehicle_name, vehicle_type, pickup_date, return_date, days, rate_per_day, subtotal, coupon_code, discount_amount, gst_amount, total_price, pickup_location, driver_name, driver_phone, notes, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        b
      )
    end
  end
end

def json_response(res, status, payload)
  body = JSON.generate(payload)
  res.status = status
  res['Content-Type'] = 'application/json; charset=utf-8'
  res['Content-Length'] = body.bytesize.to_s
  res['Cache-Control'] = 'no-store'
  res.body = body
end

def parse_json_body(req)
  raw = req.body.to_s.strip
  return {} if raw.empty?

  parsed = JSON.parse(raw)
  parsed.is_a?(Hash) ? parsed : nil
rescue JSON::ParserError
  nil
end

def parse_query(req)
  return {} if req.query_string.to_s.empty?

  URI.decode_www_form(req.query_string).each_with_object({}) do |(k, v), acc|
    acc[k] = v
  end
end

def extract_bearer_token(req)
  auth = (req['authorization'] || req['Authorization']).to_s.dup.force_encoding('UTF-8')
  if auth.start_with?('Bearer ')
    tok = auth.sub('Bearer ', '').strip
    return tok unless tok.empty?
  end

  x_tok = (req['x-auth-token'] || req['X-Auth-Token']).to_s.dup.force_encoding('UTF-8').strip
  return x_tok unless x_tok.empty?

  cookie = req.cookies.find { |c| c.name == 'vrs_sid' }
  if cookie && !cookie.value.to_s.strip.empty?
    return cookie.value.to_s.dup.force_encoding('UTF-8').strip
  end

  nil
end

def set_session_cookie(res, token)
  res['Set-Cookie'] = "vrs_sid=#{token}; Path=/; HttpOnly; SameSite=Lax"
end

def clear_session_cookie(res)
  res['Set-Cookie'] = 'vrs_sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'
end

def authenticate_request(db, req)
  token = extract_bearer_token(req)
  return nil if token.nil? || token.empty?

  row = db.get_first_row(
    'SELECT u.* FROM sessions s JOIN users u ON s.user_id = u.id WHERE s.token = ?',
    [token]
  )
  row
end

def parse_iso_date(str)
  Date.iso8601(str.to_s)
rescue ArgumentError
  nil
end

def handle_api(db, req, res)
  path = req.path
  method = req.request_method.upcase
  query = parse_query(req)

  # Health check
  if method == 'GET' && path == '/api/health'
    return json_response(res, 200, { ok: true, database: 'sqlite3', engine: 'ruby-webrick' })
  end

  # Auth: Register
  if method == 'POST' && path == '/api/auth/register'
    data = parse_json_body(req)
    return json_response(res, 400, { error: 'Invalid JSON payload.' }) if data.nil?

    name = data['name'].to_s.strip
    username = data['username'].to_s.strip
    email = data['email'].to_s.strip
    password = data['password'].to_s

    return json_response(res, 422, { error: 'Full name must be at least 2 characters.' }) if name.length < 2
    unless username.match?(/\A[a-zA-Z0-9_]{3,20}\z/)
      return json_response(res, 422, { error: 'Username must be 3-20 letters, numbers, or underscores.' })
    end
    unless email.match?(/\A[^\s@]+@[^\s@]+\.[^\s@]+\z/)
      return json_response(res, 422, { error: 'Valid email address is required.' })
    end
    return json_response(res, 422, { error: 'Password must be at least 6 characters.' }) if password.length < 6

    DB_MUTEX.synchronize do
      if db.get_first_row('SELECT id FROM users WHERE username = ?', [username])
        return json_response(res, 409, { error: 'This username is already taken.', field: 'username' })
      end
      if db.get_first_row('SELECT id FROM users WHERE email = ?', [email])
        return json_response(res, 409, { error: 'An account with this email already exists.', field: 'email' })
      end

      user_id = "u-#{SecureRandom.hex(6)}"
      token = SecureRandom.hex(24)
      now = Date.today.iso8601
      db.execute(
        'INSERT INTO users (id, username, name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [user_id, username, name, email, hash_password(password), 'user', now]
      )
      db.execute(
        'INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)',
        [token, user_id, Time.now.utc.iso8601]
      )
      user_row = db.get_first_row('SELECT * FROM users WHERE id = ?', [user_id])
      set_session_cookie(res, token)
      return json_response(res, 201, { token: token, user: serialize_user(user_row) })
    end
  end

  # Auth: Login
  if method == 'POST' && path == '/api/auth/login'
    data = parse_json_body(req)
    return json_response(res, 400, { error: 'Invalid JSON payload.' }) if data.nil?

    identifier = data['identifier'].to_s.strip
    password = data['password'].to_s
    return json_response(res, 422, { error: 'Username/email and password are required.' }) if identifier.empty? || password.empty?

    DB_MUTEX.synchronize do
      user = db.get_first_row(
        'SELECT * FROM users WHERE username = ? OR email = ?',
        [identifier, identifier]
      )
      unless user && verify_password(password, user['password_hash'])
        return json_response(res, 401, { error: 'Invalid username/email or password.' })
      end

      token = SecureRandom.hex(24)
      db.execute(
        'INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)',
        [token, user['id'], Time.now.utc.iso8601]
      )
      set_session_cookie(res, token)
      return json_response(res, 200, { token: token, user: serialize_user(user) })
    end
  end

  # Auth: Logout
  if method == 'POST' && path == '/api/auth/logout'
    token = extract_bearer_token(req)
    DB_MUTEX.synchronize do
      db.execute('DELETE FROM sessions WHERE token = ?', [token]) if token && !token.empty?
    end
    clear_session_cookie(res)
    return json_response(res, 200, { ok: true })
  end

  # Auth: Current user
  if method == 'GET' && path == '/api/auth/me'
    DB_MUTEX.synchronize do
      user = authenticate_request(db, req)
      return json_response(res, 401, { error: 'Not authenticated.' }) unless user

      return json_response(res, 200, { user: serialize_user(user) })
    end
  end

  # Vehicles: List with optional filters & sorting
  if method == 'GET' && path == '/api/vehicles'
    DB_MUTEX.synchronize do
      conditions = []
      params = []

      if query['q'] && !query['q'].strip.empty?
        like = "%#{query['q'].strip.downcase}%"
        conditions << '(LOWER(name) LIKE ? OR LOWER(type) LIKE ? OR LOWER(description) LIKE ?)'
        params.push(like, like, like)
      end

      if query['type'] && query['type'] != 'All'
        conditions << 'type = ?'
        params << query['type']
      end

      if query['fuel'] && query['fuel'] != 'All'
        conditions << 'fuel = ?'
        params << query['fuel']
      end

      if query['maxPrice'] && query['maxPrice'] != 'all'
        max_p = query['maxPrice'].to_i
        if max_p > 0
          conditions << 'price_per_day <= ?'
          params << max_p
        end
      end

      if query['available'] == 'true' || query['available'] == '1'
        conditions << 'available = 1'
      end

      where_sql = conditions.empty? ? '' : "WHERE #{conditions.join(' AND ')}"
      order_sql = case query['sort']
                  when 'price-asc' then 'ORDER BY price_per_day ASC'
                  when 'price-desc' then 'ORDER BY price_per_day DESC'
                  when 'seats-desc' then 'ORDER BY seats DESC'
                  else 'ORDER BY available DESC, rating DESC, created_at DESC'
                  end

      rows = db.execute("SELECT * FROM vehicles #{where_sql} #{order_sql}", params)
      return json_response(res, 200, { vehicles: rows.map { |r| serialize_vehicle(r) } })
    end
  end

  # Vehicles: Single vehicle + active booked date ranges
  if method == 'GET' && (m = path.match(%r{\A/api/vehicles/([^/]+)\z}))
    vehicle_id = URI.decode_www_form_component(m[1])
    DB_MUTEX.synchronize do
      row = db.get_first_row('SELECT * FROM vehicles WHERE id = ?', [vehicle_id])
      return json_response(res, 404, { error: 'Vehicle not found.' }) unless row

      today_iso = Date.today.iso8601
      ranges = db.execute(
        "SELECT pickup_date, return_date FROM bookings WHERE vehicle_id = ? AND status != 'Cancelled' AND return_date >= ? ORDER BY pickup_date ASC",
        [vehicle_id, today_iso]
      ).map { |r| { pickupDate: r['pickup_date'], returnDate: r['return_date'] } }

      return json_response(res, 200, { vehicle: serialize_vehicle(row), bookedRanges: ranges })
    end
  end

  # Vehicles: Create (Admin only)
  if method == 'POST' && path == '/api/vehicles'
    data = parse_json_body(req)
    return json_response(res, 400, { error: 'Invalid JSON payload.' }) if data.nil?

    DB_MUTEX.synchronize do
      user = authenticate_request(db, req)
      return json_response(res, 401, { error: 'Authentication required.' }) unless user
      return json_response(res, 403, { error: 'Admin access required.' }) unless user['role'] == 'admin'

      name = data['name'].to_s.strip
      type = data['type'].to_s.strip
      price = Integer(data['pricePerDay']) rescue 0
      seats = Integer(data['seats']) rescue 0
      fuel = data['fuel'].to_s.strip
      transmission = data['transmission'].to_s.strip
      color = data['color'].to_s.strip
      color = '#2563eb' unless color.match?(/\A#[0-9a-fA-F]{3,6}\z/)
      description = data['description'].to_s.strip
      available = data['available'] == false ? 0 : 1

      return json_response(res, 422, { error: 'Vehicle name is required.' }) if name.length < 2
      return json_response(res, 422, { error: 'Invalid vehicle type.' }) unless VALID_TYPES.include?(type)
      return json_response(res, 422, { error: 'Price per day must be at least 100.' }) if price < 100
      return json_response(res, 422, { error: 'Seats must be between 1 and 20.' }) if seats < 1 || seats > 20
      return json_response(res, 422, { error: 'Description is required.' }) if description.length < 5

      vid = "v-#{SecureRandom.hex(4)}"
      db.execute(
        'INSERT INTO vehicles (id, name, type, price_per_day, seats, fuel, transmission, available, rating, color, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [vid, name, type, price, seats, fuel, transmission, available, 4.8, color, description, Date.today.iso8601]
      )
      row = db.get_first_row('SELECT * FROM vehicles WHERE id = ?', [vid])
      return json_response(res, 201, { vehicle: serialize_vehicle(row) })
    end
  end

  # Vehicles: Update (Admin only)
  if method == 'PUT' && (m = path.match(%r{\A/api/vehicles/([^/]+)\z}))
    vehicle_id = URI.decode_www_form_component(m[1])
    data = parse_json_body(req)
    return json_response(res, 400, { error: 'Invalid JSON payload.' }) if data.nil?

    DB_MUTEX.synchronize do
      user = authenticate_request(db, req)
      return json_response(res, 401, { error: 'Authentication required.' }) unless user
      return json_response(res, 403, { error: 'Admin access required.' }) unless user['role'] == 'admin'

      existing = db.get_first_row('SELECT * FROM vehicles WHERE id = ?', [vehicle_id])
      return json_response(res, 404, { error: 'Vehicle not found.' }) unless existing

      name = data.key?('name') ? data['name'].to_s.strip : existing['name']
      type = data.key?('type') ? data['type'].to_s.strip : existing['type']
      price = data.key?('pricePerDay') ? (Integer(data['pricePerDay']) rescue 0) : existing['price_per_day'].to_i
      seats = data.key?('seats') ? (Integer(data['seats']) rescue 0) : existing['seats'].to_i
      fuel = data.key?('fuel') ? data['fuel'].to_s.strip : existing['fuel']
      transmission = data.key?('transmission') ? data['transmission'].to_s.strip : existing['transmission']
      color = data.key?('color') ? data['color'].to_s.strip : existing['color']
      color = existing['color'] unless color.match?(/\A#[0-9a-fA-F]{3,6}\z/)
      description = data.key?('description') ? data['description'].to_s.strip : existing['description']
      available = data.key?('available') ? (data['available'] ? 1 : 0) : existing['available'].to_i

      return json_response(res, 422, { error: 'Vehicle name is required.' }) if name.length < 2
      return json_response(res, 422, { error: 'Invalid vehicle type.' }) unless VALID_TYPES.include?(type)
      return json_response(res, 422, { error: 'Price per day must be at least 100.' }) if price < 100
      return json_response(res, 422, { error: 'Seats must be between 1 and 20.' }) if seats < 1 || seats > 20
      return json_response(res, 422, { error: 'Description is required.' }) if description.length < 5

      db.execute(
        'UPDATE vehicles SET name = ?, type = ?, price_per_day = ?, seats = ?, fuel = ?, transmission = ?, available = ?, color = ?, description = ? WHERE id = ?',
        [name, type, price, seats, fuel, transmission, available, color, description, vehicle_id]
      )
      updated = db.get_first_row('SELECT * FROM vehicles WHERE id = ?', [vehicle_id])
      return json_response(res, 200, { vehicle: serialize_vehicle(updated) })
    end
  end

  # Vehicles: Delete (Admin only)
  if method == 'DELETE' && (m = path.match(%r{\A/api/vehicles/([^/]+)\z}))
    vehicle_id = URI.decode_www_form_component(m[1])
    DB_MUTEX.synchronize do
      user = authenticate_request(db, req)
      return json_response(res, 401, { error: 'Authentication required.' }) unless user
      return json_response(res, 403, { error: 'Admin access required.' }) unless user['role'] == 'admin'

      existing = db.get_first_row('SELECT id FROM vehicles WHERE id = ?', [vehicle_id])
      return json_response(res, 404, { error: 'Vehicle not found.' }) unless existing

      db.execute('DELETE FROM vehicles WHERE id = ?', [vehicle_id])
      return json_response(res, 200, { ok: true })
    end
  end

  # Bookings: List (User sees own; Admin with ?scope=all sees all)
  if method == 'GET' && path == '/api/bookings'
    DB_MUTEX.synchronize do
      user = authenticate_request(db, req)
      return json_response(res, 401, { error: 'Authentication required.' }) unless user

      if user['role'] == 'admin' && query['scope'] == 'all'
        status_filter = query['status']
        if status_filter && status_filter != 'All'
          rows = db.execute(
            'SELECT b.*, u.name AS user_name FROM bookings b LEFT JOIN users u ON b.user_id = u.id WHERE b.status = ? ORDER BY b.rowid DESC',
            [status_filter]
          )
        else
          rows = db.execute('SELECT b.*, u.name AS user_name FROM bookings b LEFT JOIN users u ON b.user_id = u.id ORDER BY b.rowid DESC')
        end
      else
        rows = db.execute(
          'SELECT b.*, u.name AS user_name FROM bookings b LEFT JOIN users u ON b.user_id = u.id WHERE b.user_id = ? ORDER BY b.rowid DESC',
          [user['id']]
        )
      end

      return json_response(res, 200, { bookings: rows.map { |r| serialize_booking(r) } })
    end
  end

  # Bookings: Create (with server-side date validation, double-booking check, and GST calculation)
  if method == 'POST' && path == '/api/bookings'
    data = parse_json_body(req)
    return json_response(res, 400, { error: 'Invalid JSON payload.' }) if data.nil?

    DB_MUTEX.synchronize do
      user = authenticate_request(db, req)
      return json_response(res, 401, { error: 'Authentication required.' }) unless user

      vehicle_id = data['vehicleId'].to_s.strip
      pickup_str = data['pickupDate'].to_s.strip
      return_str = data['returnDate'].to_s.strip
      driver_name = data['driverName'].to_s.strip
      driver_phone = data['driverPhone'].to_s.strip
      pickup_location = data['pickupLocation'].to_s.strip
      notes = data['notes'].to_s.strip
      coupon_code = data['couponCode'].to_s.strip.upcase

      pickup_date = parse_iso_date(pickup_str)
      return_date = parse_iso_date(return_str)
      today = Date.today

      return json_response(res, 422, { error: 'Valid pickup and return dates are required.' }) unless pickup_date && return_date
      return json_response(res, 422, { error: 'Pickup date cannot be in the past.' }) if pickup_date < today
      return json_response(res, 422, { error: 'Return date must be after pickup date.' }) if return_date <= pickup_date
      return json_response(res, 422, { error: 'Driver full name is required.' }) if driver_name.length < 2
      unless driver_phone.gsub(/[\s\-+]/, '').match?(/\A\d{10,15}\z/)
        return json_response(res, 422, { error: 'Valid 10-15 digit phone number is required.' })
      end
      return json_response(res, 422, { error: 'Pickup location is required.' }) if pickup_location.empty?

      vehicle = db.get_first_row('SELECT * FROM vehicles WHERE id = ?', [vehicle_id])
      return json_response(res, 404, { error: 'Selected vehicle was not found.' }) unless vehicle
      return json_response(res, 422, { error: 'Selected vehicle is currently unavailable.' }) unless vehicle['available'].to_i == 1

      conflict = db.get_first_row(
        "SELECT id, pickup_date, return_date FROM bookings WHERE vehicle_id = ? AND status != 'Cancelled' AND pickup_date < ? AND return_date > ?",
        [vehicle_id, return_str, pickup_str]
      )
      if conflict
        return json_response(
          res,
          409,
          {
            error: "Already booked from #{conflict['pickup_date']} to #{conflict['return_date']}.",
            conflict: { id: conflict['id'], pickupDate: conflict['pickup_date'], returnDate: conflict['return_date'] }
          }
        )
      end

      days = (return_date - pickup_date).to_i
      rate = vehicle['price_per_day'].to_i
      subtotal = days * rate
      coupon_rate = COUPONS[coupon_code]
      applied_coupon = coupon_rate ? coupon_code : ''
      discount_amount = coupon_rate ? (subtotal * coupon_rate).round : 0
      taxable = [0, subtotal - discount_amount].max
      gst_amount = (taxable * GST_RATE).round
      total_price = taxable + gst_amount

      booking_id = nil
      5.times do
        candidate = "VRS-#{today.year}-#{rand(1000..9999)}"
        unless db.get_first_row('SELECT id FROM bookings WHERE id = ?', [candidate])
          booking_id = candidate
          break
        end
      end
      booking_id ||= "VRS-#{today.year}-#{SecureRandom.hex(3).upcase}"

      db.execute(
        'INSERT INTO bookings (id, user_id, vehicle_id, vehicle_name, vehicle_type, pickup_date, return_date, days, rate_per_day, subtotal, coupon_code, discount_amount, gst_amount, total_price, pickup_location, driver_name, driver_phone, notes, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          booking_id, user['id'], vehicle['id'], vehicle['name'], vehicle['type'],
          pickup_str, return_str, days, rate, subtotal, applied_coupon,
          discount_amount, gst_amount, total_price, pickup_location,
          driver_name, driver_phone, notes, 'Confirmed', today.iso8601
        ]
      )

      created = db.get_first_row(
        'SELECT b.*, u.name AS user_name FROM bookings b LEFT JOIN users u ON b.user_id = u.id WHERE b.id = ?',
        [booking_id]
      )
      return json_response(res, 201, { booking: serialize_booking(created) })
    end
  end

  # Bookings: Cancel (Owner or Admin)
  if method == 'PATCH' && (m = path.match(%r{\A/api/bookings/([^/]+)/cancel\z}))
    booking_id = URI.decode_www_form_component(m[1])
    DB_MUTEX.synchronize do
      user = authenticate_request(db, req)
      return json_response(res, 401, { error: 'Authentication required.' }) unless user

      booking = db.get_first_row('SELECT * FROM bookings WHERE id = ?', [booking_id])
      return json_response(res, 404, { error: 'Booking not found.' }) unless booking
      unless booking['user_id'] == user['id'] || user['role'] == 'admin'
        return json_response(res, 403, { error: 'You cannot cancel another user’s booking.' })
      end
      unless booking['status'] == 'Confirmed'
        return json_response(res, 422, { error: 'Only Confirmed bookings can be cancelled.' })
      end

      db.execute("UPDATE bookings SET status = 'Cancelled' WHERE id = ?", [booking_id])
      updated = db.get_first_row(
        'SELECT b.*, u.name AS user_name FROM bookings b LEFT JOIN users u ON b.user_id = u.id WHERE b.id = ?',
        [booking_id]
      )
      return json_response(res, 200, { booking: serialize_booking(updated) })
    end
  end

  # Bookings: Update status (Admin only)
  if method == 'PATCH' && (m = path.match(%r{\A/api/bookings/([^/]+)/status\z}))
    booking_id = URI.decode_www_form_component(m[1])
    data = parse_json_body(req)
    return json_response(res, 400, { error: 'Invalid JSON payload.' }) if data.nil?

    new_status = data['status'].to_s.strip
    return json_response(res, 422, { error: 'Invalid booking status.' }) unless VALID_STATUSES.include?(new_status)

    DB_MUTEX.synchronize do
      user = authenticate_request(db, req)
      return json_response(res, 401, { error: 'Authentication required.' }) unless user
      return json_response(res, 403, { error: 'Admin access required.' }) unless user['role'] == 'admin'

      booking = db.get_first_row('SELECT id FROM bookings WHERE id = ?', [booking_id])
      return json_response(res, 404, { error: 'Booking not found.' }) unless booking

      db.execute('UPDATE bookings SET status = ? WHERE id = ?', [new_status, booking_id])
      updated = db.get_first_row(
        'SELECT b.*, u.name AS user_name FROM bookings b LEFT JOIN users u ON b.user_id = u.id WHERE b.id = ?',
        [booking_id]
      )
      return json_response(res, 200, { booking: serialize_booking(updated) })
    end
  end

  # Admin Dashboard Stats
  if method == 'GET' && path == '/api/admin/stats'
    DB_MUTEX.synchronize do
      user = authenticate_request(db, req)
      return json_response(res, 401, { error: 'Authentication required.' }) unless user
      return json_response(res, 403, { error: 'Admin access required.' }) unless user['role'] == 'admin'

      total_vehicles = db.get_first_value('SELECT COUNT(*) FROM vehicles').to_i
      available_vehicles = db.get_first_value('SELECT COUNT(*) FROM vehicles WHERE available = 1').to_i
      total_bookings = db.get_first_value('SELECT COUNT(*) FROM bookings').to_i
      completed_bookings = db.get_first_value("SELECT COUNT(*) FROM bookings WHERE status = 'Completed'").to_i
      active_rentals = db.get_first_value("SELECT COUNT(*) FROM bookings WHERE status = 'Confirmed'").to_i
      total_revenue = db.get_first_value("SELECT COALESCE(SUM(total_price), 0) FROM bookings WHERE status != 'Cancelled'").to_i

      category_breakdown = VALID_TYPES.map do |t|
        fleet_count = db.get_first_value('SELECT COUNT(*) FROM vehicles WHERE type = ?', [t]).to_i
        booking_count = db.get_first_value(
          "SELECT COUNT(*) FROM bookings WHERE vehicle_type = ? AND status != 'Cancelled'",
          [t]
        ).to_i
        { type: t, fleet: fleet_count, bookings: booking_count }
      end

      return json_response(
        res,
        200,
        {
          totalVehicles: total_vehicles,
          availableVehicles: available_vehicles,
          totalBookings: total_bookings,
          completedBookings: completed_bookings,
          activeRentals: active_rentals,
          totalRevenue: total_revenue,
          categoryBreakdown: category_breakdown
        }
      )
    end
  end

  json_response(res, 404, { error: "API endpoint not found: #{method} #{path}" })
end

def serve_static(req, res)
  rel_path = req.path == '/' ? '/index.html' : req.path
  rel_path = rel_path.split('?').first
  target = File.expand_path(File.join(ROOT_DIR, rel_path))

  # Prevent directory traversal and block direct access to server/config/db files
  basename = File.basename(target)
  if (!target.start_with?("#{ROOT_DIR}/") && target != ROOT_DIR) ||
     target.start_with?("#{DB_DIR}/") ||
     target == DB_DIR ||
     BLOCKED_FILES.include?(basename) ||
     basename.start_with?('.')
    res.status = 403
    res['Content-Type'] = 'text/plain'
    res.body = 'Forbidden'
    return
  end

  if File.file?(target)
    body = File.binread(target)
    ext = File.extname(target).downcase
    res.status = 200
    res['Content-Type'] = MIME_TYPES[ext] || 'application/octet-stream'
    res['Content-Length'] = body.bytesize.to_s
    res['Cache-Control'] = 'no-store'
    res.body = body
  else
    res.status = 404
    res['Content-Type'] = 'text/plain'
    res.body = 'Not Found'
  end
end

class DriveEaseServlet < WEBrick::HTTPServlet::AbstractServlet
  def initialize(server, db)
    super(server)
    @db = db
  end

  def service_request(req, res)
    if req.path.start_with?('/api/')
      handle_api(@db, req, res)
    else
      serve_static(req, res)
    end
  end

  alias do_GET service_request
  alias do_POST service_request
  alias do_PUT service_request
  alias do_PATCH service_request
  alias do_DELETE service_request

  def do_OPTIONS(_req, res)
    res.status = 204
    res['Allow'] = 'GET, POST, PUT, PATCH, DELETE, OPTIONS'
  end
end

db = open_db
DB_MUTEX.synchronize { seed_database(db) }

server = WEBrick::HTTPServer.new(
  Port: PORT,
  BindAddress: BIND_ADDRESS,
  AccessLog: [],
  Logger: WEBrick::Log.new($stdout, WEBrick::Log::INFO)
)

server.mount('/', DriveEaseServlet, db)

trap('INT') { server.shutdown }
trap('TERM') { server.shutdown }

$stdout.sync = true
puts "DriveEase server + SQLite backend running at http://#{BIND_ADDRESS}:#{PORT} (db: #{DB_PATH})"
server.start
