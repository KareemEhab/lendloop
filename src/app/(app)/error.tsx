"use client";

export default function AppError({ reset }: { reset: () => void }) {
  return (
    <div role="alert" className="notice">
      <p className="mb-3">Something went wrong while loading this page.</p>
      <button type="button" className="btn btn-quiet" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
