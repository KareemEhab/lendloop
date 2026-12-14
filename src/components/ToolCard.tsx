import type { Category, Condition } from "@convex/lib/domain";
import type { ReactNode } from "react";
import { ToolShape } from "./ToolShape";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@/lib/labels";

type CardTool = {
  name: string;
  category: Category;
  condition: Condition;
  description: string;
  isAvailable: boolean;
};

// A tool as it sits on the shadow board: solid when it is here, only its
// outline when it is out. The status is written out as well.
export function ToolCard({
  tool,
  lender,
  actions,
}: {
  tool: CardTool;
  lender?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <article className="bay min-w-0">
      <div className="bay-shape">
        <ToolShape category={tool.category} solid={tool.isAvailable} />
      </div>
      <h2 className="break-words text-lg font-bold">{tool.name}</h2>
      <p className="flex items-center gap-2 font-semibold">
        <span
          aria-hidden="true"
          className={`status-dot ${tool.isAvailable ? "status-dot-solid" : ""}`}
        />
        {tool.isAvailable ? "Available" : "On loan"}
      </p>
      <p className="text-sm text-soft">
        {CATEGORY_LABELS[tool.category]} &middot;{" "}
        {CONDITION_LABELS[tool.condition]} condition
      </p>
      <p className="line-clamp-3 break-words text-sm">{tool.description}</p>
      {lender}
      {actions ? <div className="mt-auto flex flex-wrap gap-2 pt-2">{actions}</div> : null}
    </article>
  );
}
