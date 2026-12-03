// Smart Water Monitoring System - C++17 backend: simulation engine + SQLite + REST API.
#include "httplib.h"
#include <sqlite3.h>
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <fstream>
#include <iostream>
#include <map>
#include <mutex>
#include <sstream>
#include <thread>
#include <vector>
using namespace std;
using Row = vector<string>;

// ---------- SHA-256 (salted password hashing; use argon2/bcrypt in production) ----------
string sha256(const string& m) {
  static uint32_t K[64], H0[8]; static bool init = false;
  if (!init) {
    int n = 0;
    for (int p = 2; n < 64; p++) {
      bool pr = true; for (int d = 2; d * d <= p; d++) if (p % d == 0) pr = false;
      if (!pr) continue;
      long double c = cbrtl((long double)p); K[n] = (uint32_t)((c - floorl(c)) * 4294967296.0L);
      if (n < 8) { long double s = sqrtl((long double)p); H0[n] = (uint32_t)((s - floorl(s)) * 4294967296.0L); }
      n++;
    }
    init = true;
  }
  vector<uint8_t> d(m.begin(), m.end()); uint64_t bl = (uint64_t)m.size() * 8;
  d.push_back(0x80); while (d.size() % 64 != 56) d.push_back(0);
  for (int i = 7; i >= 0; i--) d.push_back((uint8_t)(bl >> (i * 8)));
  uint32_t h[8]; memcpy(h, H0, 32);
  auto rr = [](uint32_t x, int n) { return (x >> n) | (x << (32 - n)); };
  for (size_t o = 0; o < d.size(); o += 64) {
    uint32_t w[64];
    for (int i = 0; i < 16; i++) w[i] = (uint32_t)d[o+i*4] << 24 | (uint32_t)d[o+i*4+1] << 16 | (uint32_t)d[o+i*4+2] << 8 | d[o+i*4+3];
    for (int i = 16; i < 64; i++) {
      uint32_t s0 = rr(w[i-15],7) ^ rr(w[i-15],18) ^ (w[i-15] >> 3), s1 = rr(w[i-2],17) ^ rr(w[i-2],19) ^ (w[i-2] >> 10);
      w[i] = w[i-16] + s0 + w[i-7] + s1;
    }
    uint32_t a=h[0],b=h[1],c=h[2],dd=h[3],e=h[4],f=h[5],g=h[6],hh=h[7];
    for (int i = 0; i < 64; i++) {
      uint32_t S1 = rr(e,6)^rr(e,11)^rr(e,25), ch = (e&f)^(~e&g), t1 = hh+S1+ch+K[i]+w[i];
      uint32_t S0 = rr(a,2)^rr(a,13)^rr(a,22), mj = (a&b)^(a&c)^(b&c), t2 = S0+mj;
      hh=g; g=f; f=e; e=dd+t1; dd=c; c=b; b=a; a=t1+t2;
    }
    h[0]+=a; h[1]+=b; h[2]+=c; h[3]+=dd; h[4]+=e; h[5]+=f; h[6]+=g; h[7]+=hh;
  }
  string out; char buf[9];
  for (int i = 0; i < 8; i++) { snprintf(buf, 9, "%08x", h[i]); out += buf; }
  return out;
}

// ---------- SQLite helper (prepared statements) ----------
sqlite3* db;
vector<Row> q(const string& sql, const vector<string>& p = {}) {
  sqlite3_stmt* s; vector<Row> out;
  if (sqlite3_prepare_v2(db, sql.c_str(), -1, &s, 0) != SQLITE_OK) { cerr << sqlite3_errmsg(db) << "\n"; return out; }
  for (size_t i = 0; i < p.size(); i++) sqlite3_bind_text(s, (int)i + 1, p[i].c_str(), -1, SQLITE_TRANSIENT);
  int n = sqlite3_column_count(s);
  while (sqlite3_step(s) == SQLITE_ROW) {
    Row r; for (int i = 0; i < n; i++) { auto t = sqlite3_column_text(s, i); r.push_back(t ? (const char*)t : ""); }
    out.push_back(r);
  }
  sqlite3_finalize(s); return out;
}
string jget(const string& b, const string& k) {
  auto p = b.find("\"" + k + "\""); if (p == string::npos) return "";
  p = b.find(':', p); if (p == string::npos) return ""; p++;
  while (p < b.size() && (b[p] == ' ' || b[p] == '"')) p++;
  auto e = b.find_first_of("\",}", p); return b.substr(p, e - p);
}
string esc(const string& s) { string o; for (char c : s) { if (c == '"' || c == '\\') o += '\\'; o += c; } return o; }
string num(double v) { ostringstream o; o.precision(2); o << fixed << v; return o.str(); }

// ---------- Simulation engine ----------
struct Asset { string id, name, type; double bpsi, bflow, level, cap, psi, flow, loss = 0; bool leak = false; };
map<string, Asset> A; mutex M;
string severity(double r) { return r >= 20 ? "Major" : r >= 9.5 ? "Moderate" : "Minor"; }
void loadAssets() {
  A.clear();
  for (auto& r : q("SELECT id,name,type,base_psi,base_flow,base_level,capacity FROM assets"))
    A[r[0]] = Asset{r[0], r[1], r[2], stod(r[3]), stod(r[4]), stod(r[5]), stod(r[6]), stod(r[3]), stod(r[4])};
}
void tickLoop() {  // every 3 s: leaking tanks lose volume (time-compressed x60 so the demo is visible)
  while (true) {
    this_thread::sleep_for(chrono::seconds(3));
    lock_guard<mutex> g(M);
    for (auto& [id, a] : A) if (a.type == "Tank" && a.leak) a.level = max(0.0, a.level - a.loss * 0.05 * 60 / a.cap * 100);
  }
}
void seed() {
  if (q("SELECT COUNT(*) FROM users")[0][0] == "0")
    q("INSERT INTO users(username,salt,password_hash) VALUES('admin','wms-salt',?)", {sha256("wms-salt" + string("demo123"))});
  if (q("SELECT COUNT(*) FROM assets")[0][0] == "0") {
    const char* t[][7] = {{"TANK-MAIN","Main Tank","Tank","48","65","84","10000"},{"TANK-NORTH","North Tank","Tank","44","42","76","6000"},
      {"TANK-SOUTH","South Tank","Tank","43","38","72","6000"},{"TANK-SURGE","Surge Tank","Tank","40","15","68","3000"},
      {"PIPE-NS","North Supply Pipe","Pipeline","62","42","0","0"},{"PIPE-SS","South Supply Pipe","Pipeline","60","38","0","0"},
      {"PIPE-XO","Crossover Pipe","Pipeline","55","20","0","0"},{"PIPE-MO","Main Outlet Pipe","Pipeline","58","65","0","0"},
      {"PIPE-SO","Surge Outlet Pipe","Pipeline","52","15","0","0"}};
    for (auto& r : t) q("INSERT INTO assets VALUES(?,?,?,?,?,?,?)", {r[0],r[1],r[2],r[3],r[4],r[5],r[6]});
    q("INSERT INTO alerts(asset_id,asset_name,asset_type,location,severity,loss_rate,pressure_drop,status,detected_at,resolved_at) VALUES('PIPE-NS','North Supply Pipe','Pipeline','Pipe section','Major',20,24,'resolved',datetime('now','localtime','-75 hours'),datetime('now','localtime','-74 hours'))");
    q("INSERT INTO alerts(asset_id,asset_name,asset_type,location,severity,loss_rate,pressure_drop,status,detected_at,resolved_at) VALUES('TANK-SOUTH','South Tank','Tank','Tank body','Moderate',9.5,0,'resolved',datetime('now','localtime','-52 hours'),datetime('now','localtime','-51 hours'))");
    q("INSERT INTO alerts(asset_id,asset_name,asset_type,location,severity,loss_rate,pressure_drop,status,detected_at,resolved_at) VALUES('PIPE-MO','Main Outlet Pipe','Pipeline','Pipe section','Minor',3.5,4,'resolved',datetime('now','localtime','-20 hours'),datetime('now','localtime','-19 hours'))");
  }
}
string assetJson(const Asset& a) {
  return "{\"id\":\"" + a.id + "\",\"name\":\"" + a.name + "\",\"type\":\"" + a.type + "\",\"level\":" + num(a.level) + ",\"pressure\":" + num(a.psi) +
         ",\"flow\":" + num(a.flow) + ",\"loss\":" + num(a.loss) + ",\"leak\":" + (a.leak ? "true" : "false") + "}";
}

int main() {
  if (sqlite3_open("smart_water_monitoring.db", &db)) { cerr << "Cannot open database\n"; return 1; }
  ifstream f("database/schema.sql"); stringstream ss; ss << f.rdbuf();
  if (ss.str().empty()) { cerr << "Run from the project root (database/schema.sql not found)\n"; return 1; }
  sqlite3_exec(db, ss.str().c_str(), 0, 0, 0);
  seed(); loadAssets();
  thread(tickLoop).detach();

  httplib::Server srv;
  srv.set_default_headers({{"Access-Control-Allow-Origin", "*"}, {"Access-Control-Allow-Headers", "Content-Type"}});
  srv.Options(".*", [](const httplib::Request&, httplib::Response& r) { r.status = 204; });
  srv.set_mount_point("/", "./frontend");
  auto J = [](httplib::Response& r, const string& s, int st = 200) { r.status = st; r.set_content(s, "application/json"); };

  srv.Post("/api/login", [&](const httplib::Request& rq, httplib::Response& rs) {
    auto u = q("SELECT salt,password_hash FROM users WHERE username=?", {jget(rq.body, "username")});
    bool ok = !u.empty() && sha256(u[0][0] + jget(rq.body, "password")) == u[0][1];
    J(rs, ok ? "{\"ok\":true}" : "{\"ok\":false}", ok ? 200 : 401);
  });
  srv.Get("/api/assets", [&](const httplib::Request&, httplib::Response& rs) {
    lock_guard<mutex> g(M); string o = "["; bool first = true;
    for (auto& [id, a] : A) { if (!first) o += ","; first = false; o += assetJson(a); }
    J(rs, o + "]");
  });
  srv.Get("/api/stats", [&](const httplib::Request&, httplib::Response& rs) {
    lock_guard<mutex> g(M); int tl = 0, pl = 0; double loss = 0.3;
    for (auto& [id, a] : A) if (a.leak) { (a.type == "Tank" ? tl : pl)++; loss += a.loss; }
    auto act = q("SELECT COUNT(*) FROM alerts WHERE status='active'")[0][0];
    J(rs, "{\"assets\":9,\"tanks\":4,\"pipelines\":5,\"tankLeaks\":" + to_string(tl) + ",\"pipelineLeaks\":" + to_string(pl) +
          ",\"activeLeaks\":" + to_string(tl + pl) + ",\"activeAlerts\":" + act + ",\"lossLpm\":" + num(loss) + "}");
  });
  srv.Get("/api/alerts", [&](const httplib::Request&, httplib::Response& rs) {
    string o = "["; bool first = true;
    for (auto& r : q("SELECT id,asset_name,asset_type,location,severity,loss_rate,pressure_drop,status,detected_at,resolved_at FROM alerts ORDER BY id DESC")) {
      if (!first) o += ","; first = false;
      o += "{\"id\":" + r[0] + ",\"asset\":\"" + esc(r[1]) + "\",\"type\":\"" + r[2] + "\",\"location\":\"" + r[3] + "\",\"severity\":\"" + r[4] +
           "\",\"lossRate\":" + r[5] + ",\"pressureDrop\":" + r[6] + ",\"status\":\"" + r[7] + "\",\"detectedAt\":\"" + r[8] + "\",\"resolvedAt\":\"" + r[9] + "\"}";
    }
    J(rs, o + "]");
  });
  srv.Post("/api/leaks/start", [&](const httplib::Request& rq, httplib::Response& rs) {
    lock_guard<mutex> g(M);
    auto it = A.find(jget(rq.body, "id")); double r = atof(jget(rq.body, "rate").c_str());
    if (it == A.end() || it->second.leak || r <= 0) { J(rs, "{\"ok\":false}", 400); return; }
    Asset& a = it->second; a.leak = true; a.loss = r; double drop = 0;
    if (a.type == "Pipeline") { drop = min(r * 1.2, a.bpsi - 10); a.psi = a.bpsi - drop; a.flow = max(2.0, a.bflow - r); }
    q("INSERT INTO alerts(asset_id,asset_name,asset_type,location,severity,loss_rate,pressure_drop,status,detected_at) VALUES(?,?,?,?,?,?,?,'active',datetime('now','localtime'))",
      {a.id, a.name, a.type, a.type == "Tank" ? "Tank body" : "Pipe section", severity(r), num(r), num(drop)});
    J(rs, "{\"ok\":true,\"severity\":\"" + severity(r) + "\",\"asset\":" + assetJson(a) + "}");
  });
  srv.Post("/api/leaks/stop", [&](const httplib::Request& rq, httplib::Response& rs) {
    lock_guard<mutex> g(M);
    auto it = A.find(jget(rq.body, "id")); if (it == A.end() || !it->second.leak) { J(rs, "{\"ok\":false}", 400); return; }
    Asset& a = it->second; a.leak = false; a.loss = 0; a.psi = a.bpsi; a.flow = a.bflow;
    q("UPDATE alerts SET status='resolved',resolved_at=datetime('now','localtime') WHERE asset_id=? AND status!='resolved'", {a.id});
    J(rs, "{\"ok\":true}");
  });
  srv.Post("/api/alerts/ack", [&](const httplib::Request& rq, httplib::Response& rs) {
    q("UPDATE alerts SET status='acknowledged',acknowledged_at=datetime('now','localtime') WHERE id=? AND status='active'", {jget(rq.body, "id")});
    J(rs, "{\"ok\":true}");
  });
  srv.Post("/api/reset", [&](const httplib::Request&, httplib::Response& rs) {
    lock_guard<mutex> g(M); loadAssets();
    q("UPDATE alerts SET status='resolved',resolved_at=datetime('now','localtime') WHERE status!='resolved'");
    J(rs, "{\"ok\":true}");
  });

  cout << "Smart Water Monitoring System running at http://localhost:8080\n";
  srv.listen("0.0.0.0", 8080);
}
