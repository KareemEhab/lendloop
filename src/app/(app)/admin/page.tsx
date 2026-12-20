import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { AdminView } from "@/components/AdminView";
import { ADMIN_TABS } from "@/lib/adminTabs";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  await auth.protect();
  const { tab: raw } = await searchParams;
  // A bad value in the URL simply opens the first tab.
  const tab = ADMIN_TABS.find((t) => t.id === raw)?.id ?? "loans";
  return <AdminView tab={tab} />;
}
