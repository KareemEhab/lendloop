import { Suspense } from "react";
import { PublicTools } from "@/components/PublicTools";
import { SignInCta } from "@/components/SignInCta";

export default function HomePage() {
  return (
    <>
      <section className="mb-10 max-w-2xl">
        <h1 className="mb-3 text-4xl font-bold sm:text-5xl">
          Borrow what you need. Lend what you don&rsquo;t.
        </h1>
        <p className="mb-6 text-lg text-soft">
          LendLoop is a tool-lending board for your neighborhood. Share the
          drill that sits in your garage, and borrow the ladder you only need
          once.
        </p>
        <SignInCta />
      </section>

      <section aria-labelledby="available-heading">
        <h2 id="available-heading" className="mb-3 text-2xl font-bold">
          Available to borrow
        </h2>
        <Suspense fallback={<p>Loading tools&hellip;</p>}>
          <PublicTools />
        </Suspense>
      </section>
    </>
  );
}
