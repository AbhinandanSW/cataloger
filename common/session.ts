/**
 * Session cookie name. Lives in a dependency-free module so proxy.ts (which must not
 * load the database) and the API can share it.
 */
export const SESSION_COOKIE = "fb_session";
