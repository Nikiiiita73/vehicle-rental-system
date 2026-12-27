# DriveEase — Full-Stack Vehicle Rental System

A complete full-stack **Vehicle Rental System** featuring a responsive **HTML5 / CSS3 / Vanilla JavaScript** frontend and a zero-dependency **Ruby WEBrick + SQLite (`sqlite3`) REST API** backend.

---

## Features

- **Backend REST API & SQLite Persistence (`server.rb`, `db/schema.sql`)**
  - Auto-initializes and seeds `db/rental.db` on first run (`users`, `sessions`, `vehicles`, `bookings`)
  - Salted SHA-256 password hashing (`Digest::SHA256` + `SecureRandom.hex`) and token-based authentication (`Authorization: Bearer`, `X-Auth-Token`, and `HttpOnly` `vrs_sid` cookie)
  - Server-side input validation, role-based authorization (`user` vs `admin`), double-booking conflict detection (`409 Conflict`), and server-computed pricing & 18% GST
- **Authentication & Role Protection (`login.html`, `js/auth.js`)**
  - Customer registration and login (username or email) with server-verified sessions via `GET /api/auth/me`
  - Default administrator (`admin` / `admin123`) and demo customer (`alex` / `user123`)
- **Vehicle Catalog (`index.html`, `vehicles.html`, `js/vehicles.js`)**
  - 14 pre-seeded vehicles across **Car**, **SUV**, **Bike**, **Scooter**, and **Van** with offline-ready SVG illustrations
  - Server-backed search and filtering (`q`, `type`, `fuel`, `maxPrice`, `available`, `sort`)
- **Booking & Double-Booking Prevention (`booking.html`, `js/booking.js`)**
  - Shows active reserved date ranges from `GET /api/vehicles/:id`
  - Blocks past dates, invalid return dates, and overlapping reservations both client-side and server-side
  - Supports promo coupons (`SAVE10`, `FIRST20`, `WEEKEND15`) and 18% GST calculation
- **My Bookings & Printable Receipts (`my-bookings.html`)**
  - Status tabs (`All`, `Confirmed`, `Completed`, `Cancelled`), cancellation modal (`PATCH /api/bookings/:id/cancel`), and printable invoice (`@media print`)
- **Admin Dashboard (`admin.html`, `js/admin.js`)**
  - Live SQLite KPI stats (`GET /api/admin/stats`) and a responsive HTML5 `<canvas>` grouped bar chart
  - Fleet CRUD (`POST /api/vehicles`, `PUT /api/vehicles/:id`, `DELETE /api/vehicles/:id`) and booking status updates (`PATCH /api/bookings/:id/status`)

---

## Folder Structure

```text
vehicle-rental-system/
├── server.rb           # Ruby WEBrick HTTP server + SQLite REST API
├── db/
│   ├── schema.sql      # SQLite schema (users, sessions, vehicles, bookings)
│   └── rental.db       # Auto-generated & seeded SQLite database
├── index.html          # Landing page + hero search + featured vehicles
├── vehicles.html       # Browse, search, filter, and sort fleet
├── booking.html        # Reservation form, conflict checks, GST & coupon summary
├── my-bookings.html    # Customer bookings, cancel dialog & printable receipt
├── login.html          # Sign in & registration tabs + quick demo fill
├── admin.html          # Admin stats, canvas chart, fleet CRUD & bookings management
├── css/style.css       # Light/dark theme CSS variables, responsive & print styles
├── js/
│   ├── data.js         # API client (fetch), pricing/date/SVG/UI helpers
│   ├── auth.js         # Auth, session verification, route guards & navbar shell
│   ├── vehicles.js     # Landing page & catalog API filtering/sorting
│   ├── booking.js      # Booking submission, conflict checks, My Bookings & receipts
│   └── admin.js        # Admin stats, canvas chart, vehicle CRUD & status updates
└── README.md
```

---

## How to Run

DriveEase uses macOS's built-in **Ruby** and **`sqlite3`** libraries—no `npm install` or `gem install` required.

```bash
cd vehicle-rental-system
ruby server.rb
```

Then open **`http://127.0.0.1:8123/index.html`** (or `http://localhost:8123/index.html`) in your browser.  
*(Optional: set `PORT=9000 ruby server.rb` to run on a custom port.)*

---

## REST API Endpoints

| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Health check |
| `POST /api/auth/register` | Public | Register a new customer account |
| `POST /api/auth/login` | Public | Sign in and issue session token/cookie |
| `POST /api/auth/logout` | Token | Invalidate active session |
| `GET /api/auth/me` | Token | Verify token and return current user |
| `GET /api/vehicles` | Public | List vehicles with optional `q`, `type`, `fuel`, `maxPrice`, `available`, `sort` |
| `GET /api/vehicles/:id` | Public | Get single vehicle details + active `bookedRanges` |
| `POST /api/vehicles` | Admin | Add a new vehicle |
| `PUT /api/vehicles/:id` | Admin | Update vehicle details or availability |
| `DELETE /api/vehicles/:id` | Admin | Remove vehicle from fleet |
| `GET /api/bookings` | Token | User's bookings (`?scope=all` for Admin) |
| `POST /api/bookings` | Token | Create booking with server-side conflict & GST check |
| `PATCH /api/bookings/:id/cancel` | Owner/Admin | Cancel a `Confirmed` booking |
| `PATCH /api/bookings/:id/status` | Admin | Update booking status (`Confirmed`, `Completed`, `Cancelled`) |
| `GET /api/admin/stats` | Admin | Fleet/booking KPIs and category breakdown |

---

## Login Credentials & Coupons

| Role | Username | Password | Access |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin` | `admin123` | Full fleet CRUD, booking status updates, analytics |
| **Customer (Demo)** | `alex` | `user123` | Browse, book vehicles, manage own bookings & receipts |

**Promo Coupons:** `SAVE10` (10% off), `WEEKEND15` (15% off), `FIRST20` (20% off)
