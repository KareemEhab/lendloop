import { auth } from "@clerk/nextjs/server";
import { CATEGORIES } from "@convex/lib/domain";
import type { Metadata } from "next";
import { BoardGreeting } from "@/components/BoardGreeting";
import { BoardView } from "@/components/BoardView";
import { CategoryFilter } from "@/components/CategoryFilter";

export const metadata: Metadata = { title: "Board" };

export default async function BoardPage({ searchParams }: PageProps<"/board">) {
  await auth.protect();
  const { category: raw } = await searchParams;
  // The filter lives in the URL, so a bad value is simply ignored.
  const category = CATEGORIES.find((c) => c === raw);

  return (
    <>
      <h1 id="board-heading" tabIndex={-1} className="mb-1 text-3xl font-bold">The board</h1>
      <BoardGreeting />
      <CategoryFilter selected={category} />
      <BoardView category={category} />
    </>
  );
}
