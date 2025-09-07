const fs = require("fs");
const path = require("path");

const PRODUCTS_PATH = path.join(__dirname, "..", "public", "assets", "data", "products.json");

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

  if (req.method === "GET" && pathname === "/api/products") {
    const list = readJSON(PRODUCTS_PATH, []);
    res.status(200).json(list);
  } else if (req.method === "POST" && pathname === "/api/products") {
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
        const list = readJSON(PRODUCTS_PATH, []);
        const maxId = list.reduce((max, p) => Math.max(max, Number(p.id)), 0);
        const product = {
          id: (maxId + 1).toString(),
          name: data.name,
          price: Number(data.price) || 0,
          image: data.image || "",
          tagline: data.tagline || "",
        };
        list.push(product);
        writeJSON(PRODUCTS_PATH, list);
        res.status(201).json(product);
      } catch (e) {
        res.status(400).json({ error: "Invalid JSON" });
      }
    });
  } else if (req.method === "PUT" && pathname.startsWith("/api/products/")) {
    const id = pathname.split("/").pop();
    let body = "";
    req.on("data", chunk => {
      body += chunk.toString();
    });
    req.on("end", () => {
      try {
        const data = JSON.parse(body);
        const list = readJSON(PRODUCTS_PATH, []);
        const idx = list.findIndex((p) => p.id === id);
        if (idx === -1) {
          res.status(404).json({ error: "not found" });
          return;
        }
        list[idx] = { ...list[idx], ...data };
        writeJSON(PRODUCTS_PATH, list);
        res.status(200).json(list[idx]);
      } catch (e) {
        res.status(400).json({ error: "Invalid JSON" });
      }
    });
  } else if (req.method === "DELETE" && pathname.startsWith("/api/products/")) {
    const id = pathname.split("/").pop();
    const list = readJSON(PRODUCTS_PATH, []);
    const next = list.filter((p) => p.id !== id);
    if (next.length === list.length) {
      res.status(404).json({ error: "not found" });
      return;
    }
    writeJSON(PRODUCTS_PATH, next);
    res.status(200).json({ success: true });
  } else {
    res.status(405).json({ error: "Method not allowed" });
  }
};
