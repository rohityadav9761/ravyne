const fs = require("fs");
const path = require("path");

const ADMIN_PATH = path.join(__dirname, "..", "public", "assets", "data", "admin.json");

function readJSON(file, fallback = {}) {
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

  if (req.method === "POST" && pathname === "/api/admin-login") {
    let body = "";
    req.on("data", chunk => {
      body += chunk.toString();
    });
    req.on("end", () => {
      try {
        const data = JSON.parse(body);
        const { username, password } = data;
        const admin = readJSON(ADMIN_PATH, { username: "admin", password: "admin123" });

        if (username === admin.username && password === admin.password) {
          res.status(200).json({ success: true });
        } else {
          res.status(401).json({ success: false, message: "Invalid credentials" });
        }
      } catch (e) {
        res.status(400).json({ error: "Invalid JSON" });
      }
    });
  } else if (req.method === "POST" && pathname === "/api/change-password") {
    let body = "";
    req.on("data", chunk => {
      body += chunk.toString();
    });
    req.on("end", () => {
      try {
        const data = JSON.parse(body);
        const { oldPass, newPass } = data;

        let admin = readJSON(ADMIN_PATH, { username: "admin", password: "admin123" });

        if (oldPass !== admin.password) {
          res.status(400).json({ success: false, message: "Old password is incorrect" });
          return;
        }

        admin.password = newPass;
        writeJSON(ADMIN_PATH, admin);

        res.status(200).json({ success: true, message: "Password updated successfully" });
      } catch (e) {
        res.status(400).json({ error: "Invalid JSON" });
      }
    });
  } else {
    res.status(405).json({ error: "Method not allowed" });
  }
};
