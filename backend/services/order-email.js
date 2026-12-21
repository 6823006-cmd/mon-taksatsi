const nodemailer = require("nodemailer");

// Хадгалагдсан захиалгын мэдээллийг серверийн SMTP тохиргоогоор илгээнэ.
const mailTransporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.OIN_TAKSATSI_GMAIL_USER,
    pass: process.env.OIN_TAKSATSI_GMAIL_APP_PASSWORD
  }
});

async function sendOrderEmail(order, customer, items) {
  if (!process.env.OIN_TAKSATSI_GMAIL_USER ||
      !process.env.OIN_TAKSATSI_GMAIL_APP_PASSWORD) return;

  const lines = items.map(item =>
    `${item.name} — ${item.quantity} ш — ${item.price} ₮`
  ).join("\n");
  const waitingForWire = order.paymentMethod === "wire";

  const body = [
    `Захиалгын дугаар: ${order.orderNumber}`,
    `Хэрэглэгч: ${customer.name}`,
    `Утас: ${customer.phone}`,
    `Имэйл: ${customer.email}`,
    `Хаяг: ${customer.address}`,
    `Тайлбар: ${customer.note || "Байхгүй"}`,
    "",
    "Бүтээгдэхүүн:",
    lines,
    "",
    `Нийт: ${order.total} ₮`,
    `Төлөв: ${waitingForWire ? "QPay төлбөр хүлээгдэж байна" : order.status}`,
    "",
    "Ойн Таксаци ХХК"
  ].join("\n");

  const recipients = [
    {
      to: customer.email,
      subject: `Ойн Таксаци — ${order.orderNumber}`,
      text: `Сайн байна уу!\n${waitingForWire
        ? "Таны захиалгын мэдээллийг хүлээн авлаа. QPay төлбөр баталгаажсаны дараа захиалга үргэлжилнэ."
        : "Таны захиалга бүртгэгдлээ."}\n\n${body}`
    }
  ];

  if (process.env.OIN_TAKSATSI_ORDER_EMAIL) {
    recipients.push({
      to: process.env.OIN_TAKSATSI_ORDER_EMAIL,
      subject: `ШИНЭ ЗАХИАЛГА — ${order.orderNumber}`,
      text: body
    });
  }

  for (const mail of recipients) {
    try {
      await mailTransporter.sendMail({
        from: process.env.OIN_TAKSATSI_GMAIL_USER,
        ...mail
      });
    } catch (error) {
      console.error("Gmail алдаа:", error.message);
    }
  }
}

module.exports = { sendOrderEmail };
