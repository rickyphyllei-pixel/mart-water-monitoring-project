// Talks to the C++ backend. If the backend is not running, returns null and the UI keeps working in offline demo mode.
const API = location.port === "8080" ? "" : "http://localhost:8080";
async function api(path, body) {
  try {
    const r = await fetch(API + path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined
    });
    return await r.json();
  } catch (e) { return null; }
}
