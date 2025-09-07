const fs = require("fs");
const path = require("path");

const EVENTS_PATH = path.join(__dirname, "..", "public", "assets", "data", "events.json");

function readJSON(file, fallback = []) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJSON(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

module.exports = async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = url.pathname;

  if (req.method === "GET" && pathname === "/api/events") {
    const events = readJSON(EVENTS_PATH, []);
    res.status(200).json(events);
  } else if (req.method === "POST" && pathname === "/api/events") {
    let body = "";
    req.on("data", chunk => {
      body += chunk.toString();
    });
    req.on("end", () => {
      try {
        const data = JSON.parse(body);
        if (!data.name) {
          res.status(400).json({ error: "name required" });
          return;
        }
        const events = readJSON(EVENTS_PATH, []);
        const maxId = events.reduce((max, e) => Math.max(max, Number(e.id)), 0);
        const event = {
          id: (maxId + 1).toString(),
          name: data.name,
          date: data.date || "",
          description: data.description || "",
          location: data.location || ""
        };
        events.push(event);
        writeJSON(EVENTS_PATH, events);
        res.status(201).json(event);
      } catch (e) {
        res.status(400).json({ error: "Invalid JSON" });
      }
    });
  } else if (req.method === "PUT" && pathname.startsWith("/api/events/")) {
    const id = pathname.split("/").pop();
    let body = "";
    req.on("data", chunk => {
      body += chunk.toString();
    });
    req.on("end", () => {
      try {
        const data = JSON.parse(body);
        const events = readJSON(EVENTS_PATH, []);
        const idx = events.findIndex((e) => e.id === id);
        if (idx === -1) {
          res.status(404).json({ error: "not found" });
          return;
        }
        events[idx] = { ...events[idx], ...data };
        writeJSON(EVENTS_PATH, events);
        res.status(200).json(events[idx]);
      } catch (e) {
        res.status(400).json({ error: "Invalid JSON" });
      }
    });
  } else if (req.method === "DELETE" && pathname.startsWith("/api/events/")) {
    const id = pathname.split("/").pop();
    const events = readJSON(EVENTS_PATH, []);
    const next = events.filter((e) => e.id !== id);
    if (next.length === events.length) {
      res.status(404).json({ error: "not found" });
      return;
    }
    writeJSON(EVENTS_PATH, next);
    res.status(200).json({ success: true });
  } else {
    res.status(405).json({ error: "Method not allowed" });
  }
};
