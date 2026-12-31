/**
 * Whether people open the app over HTTPS (APP_URL). Only then may cookies be marked Secure:
 * over plain http on this computer or the local network some browsers would drop them.
 */
export const served_over_https = () => /^https:/i.test(process.env.APP_URL ?? "");
