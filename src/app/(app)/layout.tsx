import type { ReactNode } from "react";
import { EnsureUser } from "@/components/EnsureUser";

export default function AppLayout({ children }: { children: ReactNode }) {
  return <EnsureUser>{children}</EnsureUser>;
}
