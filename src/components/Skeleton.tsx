// Placeholder cards with the final grid, so nothing jumps when data arrives.
export function CardSkeletons({ count = 3 }: { count?: number }) {
  return (
    <div aria-busy="true">
      <p className="sr-only">Loading&hellip;</p>
      <div className="board grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="skeleton" />
        ))}
      </div>
    </div>
  );
}

// The same for lists of loans: rows instead of cards.
export function RowSkeletons({ count = 3 }: { count?: number }) {
  return (
    <div aria-busy="true">
      <p className="sr-only">Loading&hellip;</p>
      <div className="grid gap-3" aria-hidden="true">
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="skeleton skeleton-row" />
        ))}
      </div>
    </div>
  );
}
