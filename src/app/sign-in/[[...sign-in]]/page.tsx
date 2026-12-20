import { SignIn } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Suspense } from "react";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <div className="flex flex-col items-center">
      <h1 className="sr-only">Sign in</h1>
      {/* Clerk reads the URL, so it needs a Suspense boundary. */}
      <Suspense fallback={<p>Loading&hellip;</p>}>
        <SignIn withSignUp fallbackRedirectUrl="/board" signUpFallbackRedirectUrl="/board" />
      </Suspense>
    </div>
  );
}
