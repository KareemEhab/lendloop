import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Announcer } from "@/components/Announcer";
import { ConvexClientProvider } from "@/components/ConvexClientProvider";
import { SiteHeader } from "@/components/SiteHeader";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "LendLoop", template: "%s · LendLoop" },
  description: "Borrow what you need. Lend what you don't.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="skip-link">
          Skip to main content
        </a>
        <ClerkProvider>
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
