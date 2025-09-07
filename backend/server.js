// server.js - Node.js backend with admin login + password change + user carts
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const Razorpay = require("razorpay");
const PDFDocument = require("pdfkit");

const DATA_DIR = path.join(__dirname, "assets", "data");
const PRODUCTS_PATH = path.join(DATA_DIR, "products.json");
const ORDERS_PATH = path.join(DATA_DIR, "orders.json");
const USERS_PATH = path.join(DATA_DIR, "users.json");
const ADMIN_PATH = path.join(DATA_DIR, "admin.json");
const EVENTS_PATH = path.join(DATA_DIR, "events.json");
const PUBLIC_DIR = path.join(__dirname, "../frontend/public");

// Initialize Razorpay
const razorpay = new Razorpay({
  key_id: 'rzp_test_REDAdena0R85Se',
  key_secret: 'WZXWAtyKjhy03VTOD9w3xURm',
});

// ------------------ Helpers ------------------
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

function send(res, status, data, headers = {}) {
  const body = typeof data === "string" ? data : JSON.stringify(data, null, 2);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    ...headers,
  });
  res.end(body);
}

function parseBody(req) {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      try {
        if (req.headers["content-type"]?.includes("application/json")) {
          resolve(JSON.parse(raw || "{}"));
        } else {
          resolve({});
        }
      } catch {
        resolve({});
      }
    });
  });
}

function serveStatic(req, res) {
  const urlPath = decodeURIComponent(req.url.split("?")[0]);
  let rel = urlPath === "/" ? "index.html" : urlPath.replace(/^[\\/]/, "");

  // Fix for profile.html path if requested without leading slash
  if (rel === "profile.html" && !fs.existsSync(path.join(PUBLIC_DIR, rel))) {
    rel = "profile.html";
  }

  const filePath = path.join(PUBLIC_DIR, rel);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    return send(res, 403, { error: "Forbidden" });
  }

  fs.readFile(filePath, (err, buf) => {
    if (err) return send(res, 404, { error: "Not found" });

    const ext = path.extname(filePath).slice(1).toLowerCase();
    const types = {
      html: "text/html",
      css: "text/css",
      js: "application/javascript",
      json: "application/json",
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      svg: "image/svg+xml",
    };

    res.writeHead(200, {
      "Content-Type": types[ext] || "application/octet-stream",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(buf);
  });
}

// ------------------ API Routes ------------------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (req.method === "OPTIONS") return send(res, 204, "");

  // --------- Products ---------
  if (url.pathname === "/api/products" && req.method === "GET") {
    const list = readJSON(PRODUCTS_PATH, []);
    return send(res, 200, list);
  }

  if (url.pathname === "/api/products" && req.method === "POST") {
    const body = await parseBody(req);
    if (!body.name) return send(res, 400, { error: "name required" });

    const list = readJSON(PRODUCTS_PATH, []);
    const maxId = list.reduce((max, p) => Math.max(max, Number(p.id)), 0);

    const product = {
      id: (maxId + 1).toString(),
      name: body.name,
      price: Number(body.price) || 0,
      image: body.image || "",
      tagline: body.tagline || "",
    };

    list.push(product);
    writeJSON(PRODUCTS_PATH, list);
    return send(res, 201, product);
  }

  if (url.pathname.startsWith("/api/products/") && req.method === "PUT") {
    const id = url.pathname.split("/").pop();
    const body = await parseBody(req);
    const list = readJSON(PRODUCTS_PATH, []);
    const idx = list.findIndex((p) => p.id === id);
    if (idx === -1) return send(res, 404, { error: "not found" });

    list[idx] = { ...list[idx], ...body };
    writeJSON(PRODUCTS_PATH, list);
    return send(res, 200, list[idx]);
  }

  if (url.pathname.startsWith("/api/products/") && req.method === "DELETE") {
    const id = url.pathname.split("/").pop();
    const list = readJSON(PRODUCTS_PATH, []);
    const next = list.filter((p) => p.id !== id);
    if (next.length === list.length) return send(res, 404, { error: "not found" });

    writeJSON(PRODUCTS_PATH, next);
    return send(res, 200, { success: true });
  }

  // --------- Orders ---------
  if (url.pathname === "/api/orders" && req.method === "GET") {
    const orders = readJSON(ORDERS_PATH, []);
    return send(res, 200, orders);
  }

  // --------- Search orders by date, product name, phone ---------
  if (url.pathname === "/api/orders/search" && req.method === "GET") {
    const { date, productName, phone } = {
      date: url.searchParams.get("date"),
      productName: url.searchParams.get("productName"),
      phone: url.searchParams.get("phone"),
    };

    if (!phone) {
      return send(res, 400, { error: "phone parameter required" });
    }

    const orders = readJSON(ORDERS_PATH, []);
    let filtered = orders.filter(order => order.phone === phone);

    if (date) {
      filtered = filtered.filter(order => {
        const orderDate = new Date(order.createdAt).toISOString().slice(0, 10);
        return orderDate === date;
      });
    }

    if (productName) {
      filtered = filtered.filter(order => {
        return order.items.some(item => item.name.toLowerCase().includes(productName.toLowerCase()));
      });
    }

    // Add status if not present
    filtered.forEach(order => {
      if (!order.status) {
        const daysSinceOrder = (Date.now() - new Date(order.createdAt).getTime()) / (1000 * 60 * 60 * 24);
        if (daysSinceOrder < 1) order.status = "Ordered";
        else if (daysSinceOrder < 3) order.status = "Processing";
        else if (daysSinceOrder < 7) order.status = "Shipped";
        else order.status = "Delivered";
      }
    });

    return send(res, 200, filtered);
  }

  // Get orders by user (phone number)
  if (url.pathname === "/api/orders/user" && req.method === "GET") {
    const phone = url.searchParams.get("phone");
    if (!phone) return send(res, 400, { error: "phone parameter required" });

    const orders = readJSON(ORDERS_PATH, []);
    const userOrders = orders.filter(order => order.phone === phone);

    // Add status if not present
    userOrders.forEach(order => {
      if (!order.status) {
        // Default status based on creation time
        const daysSinceOrder = (Date.now() - new Date(order.createdAt).getTime()) / (1000 * 60 * 60 * 24);
        if (daysSinceOrder < 1) order.status = "Ordered";
        else if (daysSinceOrder < 3) order.status = "Processing";
        else if (daysSinceOrder < 7) order.status = "Shipped";
        else order.status = "Delivered";
      }
    });

    return send(res, 200, userOrders);
  }

  // Get orders by user ID (for logged-in users)
  if (url.pathname.startsWith("/api/orders/user/") && req.method === "GET") {
    const userId = url.pathname.split("/").pop();
    if (!userId) return send(res, 400, { error: "user ID required" });

    const orders = readJSON(ORDERS_PATH, []);
    const userOrders = orders.filter(order => order.userId === userId);

    // Add status if not present
    userOrders.forEach(order => {
      if (!order.status) {
        // Default status based on creation time
        const daysSinceOrder = (Date.now() - new Date(order.createdAt).getTime()) / (1000 * 60 * 60 * 24);
        if (daysSinceOrder < 1) order.status = "Ordered";
        else if (daysSinceOrder < 3) order.status = "Processing";
        else if (daysSinceOrder < 7) order.status = "Shipped";
        else order.status = "Delivered";
      }
    });

    return send(res, 200, userOrders);
  }

  if (url.pathname === "/api/orders" && req.method === "POST") {
    const body = await parseBody(req);
    const required = ["name","phone","address","city","state","postalCode","paid","items"];
    for (const k of required) {
      if (!body[k]) return send(res, 400, { error: `missing ${k}` });
    }

    const orders = readJSON(ORDERS_PATH, []);
    const createdAt = new Date();
    const deliveryDate = new Date(createdAt);
    deliveryDate.setDate(deliveryDate.getDate() + 7); // Estimated delivery in 7 days

    const order = {
      id: (orders.reduce((m,o)=>Math.max(m, Number(o.id)||0), 0) + 1).toString(),
      createdAt: createdAt.toISOString(),
      deliveryDate: deliveryDate.toISOString(),
      status: "Ordered",
      userId: body.userId || null,
      ...body,
    };

    orders.push(order);
    writeJSON(ORDERS_PATH, orders);
    return send(res, 201, order);
  }

  // --------- Users ---------
  if (url.pathname === "/api/users" && req.method === "GET") {
    const users = readJSON(USERS_PATH, []);
    return send(res, 200, users);
  }

  // --------- Register New User ---------
  if (url.pathname === "/api/register" && req.method === "POST") {
    const body = await parseBody(req);
    const name = body.name?.trim();
    const email = body.email?.trim().toLowerCase();
    const phone = body.phone?.trim();
    const password = body.password?.trim();

    if (!name || !password || (!email && !phone)) {
      return send(res, 400, { error: "Name, password and (email or phone) required" });
    }

    const users = readJSON(USERS_PATH, []);
    const exists = users.find(
      u => (email && u.email.toLowerCase() === email) || (phone && u.phone === phone)
    );
    if (exists) return send(res, 409, { error: "User already exists" });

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
    return send(res, 201, user);
  }

  // --------- Login Existing User ---------
  if (url.pathname === "/api/login" && req.method === "POST") {
    const body = await parseBody(req);
    const email = body.email?.trim().toLowerCase();
    const password = body.password?.trim();

    if (!email || !password) return send(res, 400, { error: "Email and password required" });

    const users = readJSON(USERS_PATH, []);
    const user = users.find(u => u.email?.toLowerCase() === email && u.password === password);

    if (!user) return send(res, 401, { error: "Invalid email or password" });

    return send(res, 200, { success: true, user });
  }

  // --------- Add Item to Cart ---------
  if (url.pathname === "/api/add-to-cart" && req.method === "POST") {
    const body = await parseBody(req);
    const { email, productId, quantity } = body;

    if (!email || !productId || !quantity) {
      return send(res, 400, { error: "email, productId and quantity are required" });
    }

    const users = readJSON(USERS_PATH, []);
    const products = readJSON(PRODUCTS_PATH, []);

    const user = users.find(u => u.email?.toLowerCase() === email.toLowerCase());
    if (!user) return send(res, 404, { error: "user not found" });

    const product = products.find(p => p.id === productId);
    if (!product) return send(res, 404, { error: "product not found" });

    // update cart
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
    return send(res, 200, { success: true, cart: user.cart, total });
  }

  // --------- Get User Cart ---------
  if (url.pathname === "/api/cart" && req.method === "GET") {
    const email = url.searchParams.get("email");
    if (!email) return send(res, 400, { error: "email is required" });

    const users = readJSON(USERS_PATH, []);
    const user = users.find(u => u.email?.toLowerCase() === email.toLowerCase());
    if (!user) return send(res, 404, { error: "user not found" });

    const cart = user.cart.map(it => ({
      ...it,
      subtotal: it.price * it.quantity
    }));
    const total = cart.reduce((sum, it) => sum + it.subtotal, 0);

    return send(res, 200, { cart, total });
  }

  // --------- Admin Login ---------
  if (url.pathname === "/api/admin-login" && req.method === "POST") {
    const body = await parseBody(req);
    const { username, password } = body;
    const admin = readJSON(ADMIN_PATH, { username: "admin", password: "admin123" });

    if (username === admin.username && password === admin.password) {
      return send(res, 200, { success: true });
    } else {
      return send(res, 401, { success: false, message: "Invalid credentials" });
    }
  }

  // --------- Change Admin Password ---------
  if (url.pathname === "/api/change-password" && req.method === "POST") {
    const body = await parseBody(req);
    const { oldPass, newPass } = body;

    let admin = readJSON(ADMIN_PATH, { username: "admin", password: "admin123" });

    if (oldPass !== admin.password) {
      return send(res, 400, { success: false, message: "Old password is incorrect" });
    }

    admin.password = newPass;
    writeJSON(ADMIN_PATH, admin);

    return send(res, 200, { success: true, message: "Password updated successfully" });
  }

  // --------- Events ---------
  if (url.pathname === "/api/events" && req.method === "GET") {
    const events = readJSON(EVENTS_PATH, []);
    return send(res, 200, events);
  }

  if (url.pathname === "/api/events" && req.method === "POST") {
    const body = await parseBody(req);
    if (!body.name) return send(res, 400, { error: "name required" });

    const events = readJSON(EVENTS_PATH, []);
    const maxId = events.reduce((max, e) => Math.max(max, Number(e.id)), 0);

    const event = {
      id: (maxId + 1).toString(),
      name: body.name,
      date: body.date || "",
      description: body.description || "",
      location: body.location || ""
    };

    events.push(event);
    writeJSON(EVENTS_PATH, events);
    return send(res, 201, event);
  }

  if (url.pathname.startsWith("/api/events/") && req.method === "PUT") {
    const id = url.pathname.split("/").pop();
    const body = await parseBody(req);
    const events = readJSON(EVENTS_PATH, []);
    const idx = events.findIndex((e) => e.id === id);
    if (idx === -1) return send(res, 404, { error: "not found" });

    events[idx] = { ...events[idx], ...body };
    writeJSON(EVENTS_PATH, events);
    return send(res, 200, events[idx]);
  }

  if (url.pathname.startsWith("/api/events/") && req.method === "DELETE") {
    const id = url.pathname.split("/").pop();
    const events = readJSON(EVENTS_PATH, []);
    const next = events.filter((e) => e.id !== id);
    if (next.length === events.length) return send(res, 404, { error: "not found" });

    writeJSON(EVENTS_PATH, next);
    return send(res, 200, { success: true });
  }

  // --------- Razorpay Payment ---------
  if (url.pathname === "/api/create-order" && req.method === "POST") {
    const body = await parseBody(req);
    const amount = Number(body.amount);
    if (!amount || amount <= 0) return send(res, 400, { error: "Invalid amount" });

    const options = {
      amount: amount * 100, // amount in paisa
      currency: "INR",
      receipt: "receipt_" + Date.now(),
    };

    try {
      const order = await razorpay.orders.create(options);
      return send(res, 200, { orderId: order.id, amount: order.amount, currency: order.currency });
    } catch (error) {
      console.error(error);
      return send(res, 500, { error: "Failed to create order" });
    }
  }

  if (url.pathname === "/api/verify-payment" && req.method === "POST") {
    const body = await parseBody(req);
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = body;

    const sign = razorpay_order_id + "|" + razorpay_payment_id;
    const expectedSign = crypto.createHmac("sha256", razorpay.key_secret)
      .update(sign.toString())
      .digest("hex");

    if (razorpay_signature === expectedSign) {
      return send(res, 200, { success: true, message: "Payment verified successfully" });
    } else {
      return send(res, 400, { success: false, message: "Payment verification failed" });
    }
  }

  // --------- Invoice PDF Generation ---------
  if (req.method === 'GET' && url.pathname.startsWith('/api/orders/') && url.pathname.endsWith('/invoice')) {
    const orderId = url.pathname.split('/')[3];
    if (!orderId) {
      return send(res, 400, { error: 'Order ID required' });
    }

    const orders = readJSON(ORDERS_PATH, []);
    const order = orders.find(o => o.id === orderId);
    if (!order) {
      return send(res, 404, { error: 'Order not found' });
    }

    // Generate PDF invoice
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename=invoice_${orderId}.pdf`,
      'Access-Control-Allow-Origin': '*',
    });
    doc.pipe(res);

    // Invoice Header
    doc.fontSize(20).text('Invoice', { align: 'center' });
    doc.moveDown();

    // Order Info
    doc.fontSize(12).text(`Order ID: ${order.id}`);
    doc.text(`Date: ${new Date(order.createdAt).toLocaleString()}`);
    doc.text(`Customer: ${order.name}`);
    doc.text(`Phone: ${order.phone}`);
    doc.text(`Address: ${order.address}, ${order.city}, ${order.state} - ${order.postalCode}`);
    doc.moveDown();

    // Table Header
    doc.fontSize(14).text('Items:', { underline: true });
    doc.moveDown(0.5);

    // Table Columns
    doc.fontSize(12);
    doc.text('Product', { continued: true, width: 200 });
    doc.text('Qty', { continued: true, width: 50, align: 'right' });
    doc.text('Price', { continued: true, width: 70, align: 'right' });
    doc.text('Total', { align: 'right' });
    doc.moveDown(0.5);

    // Items
    let totalAmount = 0;
    order.items.forEach(item => {
      const itemTotal = item.qty * item.price;
      totalAmount += itemTotal;
      doc.text(item.name, { continued: true, width: 200 });
      doc.text(item.qty.toString(), { continued: true, width: 50, align: 'right' });
      doc.text(`₹${item.price.toFixed(2)}`, { continued: true, width: 70, align: 'right' });
      doc.text(`₹${itemTotal.toFixed(2)}`, { align: 'right' });
    });
    doc.moveDown();

    // Total Amount
    doc.fontSize(14).text(`Total Amount: ₹${totalAmount.toFixed(2)}`, { align: 'right' });
    doc.moveDown();

    // Payment Status
    doc.fontSize(12).text(`Payment Status: ${order.paid ? 'Paid' : 'Pending'}`, { align: 'right' });

    doc.end();
    return;
  }

  // --------- Fallback: Static Files ---------
  return serveStatic(req, res);
});

// ------------------ Start Server ------------------
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`✅ Server running at http://localhost:${PORT}`);
});
