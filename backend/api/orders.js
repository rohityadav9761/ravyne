const fs = require("fs");
const path = require("path");
const PDFDocument = require("pdfkit");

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

  if (req.method === "GET" && pathname === "/api/orders") {
    const orders = readJSON(ORDERS_PATH, []);
    res.status(200).json(orders);
  } else if (req.method === "GET" && pathname === "/api/orders/search") {
    const date = searchParams.get("date");
    const productName = searchParams.get("productName");
    const phone = searchParams.get("phone");

    if (!phone) {
      res.status(400).json({ error: "phone parameter required" });
      return;
    }

    let orders = readJSON(ORDERS_PATH, []);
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

    filtered.forEach(order => {
      if (!order.status) {
        const daysSinceOrder = (Date.now() - new Date(order.createdAt).getTime()) / (1000 * 60 * 60 * 24);
        if (daysSinceOrder < 1) order.status = "Ordered";
        else if (daysSinceOrder < 3) order.status = "Processing";
        else if (daysSinceOrder < 7) order.status = "Shipped";
        else order.status = "Delivered";
      }
    });

    res.status(200).json(filtered);
  } else if (req.method === "POST" && pathname === "/api/orders") {
    let body = "";
    req.on("data", chunk => {
      body += chunk.toString();
    });
    req.on("end", () => {
      try {
        const data = JSON.parse(body);
        const required = ["name","phone","address","city","state","postalCode","paid","items"];
        for (const k of required) {
          if (!data[k]) {
            res.status(400).json({ error: `missing ${k}` });
            return;
          }
        }

        const orders = readJSON(ORDERS_PATH, []);
        const createdAt = new Date();
        const deliveryDate = new Date(createdAt);
        deliveryDate.setDate(deliveryDate.getDate() + 7);

        const order = {
          id: (orders.reduce((m,o)=>Math.max(m, Number(o.id)||0), 0) + 1).toString(),
          createdAt: createdAt.toISOString(),
          deliveryDate: deliveryDate.toISOString(),
          status: "Ordered",
          userId: data.userId || null,
          ...data,
        };

        orders.push(order);
        writeJSON(ORDERS_PATH, orders);
        res.status(201).json(order);
      } catch (e) {
        res.status(400).json({ error: "Invalid JSON" });
      }
    });
  } else if (req.method === "GET" && pathname.match(/^\/api\/orders\/[^\/]+\/invoice$/)) {
    const orderId = pathname.split('/')[3];
    if (!orderId) {
      res.status(400).json({ error: 'Order ID required' });
      return;
    }

    const orders = readJSON(ORDERS_PATH, []);
    const order = orders.find(o => o.id === orderId);
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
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
  } else {
    res.status(405).json({ error: "Method not allowed" });
  }
};
