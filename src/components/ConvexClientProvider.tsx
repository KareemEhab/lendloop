"use client";

import { useAuth } from "@clerk/nextjs";
import { ConvexQueryClient } from "@convex-dev/react-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { useEffect, useRef, useState, type ReactNode } from "react";

const url = process.env.NEXT_PUBLIC_CONVEX_URL;
if (!url) {
  throw new Error(
    "NEXT_PUBLIC_CONVEX_URL is not set. Copy .env.example to .env.local.",
  );
}
const convex = new ConvexReactClient(url);

// How long a query stays subscribed after its page is left, so moving between
// tabs shows data at once.
const KEEP_FOR_MS = 5 * 60 * 1000;

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  return (
    <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
      <QueryProvider>{children}</QueryProvider>
    </ConvexProviderWithClerk>
  );
}

// One Convex connection serves both TanStack Query and the paginated lists.
function QueryProvider({ children }: { children: ReactNode }) {
  const { userId } = useAuth();
  const [queryClient] = useState(() => {
    const convexQueryClient = new ConvexQueryClient(convex);
    const client = new QueryClient({
      defaultOptions: {
        queries: {
          queryKeyHashFn: convexQueryClient.hashFn(),
          queryFn: convexQueryClient.queryFn(),
          gcTime: KEEP_FOR_MS,
        },
      },
    });
    convexQueryClient.connect(client);
    return client;
  });

  // On a shared computer, the next person must never see the last person's
  // data, so everything cached is dropped when the signed-in user changes.
  // `undefined` means Clerk is still loading, which is not a change of person.
  // resetQueries (not clear) drops the data but keeps mounted queries live,
  // so they fetch again for the new person instead of keeping a stale answer.
  const lastUserId = useRef(userId);
  useEffect(() => {
    if (userId === undefined) return;
    const previous = lastUserId.current;
    lastUserId.current = userId;
    if (previous !== undefined && previous !== userId) {
      void queryClient.resetQueries();
    }
  }, [userId, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
