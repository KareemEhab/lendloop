"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/board", label: "Board" },
  { href: "/listings", label: "My listings" },
];

export function SignedInNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="site-nav">
      {links.map(({ href, label }) => (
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
