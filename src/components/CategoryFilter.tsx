import { CATEGORIES, type Category } from "@convex/lib/domain";
import Link from "next/link";
import { CATEGORY_LABELS } from "@/lib/labels";

export function CategoryFilter({ selected }: { selected?: Category }) {
  const options = [
    { href: "/board", label: "All", current: selected === undefined },
    ...CATEGORIES.map((category) => ({
      href: `/board?category=${category}`,
      label: CATEGORY_LABELS[category],
      current: selected === category,
    })),
  ];

  return (
    <nav aria-label="Filter by category" className="mb-6">
      <ul className="flex flex-wrap gap-2">
        {options.map(({ href, label, current }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={current ? "page" : undefined}
              className={`btn ${
                current ? "btn-primary" : "btn-quiet"
              } ${current ? "" : "font-normal"}`}
            >
              {current ? <span aria-hidden="true">&#10003;</span> : null}
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
