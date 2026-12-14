/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as admin from "../admin.js";
import type * as crons from "../crons.js";
import type * as deliveries from "../deliveries.js";
import type * as http from "../http.js";
import type * as lib_audit from "../lib/audit.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_availability from "../lib/availability.js";
import type * as lib_dates from "../lib/dates.js";
import type * as lib_deliveries from "../lib/deliveries.js";
import type * as lib_domain from "../lib/domain.js";
import type * as lib_errors from "../lib/errors.js";
import type * as lib_loanRules from "../lib/loanRules.js";
import type * as lib_loanTransitions from "../lib/loanTransitions.js";
import type * as lib_n8nBodies from "../lib/n8nBodies.js";
import type * as lib_rateLimits from "../lib/rateLimits.js";
import type * as lib_removeTool from "../lib/removeTool.js";
import type * as lib_signing from "../lib/signing.js";
import type * as lib_toolRules from "../lib/toolRules.js";
import type * as loans from "../loans.js";
import type * as tools from "../tools.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  admin: typeof admin;
  crons: typeof crons;
  deliveries: typeof deliveries;
  http: typeof http;
  "lib/audit": typeof lib_audit;
  "lib/auth": typeof lib_auth;
  "lib/availability": typeof lib_availability;
  "lib/dates": typeof lib_dates;
  "lib/deliveries": typeof lib_deliveries;
  "lib/domain": typeof lib_domain;
  "lib/errors": typeof lib_errors;
  "lib/loanRules": typeof lib_loanRules;
  "lib/loanTransitions": typeof lib_loanTransitions;
  "lib/n8nBodies": typeof lib_n8nBodies;
  "lib/rateLimits": typeof lib_rateLimits;
  "lib/removeTool": typeof lib_removeTool;
  "lib/signing": typeof lib_signing;
  "lib/toolRules": typeof lib_toolRules;
  loans: typeof loans;
  tools: typeof tools;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
