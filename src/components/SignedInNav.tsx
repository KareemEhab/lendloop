"use client";

import { api } from "@convex/_generated/api";
import { convexQuery } from "@convex-dev/react-query";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/board", label: "Board" },
  { href: "/listings", label: "My listings" },
  { href: "/requests", label: "My requests" },
  { href: "/incoming", label: "Incoming" },
];

export function SignedInNav() {
  const pathname = usePathname();
  // Cached, and also used by the pages, so this costs no extra request.
  const { data: me } = useQuery(convexQuery(api.users.me, {}));
  const shown = me?.role === "admin" ? [...links, { href: "/admin", label: "Admin" }] : links;
  return (
    <nav aria-label="Main" className="site-nav">
      {shown.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
