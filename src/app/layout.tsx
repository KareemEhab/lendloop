import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { Announcer } from "@/components/Announcer";
import { ConvexClientProvider } from "@/components/ConvexClientProvider";
import { SiteHeader } from "@/components/SiteHeader";
import { ThemeScript } from "@/components/ThemeScript";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "LendLoop", template: "%s · LendLoop" },
  description: "Borrow what you need. Lend what you don't.",
};

// A nonce-based Content-Security-Policy needs every page rendered per request,
// so there is no prerendered shell to carry scripts without a nonce.
export const instant = false;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <ThemeScript nonce={nonce} />
      </head>
      <body>
        <a href="#main" className="skip-link">
          Skip to main content
        </a>
        <ClerkProvider
          nonce={nonce}
          appearance={{
            variables: {
              colorPrimary: "var(--accent)",
              colorBackground: "var(--surface-raised)",
              colorForeground: "var(--text)",
              colorMutedForeground: "var(--text-muted)",
              colorPrimaryForeground: "var(--on-accent)",
              colorInput: "var(--surface-raised)",
              colorInputForeground: "var(--text)",
              colorDanger: "var(--danger)",
            },
          }}
        >
          <ConvexClientProvider>
            <Announcer>
              <SiteHeader />
              <main id="main" className="page">
                {children}
              </main>
            </Announcer>
          </ConvexClientProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
