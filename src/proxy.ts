import { clerkMiddleware } from "@clerk/nextjs/server";

// Everything the browser may talk to besides this site and Clerk: the Convex
// deployment, over HTTPS and over its WebSocket.
function convexOrigins(): string[] {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url) return [];
  const { protocol, host } = new URL(url);
  return [`${protocol}//${host}`, `${protocol === "https:" ? "wss" : "ws"}://${host}`];
}

// Bare on purpose: this lets Clerk read the session and adds the CSP. Each
// page protects itself with auth.protect(), because a path check here can be
// bypassed.
export default clerkMiddleware({
  contentSecurityPolicy: {
    strict: true,
    directives: {
      "connect-src": convexOrigins(),
      // Clerk's sign-in card draws a small inline SVG pattern.
      "img-src": ["data:"],
      "frame-ancestors": ["'none'"],
      "object-src": ["'none'"],
      "base-uri": ["'self'"],
    },
  },
});

export const config = {
  matcher: [
    // Skip Next.js internals and static files.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
