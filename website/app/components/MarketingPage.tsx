import type { ReactNode } from "react";
import { Button, GradientBackground } from "@setlist/design-system";
import { SiteHeader, type NavHref } from "./SiteHeader";

/** Page frame for the inner marketing pages: background, header, intro and closing call to action. */
export function MarketingPage({
  current,
  eyebrow,
  title,
  intro,
  children,
}: {
  current: NavHref;
  eyebrow: string;
  title: ReactNode;
  intro: string;
  children: ReactNode;
}) {
  return (
    <main className="relative flex min-h-screen flex-col overflow-hidden bg-plum text-white">
      {/* The gradient sits behind the intro only; the rest of the page is calm plum. */}
      <div className="absolute inset-x-0 top-0 h-[720px] overflow-hidden">
        <GradientBackground />
      </div>

      <SiteHeader current={current} />

      <section className="relative z-10 mx-auto w-full max-w-7xl px-6 pt-10 pb-16 lg:px-12 lg:pt-16 lg:pb-24">
        <p className="mb-5 text-sm font-medium uppercase tracking-[0.35em] text-white/80">{eyebrow}</p>
        <h1 className="max-w-4xl text-5xl leading-[1.05] font-medium tracking-tight sm:text-6xl">{title}</h1>
        <p className="mt-7 max-w-2xl text-lg leading-relaxed text-white/85">{intro}</p>
      </section>

      <div className="relative z-10 mx-auto w-full max-w-7xl px-6 lg:px-12">{children}</div>

      <CallToAction />
    </main>
  );
}

function CallToAction() {
  return (
    <section className="relative z-10 mx-auto w-full max-w-7xl px-6 py-24 lg:px-12">
      <div className="relative overflow-hidden rounded-[2rem] border border-white/10 px-8 py-14 text-center sm:px-16">
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_120%,#ff7a3d_0%,transparent_60%),linear-gradient(135deg,#3b1aa8_0%,#2a0d5e_60%)]" />
        <div aria-hidden className="grain absolute inset-0" />
        <div className="relative">
          <h2 className="text-3xl font-medium tracking-tight sm:text-4xl">Your next show starts with a list.</h2>
          <p className="mx-auto mt-4 max-w-xl text-white/85">
            Start free for 30 days. Bring your songs, build tonight&rsquo;s set and send it to the band.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-4">
            <Button href="#get-started" size="lg">
              Build Your First Setlist
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
