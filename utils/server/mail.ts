import { putFile } from "./storage";

/**
 * Outgoing email.
 *  - RESEND_API_KEY set: sent with Resend (https://resend.com) from MAIL_FROM,
 *    e.g. "Flipbook Studio <no-reply@yourdomain.com>" (the domain must be verified in Resend).
 *  - Otherwise (development): nothing is sent; each message is printed in the server console
 *    and saved to outbox/ in storage so you can open the links.
 * SERVER ONLY.
 */
export type Mail = { to: string; subject: string; text: string };

export async function sendMail(mail: Mail): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  if (key) return sendWithResend(key, mail);

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = `To: ${mail.to}\nSubject: ${mail.subject}\nDate: ${new Date().toUTCString()}\n\n${mail.text}`;
  await putFile(`outbox/${stamp}-${crypto.randomUUID().slice(0, 8)}.txt`, Buffer.from(file));
  if (process.env.NODE_ENV !== "test") console.log(`[mail] to ${mail.to}: ${mail.subject}\n${mail.text}`);
}

async function sendWithResend(key: string, mail: Mail) {
  const from = process.env.MAIL_FROM;
  if (!from) throw new Error("RESEND_API_KEY is set but MAIL_FROM is missing");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, text: mail.text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    // Never include the message in the log: it can hold a sign-in or reset link.
    throw new Error(`Sending email failed: ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`);
  }
}
