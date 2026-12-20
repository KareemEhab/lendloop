import { Show, SignInButton } from "@clerk/nextjs";
import Link from "next/link";
import { Suspense } from "react";

export function SignInCta() {
  return (
    <Suspense fallback={<div className="min-h-11" aria-hidden="true" />}>
      <Show when="signed-in">
        <Link href="/board" className="btn btn-primary">
          Go to the board
        </Link>
      </Show>
      <Show when="signed-out">
        <SignInButton mode="modal" withSignUp forceRedirectUrl="/board" signUpForceRedirectUrl="/board">
          <button type="button" className="btn btn-primary">
            Sign in to lend or borrow
          </button>
        </SignInButton>
      </Show>
    </Suspense>
  );
}
