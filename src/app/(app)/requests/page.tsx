import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { MyRequestsView } from "@/components/MyRequestsView";

export const metadata: Metadata = { title: "My requests" };

export default async function RequestsPage() {
  await auth.protect();
  return <MyRequestsView />;
}
