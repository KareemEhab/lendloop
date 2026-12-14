import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { IncomingView } from "@/components/IncomingView";

export const metadata: Metadata = { title: "Incoming requests" };

export default async function IncomingPage() {
  await auth.protect();
  return <IncomingView />;
}
