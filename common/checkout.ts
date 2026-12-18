/**
 * Whether buyers confirm their email with a one-time code before ordering. On unless
 * NEXT_PUBLIC_CHECKOUT_EMAIL_CODES=off: the local product sends no email, so orders go through
 * with the email as typed. Read by the server and the reader (inlined at build time).
 */
export const checkout_email_codes_on = () => process.env.NEXT_PUBLIC_CHECKOUT_EMAIL_CODES !== "off";
