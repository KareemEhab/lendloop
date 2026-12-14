import type { Category } from "@convex/lib/domain";
import { api } from "@convex/_generated/api";
import { fetchQuery } from "convex/nextjs";
import { cacheLife } from "next/cache";
import { ToolShape } from "./ToolShape";
import { CATEGORY_LABELS } from "@/lib/labels";

// One copy shared by every visitor, refreshed at most every 30 seconds, so a
// burst of visits reaches Convex about twice a minute. Nothing personal is in
// it. The short lifetime keeps it out of the build, so it never ships stale.
async function loadPublicTools() {
  "use cache";
  cacheLife({ stale: 30, revalidate: 30, expire: 60 });
  return fetchQuery(api.tools.listPublic, {});
}

// If Convex is down the page still loads and says so.
export async function PublicTools() {
  let tools: { name: string; category: Category }[];
  try {
    tools = await loadPublicTools();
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
