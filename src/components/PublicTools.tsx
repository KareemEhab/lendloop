import type { Category } from "@convex/lib/domain";
import { api } from "@convex/_generated/api";
import { fetchQuery } from "convex/nextjs";
import { io } from "next/cache";
import { ToolShape } from "./ToolShape";
import { CATEGORY_LABELS } from "@/lib/labels";

// If Convex is down the page still loads and says so.
export async function PublicTools() {
  // Keeps this out of the build: the list is fetched fresh for every request.
  await io();
  let tools: { name: string; category: Category }[];
  try {
    tools = await fetchQuery(api.tools.listPublic, {});
  } catch {
    return (
      <p className="notice">
        We can&rsquo;t load the tools right now. Please try again in a moment.
      </p>
    );
  }

  if (tools.length === 0) {
    return (
      <p className="notice">
        No tools are listed yet. Sign in and add the first one.
      </p>
    );
  }

  return (
    <ul className="board grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
      {tools.map((tool, index) => (
        <li key={index} className="bay min-w-0">
          <div className="bay-shape">
            <ToolShape category={tool.category} solid />
          </div>
          <p className="break-words font-semibold leading-snug">{tool.name}</p>
          <p className="text-sm text-soft">{CATEGORY_LABELS[tool.category]}</p>
        </li>
      ))}
    </ul>
  );
}
