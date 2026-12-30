// Outgoing email through Resend's HTTPS API (https://resend.com/docs/api-reference/emails/send-email).
// RESEND_API_KEY switches it on; MAIL_FROM must be an address on a domain verified in Resend.
// Without a key, development prints the message to the console so the flow can be tried
// locally; production only logs that nothing was sent.
const RESEND_URL = "https://api.resend.com/emails";

export const mailFrom = () => process.env.MAIL_FROM || "SastaGram <no-reply@mohitpatel.org>";

export const emailEnabled = () => Boolean(process.env.RESEND_API_KEY);

export async function sendEmail({ to, subject, html, text }) {
  if (!emailEnabled()) {
    if (process.env.NODE_ENV === "production") {
      console.warn(`[email] RESEND_API_KEY is not set; "${subject}" was not sent.`);
    } else if (process.env.NODE_ENV !== "test") {
      console.log(`[email] (not sent, no RESEND_API_KEY) to=${to} subject="${subject}"\n${text}`);
    }
    return { sent: false };
  }
  const response = await fetch(RESEND_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from: mailFrom(), to: [to], subject, html, text }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Resend answered ${response.status} ${detail.slice(0, 300)}`);
  }
  return { sent: true };
}

export const escapeHtml = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
