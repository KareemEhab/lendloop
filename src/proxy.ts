import { clerkMiddleware } from "@clerk/nextjs/server";

// Bare on purpose: this only lets Clerk read the session. Each page protects
// itself with auth.protect(), because a path check here can be bypassed.
export default clerkMiddleware();

export const config = {
  matcher: [
    // Skip Next.js internals and static files.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
