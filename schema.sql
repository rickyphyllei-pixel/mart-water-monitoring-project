CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, password_hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL, base_psi REAL, base_flow REAL, base_level REAL, capacity REAL);
CREATE TABLE IF NOT EXISTS alerts(id INTEGER PRIMARY KEY AUTOINCREMENT, asset_id TEXT, asset_name TEXT, asset_type TEXT, location TEXT, severity TEXT, loss_rate REAL, pressure_drop REAL, status TEXT, detected_at TEXT, acknowledged_at TEXT, resolved_at TEXT);
