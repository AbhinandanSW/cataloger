import type { Route } from "./_lib/router";
import * as health from "./health/handler";
import * as apiKeys from "./apiKeys/handler";
import * as auth from "./auth/handler";
import * as plan from "./plan/handler";
import * as workspaces from "./workspaces/handler";
import * as members from "./members/handler";
import * as folders from "./folders/handler";
import * as uploads from "./uploads/handler";
import * as publications from "./publications/handler";
import * as pages from "./pages/handler";
import * as assets from "./assets/handler";
import * as products from "./products/handler";
import * as feeds from "./feeds/handler";
import * as analytics from "./analytics/handler";
import * as catalogs from "./catalogs/handler";
import * as viewer from "./viewer/handler";
import * as orders from "./orders/handler";
import * as files from "./files/handler";

/**
 * Every API endpoint, served under /api/v1 (see app/api/v1/[...path]/route.ts).
 *   auth: "user"     -> must be signed in (handler gets ctx.user)
 *         "optional" -> ctx.user set if signed in
 *         "public"   -> no session lookup
 * Path params: ":name" = one segment, "*name" = rest of the path.
 */
export const routes: Route[] = [
  // ---- Health
  { method: "GET", path: "/health", auth: "public", handler: health.check },
  // ---- Auth
  { method: "POST", path: "/auth/signup", auth: "public", handler: auth.signup },
  { method: "POST", path: "/auth/login", auth: "public", handler: auth.login },
  { method: "POST", path: "/auth/login/two-step", auth: "public", handler: auth.loginTwoStep },
  { method: "GET", path: "/me/two-step", auth: "user", handler: auth.twoStepStatus },
  { method: "POST", path: "/me/two-step/setup", auth: "user", handler: auth.twoStepSetup },
  { method: "POST", path: "/me/two-step/enable", auth: "user", handler: auth.twoStepEnable },
  { method: "POST", path: "/me/two-step/disable", auth: "user", handler: auth.twoStepDisable },
  { method: "POST", path: "/auth/logout", auth: "optional", handler: auth.logout },
  { method: "POST", path: "/auth/forgot", auth: "public", handler: auth.forgotPassword },
  { method: "POST", path: "/auth/reset", auth: "public", handler: auth.resetPassword },
  { method: "GET", path: "/me", auth: "user", handler: auth.me },
  { method: "PATCH", path: "/me", auth: "user", handler: auth.updateMe },
  { method: "POST", path: "/me/password", auth: "user", handler: auth.changePassword },
  // ---- Workspaces & members
  { method: "GET", path: "/workspaces", auth: "user", handler: workspaces.list },
  { method: "POST", path: "/workspaces", auth: "user", handler: workspaces.create },
  { method: "GET", path: "/workspaces/:ws", auth: "user", handler: workspaces.get, apiKey: true },
  { method: "PATCH", path: "/workspaces/:ws", auth: "user", handler: workspaces.update },
  { method: "GET", path: "/workspaces/:ws/plan", auth: "user", handler: plan.get },
  { method: "PUT", path: "/workspaces/:ws/plan", auth: "user", handler: plan.update },
  { method: "GET", path: "/workspaces/:ws/api-keys", auth: "user", handler: apiKeys.list },
  { method: "POST", path: "/workspaces/:ws/api-keys", auth: "user", handler: apiKeys.create },
  { method: "DELETE", path: "/api-keys/:id", auth: "user", handler: apiKeys.revoke },
  { method: "GET", path: "/workspaces/:ws/members", auth: "user", handler: members.list },
  { method: "POST", path: "/workspaces/:ws/members", auth: "user", handler: members.invite },
  { method: "PATCH", path: "/workspaces/:ws/members/:userId", auth: "user", handler: members.updateRole },
  { method: "DELETE", path: "/workspaces/:ws/members/:userId", auth: "user", handler: members.remove },
  // ---- Folders
  { method: "GET", path: "/workspaces/:ws/folders", auth: "user", handler: folders.tree },
  { method: "POST", path: "/workspaces/:ws/folders", auth: "user", handler: folders.create },
  { method: "PATCH", path: "/folders/:id", auth: "user", handler: folders.update },
  { method: "DELETE", path: "/folders/:id", auth: "user", handler: folders.remove },
  // ---- Uploads (local stand-in for signed S3 URLs)
  { method: "POST", path: "/uploads/presign", auth: "user", handler: uploads.presign },
  { method: "PUT", path: "/uploads/:key", auth: "user", handler: uploads.receive },
  // ---- Publications
  { method: "GET", path: "/workspaces/:ws/publications", auth: "user", handler: publications.list, apiKey: true },
  { method: "POST", path: "/workspaces/:ws/publications", auth: "user", handler: publications.create },
  { method: "POST", path: "/workspaces/:ws/catalogs", auth: "user", handler: catalogs.create, apiKey: true },
  { method: "POST", path: "/workspaces/:ws/catalogs/preview", auth: "user", handler: catalogs.preview },
  { method: "POST", path: "/publications/:id/rebuild", auth: "user", handler: catalogs.rebuild, apiKey: true },
  { method: "GET", path: "/publications/:id", auth: "user", handler: publications.get, apiKey: true },
  { method: "PATCH", path: "/publications/:id", auth: "user", handler: publications.update },
  { method: "DELETE", path: "/publications/:id", auth: "user", handler: publications.remove },
  { method: "GET", path: "/publications/:id/progress", auth: "user", handler: publications.progress, apiKey: true },
  { method: "POST", path: "/publications/:id/status", auth: "user", handler: publications.changeStatus, apiKey: true },
  { method: "POST", path: "/publications/:id/publish", auth: "user", handler: publications.publish, apiKey: true },
  { method: "GET", path: "/publications/:id/versions", auth: "user", handler: publications.versions, apiKey: true },
  { method: "POST", path: "/publications/:id/versions/:version/restore", auth: "user", handler: publications.restoreVersion },
  { method: "POST", path: "/publications/:id/replace-pdf", auth: "user", handler: publications.replacePdf },
  { method: "POST", path: "/publications/:id/duplicate", auth: "user", handler: publications.duplicate },
  // ---- Pages & hotspots (editor)
  { method: "GET", path: "/publications/:id/pages", auth: "user", handler: pages.list, apiKey: true },
  { method: "PUT", path: "/publications/:id/pages/:n/overlays", auth: "user", handler: pages.saveOverlays },
  { method: "POST", path: "/publications/:id/pages/reorder", auth: "user", handler: pages.reorder },
  { method: "GET", path: "/publications/:id/outline", auth: "user", handler: pages.outline },
  { method: "POST", path: "/publications/:id/pages/insert", auth: "user", handler: publications.insertPages },
  { method: "POST", path: "/publications/:id/overlays/import", auth: "user", handler: pages.importOverlays },
  { method: "POST", path: "/publications/:id/hotspots/detect", auth: "user", handler: pages.detectHotspots },
  { method: "GET", path: "/publications/:id/jobs/:jobId", auth: "user", handler: pages.job },
  // ---- Media library
  { method: "GET", path: "/workspaces/:ws/assets", auth: "user", handler: assets.list },
  { method: "POST", path: "/workspaces/:ws/assets", auth: "user", handler: assets.create },
  { method: "PATCH", path: "/assets/:id", auth: "user", handler: assets.update },
  { method: "DELETE", path: "/assets/:id", auth: "user", handler: assets.remove },
  // ---- Products & feeds
  { method: "GET", path: "/workspaces/:ws/products", auth: "user", handler: products.search, apiKey: true },
  { method: "GET", path: "/workspaces/:ws/products/facets", auth: "user", handler: products.facets, apiKey: true },
  { method: "GET", path: "/products/:id", auth: "user", handler: products.get, apiKey: true },
  { method: "GET", path: "/workspaces/:ws/feeds", auth: "user", handler: feeds.list, apiKey: true },
  { method: "POST", path: "/workspaces/:ws/feeds", auth: "user", handler: feeds.create },
  { method: "POST", path: "/feeds/preview", auth: "user", handler: feeds.preview },
  { method: "GET", path: "/feeds/:id", auth: "user", handler: feeds.get, apiKey: true },
  { method: "PATCH", path: "/feeds/:id", auth: "user", handler: feeds.update },
  { method: "DELETE", path: "/feeds/:id", auth: "user", handler: feeds.remove },
  { method: "POST", path: "/feeds/:id/sync", auth: "user", handler: feeds.sync, apiKey: true },
  { method: "GET", path: "/feeds/:id/runs", auth: "user", handler: feeds.runs, apiKey: true },
  // ---- Analytics
  { method: "GET", path: "/publications/:id/analytics", auth: "user", handler: analytics.publication, apiKey: true },
  { method: "GET", path: "/publications/:id/report", auth: "user", handler: analytics.report, apiKey: true },
  { method: "GET", path: "/workspaces/:ws/analytics", auth: "user", handler: analytics.workspace, apiKey: true },
  // ---- Public viewer API (no login)
  { method: "GET", path: "/v/:ws/publications", auth: "public", handler: viewer.archive },
  { method: "GET", path: "/v/:ws/:slug/manifest", auth: "optional", handler: viewer.manifest },
  { method: "GET", path: "/v/:ws/:slug/pages", auth: "optional", handler: viewer.pages },
  { method: "POST", path: "/v/products/resolve", auth: "public", handler: viewer.resolveProducts },
  { method: "GET", path: "/v/:ws/:slug/search", auth: "public", handler: viewer.search },
  { method: "POST", path: "/v/:ws/:slug/unlock", auth: "public", handler: viewer.unlock },
  { method: "POST", path: "/v/events", auth: "public", handler: viewer.events },
  // ---- Checkout (reader) and Sales (studio + API keys for syncing orders elsewhere)
  { method: "POST", path: "/v/checkout/code", auth: "public", handler: orders.requestCode },
  { method: "POST", path: "/v/checkout/verify", auth: "public", handler: orders.verifyCode },
  { method: "POST", path: "/v/orders", auth: "public", handler: orders.place },
  { method: "GET", path: "/workspaces/:ws/orders", auth: "user", handler: orders.list, apiKey: true },
  { method: "GET", path: "/orders/:id", auth: "user", handler: orders.get, apiKey: true },
  { method: "PATCH", path: "/orders/:id", auth: "user", handler: orders.update, apiKey: true },
  // ---- Files (local storage)
  { method: "GET", path: "/files/*key", auth: "public", handler: files.serve },
];
