const fs = require("fs");
const path = require("path");

const USERS_PATH = path.join(__dirname, "..", "public", "assets", "data", "users.json");
const ORDERS_PATH = path.join(__dirname, "..", "public", "assets", "data", "orders.json");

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
  const searchParams = url.searchParams;

  if (req.method === "GET" && pathname === "/api/users") {
    const users = readJSON(USERS_PATH, []);
    res.status(200).json(users);
  } else if (req.method === "POST" && pathname === "/api/register") {
    let body = "";
    req.on("data", chunk => {
      body += chunk.toString();
    });
    req.on("end", () => {
      try {
        const data = JSON.parse(body);
        const name = data.name?.trim();
        const email = data.email?.trim().toLowerCase();
        const phone = data.phone?.trim();
        const password = data.password?.trim();

        if (!name || !password || (!email && !phone)) {
          res.status(400).json({ error: "Name, password and (email or phone) required" });
          return;
        }

        const users = readJSON(USERS_PATH, []);
        const exists = users.find(
          u => (email && u.email.toLowerCase() === email) || (phone && u.phone === phone)
        );
        if (exists) {
          res.status(409).json({ error: "User already exists" });
          return;
        }

        const user = {
          id: (users.reduce((m,u)=>Math.max(m, Number(u.id)||0), 0) + 1).toString(),
          createdAt: new Date().toISOString(),
          name,
          email,
          phone,
          password,
          cart: []
        };

        users.push(user);
        writeJSON(USERS_PATH, users);
        res.status(201).json(user);
      } catch (e) {
        res.status(400).json({ error: "Invalid JSON" });
      }
    });
  } else if (req.method === "POST" && pathname === "/api/login") {
    let body = "";
    req.on("data", chunk => {
      body += chunk.toString();
    });
    req.on("end", () => {
      try {
        const data = JSON.parse(body);
        const email = data.email?.trim().toLowerCase();
        const password = data.password?.trim();

        if (!email || !password) {
          res.status(400).json({ error: "Email and password required" });
          return;
        }

        const users = readJSON(USERS_PATH, []);
        const user = users.find(u => u.email?.toLowerCase() === email && u.password === password);

        if (!user) {
          res.status(401).json({ error: "Invalid email or password" });
          return;
        }

        res.status(200).json({ success: true, user });
      } catch (e) {
        res.status(400).json({ error: "Invalid JSON" });
      }
    });
  } else if (req.method === "POST" && pathname === "/api/add-to-cart") {
    let body = "";
    req.on("data", chunk => {
      body += chunk.toString();
    });
    req.on("end", () => {
      try {
        const data = JSON.parse(body);
        const { email, productId, quantity } = data;

        if (!email || !productId || !quantity) {
          res.status(400).json({ error: "email, productId and quantity are required" });
          return;
        }

        const users = readJSON(USERS_PATH, []);
        const products = readJSON(path.join(__dirname, "..", "public", "assets", "data", "products.json"), []);
        const user = users.find(u => u.email?.toLowerCase() === email.toLowerCase());
        if (!user) {
          res.status(404).json({ error: "user not found" });
          return;
        }

        const product = products.find(p => p.id === productId);
        if (!product) {
          res.status(404).json({ error: "product not found" });
          return;
        }

        const existing = user.cart.find(item => item.productId === productId);
        if (existing) {
          existing.quantity += Number(quantity);
          existing.subtotal = existing.quantity * product.price;
        } else {
          user.cart.push({
            productId,
            name: product.name,
            image: product.image,
            price: product.price,
            quantity: Number(quantity),
            subtotal: Number(quantity) * product.price
          });
        }

        writeJSON(USERS_PATH, users);

        const total = user.cart.reduce((sum, item) => sum + item.subtotal, 0);
        res.status(200).json({ success: true, cart: user.cart, total });
      } catch (e) {
        res.status(400).json({ error: "Invalid JSON" });
      }
    });
  } else if (req.method === "GET" && pathname === "/api/cart") {
    const email = searchParams.get("email");
    if (!email) {
      res.status(400).json({ error: "email is required" });
      return;
    }

    const users = readJSON(USERS_PATH, []);
    const user = users.find(u => u.email?.toLowerCase() === email.toLowerCase());
    if (!user) {
      res.status(404).json({ error: "user not found" });
      return;
    }

    const cart = user.cart.map(it => ({
      ...it,
      subtotal: it.price * it.quantity
    }));
    const total = cart.reduce((sum, it) => sum + it.subtotal, 0);

    res.status(200).json({ cart, total });
  } else if (req.method === "GET" && pathname.startsWith("/api/orders/user/")) {
    const userId = pathname.split("/").pop();
    if (!userId) {
      res.status(400).json({ error: "user ID required" });
      return;
    }

    const orders = readJSON(ORDERS_PATH, []);
    const userOrders = orders.filter(order => order.userId === userId);

    userOrders.forEach(order => {
      if (!order.status) {
        const daysSinceOrder = (Date.now() - new Date(order.createdAt).getTime()) / (1000 * 60 * 60 * 24);
        if (daysSinceOrder < 1) order.status = "Ordered";
        else if (daysSinceOrder < 3) order.status = "Processing";
        else if (daysSinceOrder < 7) order.status = "Shipped";
        else order.status = "Delivered";
      }
    });

    res.status(200).json(userOrders);
  } else {
    res.status(405).json({ error: "Method not allowed" });
  }
};
