import Link from "next/link";
import { Button, Logo } from "@setlist/design-system";
import { siteConfig } from "../lib/config";

const navLinks = [
  { label: "Home", href: "/" },
  { label: "Features", href: "/features" },
  { label: "How it works", href: "/how-it-works" },
  { label: "FAQ", href: "/#faq" },
] as const;

export type NavHref = (typeof navLinks)[number]["href"];

/** Top navigation shared by every marketing page. `current` marks the active link. */
export function SiteHeader({ current }: { current?: NavHref }) {
  return (
    <header className="relative z-20 mx-auto flex w-full max-w-7xl items-center justify-between px-6 py-6 lg:px-12">
      <Link href="/" aria-label="Setyflow home">
        <Logo />
      </Link>

      <nav className="hidden items-center gap-8 md:flex" aria-label="Main">
        {navLinks.map((link) => {
          const active = link.href === current;
          return (
            <Link
              key={link.label}
              href={link.href}
              aria-current={active ? "page" : undefined}
              className={`text-sm font-medium uppercase tracking-wide transition-colors hover:text-white ${
                active ? "text-white underline decoration-ember decoration-2 underline-offset-8" : "text-white/85"
              }`}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>

      <div className="flex items-center gap-3">
        <div className="hidden sm:block">
          <Button href={siteConfig.loginUrl} variant="outline">
            Log in
          </Button>
        </div>
        <Button href="#get-started">Get Started</Button>
      </div>
    </header>
  );
}
