import { put_file } from "./storage";

/**
 * Outgoing email, sent by the first one configured:
 *  - SMTP_HOST (+ SMTP_PORT, SMTP_USER, SMTP_PASS): any SMTP server. For testing without a
 *    domain, a Gmail account with an app password works (smtp.gmail.com, 465, about 500 a day).
 *  - RESEND_API_KEY: Resend's API. Needs a verified domain to send to anyone but yourself.
 *  - Neither (development): nothing is sent; each message is printed in the server console
 *    and saved to outbox/ in storage so you can open the links.
 * MAIL_FROM is the sender, e.g. "WizCatalog <you@gmail.com>". SERVER ONLY.
 */
export type Mail = { to: string; subject: string; text: string };

export async function send_mail(mail: Mail): Promise<void> {
  if (process.env.SMTP_HOST) return send_with_smtp(mail);
  if (process.env.RESEND_API_KEY) return send_with_resend(process.env.RESEND_API_KEY, mail);

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = `To: ${mail.to}\nSubject: ${mail.subject}\nDate: ${new Date().toUTCString()}\n\n${mail.text}`;
  await put_file(`outbox/${stamp}-${crypto.randomUUID().slice(0, 8)}.txt`, Buffer.from(file));
  if (process.env.NODE_ENV !== "test") console.log(`[mail] to ${mail.to}: ${mail.subject}\n${mail.text}`);
}

function sender() {
  const from = process.env.MAIL_FROM || process.env.SMTP_USER;
  if (!from) throw new Error("Set MAIL_FROM to send email");
  return from;
}

type Transport = { sendMail: (m: { from: string; to: string; subject: string; text: string }) => Promise<unknown> };
const global_for_mail = globalThis as unknown as { __smtp?: Transport };

async function send_with_smtp(mail: Mail) {
  if (!global_for_mail.__smtp) {
    const { createTransport } = await import("nodemailer");
    const port = Number(process.env.SMTP_PORT ?? 465);
    global_for_mail.__smtp = createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465, // 587 upgrades with STARTTLS
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? "" } : undefined,
      connectionTimeout: 10_000,
    });
  }
  await global_for_mail.__smtp.sendMail({ from: sender(), to: mail.to, subject: mail.subject, text: mail.text });
}

async function send_with_resend(key: string, mail: Mail) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from: sender(), to: [mail.to], subject: mail.subject, text: mail.text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    // Never include the message in the log: it can hold a sign-in or reset link.
    throw new Error(`Sending email failed: ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`);
  }
}
