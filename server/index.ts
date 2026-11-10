import { createRouter } from "./_lib/router";
import { routes } from "./routes";

/** The backend entry point: matches a path under /api/v1 to its handler. */
export const dispatch = createRouter(routes);
