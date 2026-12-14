import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { ListingsView } from "@/components/ListingsView";

export const metadata: Metadata = { title: "My listings" };

export default async function ListingsPage() {
  await auth.protect();
  return <ListingsView />;
}
