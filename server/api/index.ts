import { create_router } from "@/server/http/router";
import { INTERNAL_API_BASE } from "@/common/api_client";
import { internal_routes } from "./internal/routes";

/** The app's API: our own pages and the public reader (session cookie). */
export const dispatch_internal = create_router({ base: INTERNAL_API_BASE, routes: internal_routes });
