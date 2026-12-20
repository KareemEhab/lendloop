"use client";

import { api } from "@convex/_generated/api";
import { RedirectToSignIn, useAuth } from "@clerk/nextjs";
import { useConvexMutation } from "@convex-dev/react-query";
import { useMutation } from "@tanstack/react-query";
import { useConvexAuth } from "convex/react";
import { useEffect, useState, type ReactNode } from "react";
import { errorMessage } from "@/lib/errors";

type Status = "working" | "ready" | "error";

// Creates the person's record once after sign-in. The pages below only render
// when it exists, so their queries never run before the account does.
export function EnsureUser({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const { isLoaded: clerkLoaded, isSignedIn } = useAuth();
  const { mutate: ensureCurrent } = useMutation({
    mutationFn: useConvexMutation(api.users.ensureCurrent),
  });
  const [status, setStatus] = useState<Status>("working");
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!isAuthenticated) return;
    ensureCurrent(
      {},
      {
        onSuccess: () => setStatus("ready"),
        onError: (error) => {
          setMessage(errorMessage(error));
          setStatus("error");
        },
      },
    );
  }, [isAuthenticated, ensureCurrent, attempt]);

  function retry() {
    setStatus("working");
    setAttempt((n) => n + 1);
  }

  if (status === "ready") return <>{children}</>;

  // Signed out: the page's own auth.protect() redirect never shows, because
  // this component holds the page back. Send the person to sign in here.
  if (clerkLoaded && !isSignedIn) {
    return <RedirectToSignIn />;
  }

  // Signed in to Clerk, but Convex refused the token.
  if (!isLoading && !isAuthenticated) {
    return (
      <div role="alert" className="notice">
        <p className="mb-3">
          We couldn&rsquo;t verify your sign-in. Reload the page, or sign out
          and sign in again.
        </p>
        <button
          type="button"
          className="btn btn-quiet"
          onClick={() => window.location.reload()}
        >
          Reload the page
        </button>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div role="alert" className="notice">
        <p className="mb-3">
          We couldn&rsquo;t set up your account. {message}
        </p>
        <button type="button" className="btn btn-quiet" onClick={retry}>
          Try again
        </button>
      </div>
    );
  }

  return <p>Setting up your account&hellip;</p>;
}
