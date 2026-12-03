"""Smart Water Monitoring System - localhost server (Python standard library only, no install needed).
Serves the frontend and provides the same REST API + SQLite database as the C++ backend.
Run:  python serve.py   ->  http://localhost:8080   (login: admin / demo123)"""
import hashlib, json, os, sqlite3, threading, webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__)); os.chdir(ROOT)
PORT = 8080
db = sqlite3.connect("smart_water_monitoring.db", check_same_thread=False); lock = threading.Lock()
db.executescript(open("database/schema.sql").read())
H = lambda salt, pw: hashlib.sha256((salt + pw).encode()).hexdigest()
if not db.execute("select count(*) from users").fetchone()[0]:
    db.execute("insert into users(username,salt,password_hash) values('admin','wms-salt',?)", (H("wms-salt", "demo123"),))
ASSETS = {"TANK-MAIN": ("Main Tank", "Tank", 0), "TANK-NORTH": ("North Tank", "Tank", 0), "TANK-SOUTH": ("South Tank", "Tank", 0),
          "TANK-SURGE": ("Surge Tank", "Tank", 0), "PIPE-NS": ("North Supply Pipe", "Pipeline", 62), "PIPE-SS": ("South Supply Pipe", "Pipeline", 60),
          "PIPE-XO": ("Crossover Pipe", "Pipeline", 55), "PIPE-MO": ("Main Outlet Pipe", "Pipeline", 58), "PIPE-SO": ("Surge Outlet Pipe", "Pipeline", 52)}
if not db.execute("select count(*) from alerts").fetchone()[0]:
    for aid, rate, drop, sev, h in [("PIPE-NS", 20, 24, "Major", 75), ("TANK-SOUTH", 9.5, 0, "Moderate", 52), ("PIPE-MO", 3.5, 4, "Minor", 20)]:
        n, t, _ = ASSETS[aid]
        db.execute("insert into alerts(asset_id,asset_name,asset_type,location,severity,loss_rate,pressure_drop,status,detected_at,resolved_at) "
                   "values(?,?,?,?,?,?,?,'resolved',datetime('now','localtime',?),datetime('now','localtime',?))",
                   (aid, n, t, "Tank body" if t == "Tank" else "Pipe section", sev, rate, drop, f"-{h} hours", f"-{h-1} hours"))
db.commit()
sev = lambda r: "Major" if r >= 20 else "Moderate" if r >= 9.5 else "Minor"

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory="frontend", **k)
    def log_message(self, *a): pass
    def send_json(self, obj, code=200):
        b = json.dumps(obj).encode(); self.send_response(code)
        self.send_header("Content-Type", "application/json"); self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_OPTIONS(self):
        self.send_response(204); self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type"); self.end_headers()
    def do_GET(self):
        if self.path == "/api/alerts":
            cols = "id,asset_name,asset_type,location,severity,loss_rate,pressure_drop,status,detected_at,resolved_at"
            with lock: rows = db.execute(f"select {cols} from alerts order by id desc").fetchall()
            return self.send_json([dict(zip(cols.split(","), r)) for r in rows])
        if self.path == "/api/stats":
            with lock:
                c = lambda t: db.execute("select count(*) from alerts where status='active' and asset_type=?", (t,)).fetchone()[0]
                loss = db.execute("select coalesce(sum(loss_rate),0) from alerts where status='active'").fetchone()[0]
                act = db.execute("select count(*) from alerts where status='active'").fetchone()[0]
            return self.send_json({"tankLeaks": c("Tank"), "pipelineLeaks": c("Pipeline"), "activeAlerts": act, "lossLpm": round(0.3 + loss, 2)})
        super().do_GET()
    def do_POST(self):
        d = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}"); p = self.path
        with lock:
            if p == "/api/login":
                r = db.execute("select salt,password_hash from users where username=?", (d.get("username", ""),)).fetchone()
                ok = bool(r) and H(r[0], d.get("password", "")) == r[1]
                return self.send_json({"ok": ok}, 200 if ok else 401)
            if p == "/api/leaks/start":
                a = ASSETS.get(d.get("id")); rate = float(d.get("rate", 0))
                if not a or rate <= 0 or db.execute("select 1 from alerts where asset_id=? and status!='resolved'", (d["id"],)).fetchone():
                    return self.send_json({"ok": False}, 400)
                drop = min(rate * 1.2, a[2] - 10) if a[1] == "Pipeline" else 0
                db.execute("insert into alerts(asset_id,asset_name,asset_type,location,severity,loss_rate,pressure_drop,status,detected_at) values(?,?,?,?,?,?,?,'active',datetime('now','localtime'))",
                           (d["id"], a[0], a[1], "Tank body" if a[1] == "Tank" else "Pipe section", sev(rate), rate, round(drop, 2)))
            elif p == "/api/leaks/stop":
                db.execute("update alerts set status='resolved',resolved_at=datetime('now','localtime') where asset_id=? and status!='resolved'", (d.get("id"),))
            elif p == "/api/alerts/ack":
                db.execute("update alerts set status='acknowledged',acknowledged_at=datetime('now','localtime') where id=? and status='active'", (d.get("id"),))
            elif p == "/api/reset":
                db.execute("update alerts set status='resolved',resolved_at=datetime('now','localtime') where status!='resolved'")
            else: return self.send_json({"ok": False}, 404)
            db.commit()
        self.send_json({"ok": True})

if __name__ == "__main__":
    url = f"http://localhost:{PORT}"; print(f"Smart Water Monitoring System running at {url}  (Ctrl+C to stop)")
    threading.Timer(1, lambda: webbrowser.open(url)).start()
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
