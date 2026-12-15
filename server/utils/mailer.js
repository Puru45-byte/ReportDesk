const dns = require("dns");
const net = require("net");
const nodemailer = require("nodemailer");

function isSmtpConfigured() {
  return Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_PORT &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS &&
      process.env.SMTP_FROM
  );
}

function escHtml(str) {
  return String(str == null ? "" : str).replace(/[&<>"]/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;"
  }[c]));
}

async function createSmtpTransport() {
  if (!isSmtpConfigured()) return null;

  const rawHost = process.env.SMTP_HOST.trim();
  const port = Number(process.env.SMTP_PORT) || 587;
  let connectHost = rawHost;

  // Resolve IPv4 explicitly to avoid Windows dns.lookup timeouts while keeping TLS SNI verification
  if (!net.isIP(rawHost)) {
    try {
      const addrs = await dns.promises.resolve4(rawHost);
      if (addrs && addrs.length) connectHost = addrs[0];
    } catch {
      connectHost = rawHost;
    }
  }

  return nodemailer.createTransport({
    host: connectHost,
    port,
    secure: port === 465,
    tls: { servername: rawHost },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
}

async function sendContactNotification({ id, name, email, topic, orderId, message }) {
  const transporter = await createSmtpTransport();
  if (!transporter) {
    return { sent: false, reason: "smtp_not_configured" };
  }

  const to = process.env.CONTACT_TO || "reportdesk@outlook.in";
  const subject = `ReportDesk support: ${topic} from ${name}`;

  const text = [
    `You received a new support message on ReportDesk.`,
    "",
    `From: ${name} (${email})`,
    `Topic: ${topic}`,
    `Order ID: ${orderId || "Not provided"}`,
    `Reference: ${id}`,
    "",
    "Message:",
    message,
    "",
    "Reply directly to this email to respond to the student."
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#F7FBFE;font-family:Arial,Helvetica,sans-serif;color:#06223B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #DCEAF3;border-radius:12px;">
    <tr>
      <td style="padding:22px 24px;border-bottom:1px solid #DCEAF3;">
        <h2 style="margin:0;font-size:18px;color:#06223B;">New ReportDesk Support Message</h2>
        <p style="margin:6px 0 0;font-size:13px;color:#4F6A80;">${escHtml(topic)}</p>
      </td>
    </tr>
    <tr>
      <td style="padding:20px 24px;font-size:14px;line-height:1.6;">
        <p style="margin:0 0 8px;"><strong>Name:</strong> ${escHtml(name)}</p>
        <p style="margin:0 0 8px;"><strong>Email:</strong> ${escHtml(email)}</p>
        <p style="margin:0 0 8px;"><strong>Order ID:</strong> ${escHtml(orderId || "Not provided")}</p>
        <div style="margin:16px 0 0;padding:14px;background:#F7FBFE;border:1px solid #DCEAF3;border-radius:8px;white-space:pre-wrap;">${escHtml(message)}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:14px 24px;border-top:1px solid #DCEAF3;font-size:12px;color:#4F6A80;">
        Reference ID: ${escHtml(id)} &middot; Reply directly to respond to ${escHtml(email)}.
      </td>
    </tr>
  </table>
</body>
</html>`;

  await transporter.sendMail({
    from: process.env.SMTP_FROM,
    to,
    replyTo: email,
    subject,
    text,
    html
  });

  return { sent: true };
}

module.exports = {
  isSmtpConfigured,
  createSmtpTransport,
  sendContactNotification
};
