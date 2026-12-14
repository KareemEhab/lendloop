import type { Category } from "@convex/lib/domain";

// One hand-drawn outline per category, on a 64 by 64 grid. Each is a single
// closed path, so the same path works as a solid shape or as a painted outline.
const OUTLINES: Record<Category, string> = {
  // Cordless drill
  "power-tools":
    "M8 18Q8 16 10 16H38L40 19H49V21.5H59V24.5H49V27H40L38 30H32L30 49H34V56H12V49H16L18 30H10Q8 30 8 28Z",
  // Hammer
  "hand-tools":
    "M12 10H44Q50 10 54 15Q48 17 46 20H36V54Q36 56 34 56H28Q26 56 26 54V20H12Q10 20 10 18V12Q10 10 12 10Z",
  // Spade
  garden:
    "M24 6H40V12H35V34L44 38Q46 52 32 60Q18 52 20 38L29 34V12H24Z",
  // Chef's knife
  kitchen: "M28 4H36Q38 4 38 6V20H44Q48 40 36 57Q31 60 28 60Z",
  // Tent
  camping: "M32 8L58 52H38L32 38L26 52H6Z",
  // Broom
  cleaning: "M30 4H34V30H44L52 58H12L20 30H30Z",
  // Toolbox
  other:
    "M8 26H22V16Q22 12 26 12H38Q42 12 42 16V26H56V54H8Z",
};

// Solid means the tool is hanging on the board. Outline means only its
// painted shape is left. The words "Available" and "On loan" always sit
// next to it, so the shape is never the only signal.
export function ToolShape({
  category,
  solid,
  className = "h-14 w-14",
}: {
  category: Category;
  solid: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={`${className} text-ink`}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={OUTLINES[category]}
        fill={solid ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth={solid ? 0 : 2.5}
        strokeDasharray={solid ? undefined : "5 4"}
        strokeLinejoin="round"
      />
    </svg>
  );
}
