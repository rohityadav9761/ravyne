const crypto = require("crypto");
const Razorpay = require("razorpay");

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID || 'rzp_test_REDAdena0R85Se',
  key_secret: process.env.RAZORPAY_KEY_SECRET || 'WZXWAtyKjhy03VTOD9w3xURm',
});

module.exports = async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = url.pathname;

  if (req.method === "POST" && pathname === "/api/create-order") {
    let body = "";
    req.on("data", chunk => {
      body += chunk.toString();
    });
    req.on("end", () => {
      try {
        const data = JSON.parse(body);
        const amount = Number(data.amount);
        if (!amount || amount <= 0) {
          res.status(400).json({ error: "Invalid amount" });
          return;
        }

        const options = {
          amount: amount * 100, // amount in paisa
          currency: "INR",
          receipt: "receipt_" + Date.now(),
        };

        razorpay.orders.create(options, (err, order) => {
          if (err) {
            console.error(err);
            res.status(500).json({ error: "Failed to create order" });
          } else {
            res.status(200).json({ orderId: order.id, amount: order.amount, currency: order.currency });
          }
        });
      } catch (e) {
        res.status(400).json({ error: "Invalid JSON" });
      }
    });
  } else if (req.method === "POST" && pathname === "/api/verify-payment") {
    let body = "";
    req.on("data", chunk => {
      body += chunk.toString();
    });
    req.on("end", () => {
      try {
        const data = JSON.parse(body);
        const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = data;

        const sign = razorpay_order_id + "|" + razorpay_payment_id;
        const expectedSign = crypto.createHmac("sha256", razorpay.key_secret)
          .update(sign.toString())
          .digest("hex");

        if (razorpay_signature === expectedSign) {
          res.status(200).json({ success: true, message: "Payment verified successfully" });
        } else {
          res.status(400).json({ success: false, message: "Payment verification failed" });
        }
      } catch (e) {
        res.status(400).json({ error: "Invalid JSON" });
      }
    });
  } else {
    res.status(405).json({ error: "Method not allowed" });
  }
};
