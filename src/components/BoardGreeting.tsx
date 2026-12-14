"use client";

import { api } from "@convex/_generated/api";
import { convexQuery } from "@convex-dev/react-query";
import { useQuery } from "@tanstack/react-query";

export function BoardGreeting() {
  const { data: me } = useQuery(convexQuery(api.users.me, {}));
  return (
    <p className="mb-4 min-h-6 text-soft">
      {me ? `Hi ${me.name}. Here is what your neighbors are sharing.` : null}
    </p>
  );
}
