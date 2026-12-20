import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { Suspense } from "react";
import { SignedInNav } from "./SignedInNav";
import { ThemeSwitch } from "./ThemeSwitch";

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Link href="/" className="wordmark">
          LendLoop
        </Link>
        {/* Reads the session on the server, so it streams in behind Suspense. */}
        <Suspense fallback={null}>
          <Show when="signed-in">
            <SignedInNav />
            <UserButton />
          </Show>
          <Show when="signed-out">
            <SignInButton mode="modal" withSignUp forceRedirectUrl="/board" signUpForceRedirectUrl="/board">
              <button type="button" className="btn btn-quiet">
                Sign in
              </button>
            </SignInButton>
          </Show>
        </Suspense>
        <ThemeSwitch />
      </div>
    </header>
  );
}
