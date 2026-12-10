import {
  Button,
  GlowRing,
  GradientBackground,
  Logo,
  StoreBadge,
} from "@setlist/design-system";

const navLinks = [
  { label: "Home", href: "#" },
  { label: "Features", href: "#features" },
  { label: "How it works", href: "#how-it-works" },
  { label: "Bands", href: "#bands" },
  { label: "FAQ", href: "#faq" },
];

const stats = [
  { value: "30", label: "Day free trial", icon: StarCircleIcon },
  { value: "2x", label: "Faster rehearsal prep", icon: TrophyIcon },
  { value: "850+", label: "5-star reviews", icon: StarsIcon },
  { value: "15k+", label: "Shows performed", icon: MicIcon },
];

const demoSetlist = [
  { title: "Midnight Drive", key: "Am", bpm: 118 },
  { title: "Golden Hour", key: "D", bpm: 96 },
  { title: "Paper Lanterns", key: "G", bpm: 132 },
  { title: "Static Hearts", key: "Em", bpm: 124 },
  { title: "Last Call", key: "C", bpm: 88 },
];

export default function Home() {
  return (
    <main className="relative flex min-h-screen flex-col overflow-hidden bg-ink text-white">
      <GradientBackground />

      {/* Navigation */}
      <header className="relative z-20 mx-auto flex w-full max-w-7xl items-center justify-between px-6 py-6 lg:px-12">
        <a href="#" aria-label="Setlist home">
          <Logo />
        </a>

        <nav className="hidden items-center gap-8 md:flex" aria-label="Main">
          {navLinks.map((link) => (
            <a
              key={link.label}
              href={link.href}
              className="text-sm font-medium uppercase tracking-wide text-white/85 transition-colors hover:text-white"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          <div className="hidden sm:block">
            <Button href="#login" variant="outline">
              Log in
            </Button>
          </div>
          <Button href="#get-started">Get Started</Button>
        </div>
      </header>

      {/* Hero */}
      <section className="relative z-10 mx-auto grid w-full max-w-7xl flex-1 items-center gap-12 px-6 pt-8 pb-12 lg:grid-cols-2 lg:px-12 lg:pt-0">
        <HeroVisual />

        <div className="order-first lg:order-last">
          <p className="mb-5 text-sm font-medium uppercase tracking-[0.35em] text-white/80">
            Setlist Platform
          </p>
          <h1 className="text-5xl leading-[1.05] font-medium tracking-tight sm:text-6xl xl:text-7xl">
            Plan, Share &amp;
            <br />
            Perform Your
            <span className="ml-2 inline-block h-[3px] w-16 translate-y-[-0.2em] bg-white align-bottom sm:w-28" />
            <br />
            Best Show Yet
          </h1>
          <p className="mt-7 max-w-xl text-lg leading-relaxed text-white/85">
            Take your live sets to the next level. Build setlists in seconds, keep
            your whole band in sync, and run every gig from one powerful platform.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-4">
            <Button href="#get-started" size="lg">
              Build Your First Setlist
            </Button>
            <Button
              href="#how-it-works"
              variant="outline"
              size="lg"
              icon={<PlayIcon />}
            >
              Watch Demo
            </Button>
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <StoreBadge platform="ios" />
            <StoreBadge platform="android" />
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="relative z-10 mx-auto grid w-full max-w-7xl grid-cols-2 gap-8 px-6 pb-14 lg:grid-cols-4 lg:px-12">
        {stats.map(({ value, label, icon: Icon }) => (
          <div key={label} className="flex items-center gap-4">
            <Icon />
            <div>
              <p className="text-3xl font-normal leading-none tracking-tight sm:text-4xl">
                {value}
              </p>
              <p className="mt-2 text-sm text-white/85">{label}</p>
            </div>
          </div>
        ))}
      </section>
    </main>
  );
}

function HeroVisual() {
  return (
    <div className="relative mx-auto flex aspect-square w-full max-w-[520px] items-center justify-center">
      <GlowRing />

      {/* Floating setlist card */}
      <div className="animate-float relative w-[64%] rounded-3xl border border-white/15 bg-white/10 p-5 shadow-[0_30px_80px_-20px_rgba(10,0,40,0.8)] backdrop-blur-xl">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-white/60">Tonight</p>
            <p className="mt-1 text-lg font-semibold">The Blue Lantern</p>
          </div>
          <span className="rounded-full bg-ember px-3 py-1 text-xs font-semibold">
            Live
          </span>
        </div>
        <ol className="space-y-2">
          {demoSetlist.map((song, i) => (
            <li
              key={song.title}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${
                i === 1 ? "bg-white/20" : "bg-white/5"
              }`}
            >
              <span className="w-5 text-white/50 tabular-nums">{i + 1}</span>
              <span className="flex-1 font-medium">{song.title}</span>
              <span className="w-8 text-white/70">{song.key}</span>
              <span className="whitespace-nowrap text-right text-white/60 tabular-nums">
                {song.bpm} bpm
              </span>
            </li>
          ))}
        </ol>
        <div className="mt-5 flex items-center justify-between text-xs text-white/60">
          <span>5 songs · 22 min</span>
          <span className="flex -space-x-2">
            {["#ff6a3d", "#8b6cff", "#f3c14b"].map((c) => (
              <span
                key={c}
                className="h-6 w-6 rounded-full border-2 border-[#3a1a7a]"
                style={{ backgroundColor: c }}
              />
            ))}
          </span>
        </div>
      </div>
    </div>
  );
}

/* ---------- Icons ---------- */

function PlayIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z" />
    </svg>
  );
}

const iconProps = {
  width: 52,
  height: 52,
  viewBox: "0 0 48 48",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.4,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  className: "shrink-0 text-white/90",
  "aria-hidden": true,
};

function StarCircleIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="24" cy="24" r="21" strokeDasharray="2 3" />
      <path d="M24 13l3.1 6.6 7.2.8-5.4 4.9 1.5 7.1L24 28.8l-6.4 3.6 1.5-7.1-5.4-4.9 7.2-.8L24 13Z" />
    </svg>
  );
}

function TrophyIcon() {
  return (
    <svg {...iconProps}>
      <path d="M15 7h18v10a9 9 0 0 1-18 0V7Z" />
      <path d="M15 10H9v3a6 6 0 0 0 6 6M33 10h6v3a6 6 0 0 1-6 6" />
      <path d="M24 26v7M18 41h12M19 41l1.5-8h7l1.5 8" />
    </svg>
  );
}

function StarsIcon() {
  return (
    <svg {...iconProps}>
      <path d="M26 9l4 8.5 9.3 1.1-6.9 6.3 1.9 9.2L26 29.5l-8.3 4.6 1.9-9.2-6.9-6.3 9.3-1.1L26 9Z" />
      <path d="M12 16l-6 .7 4.4 4-1.2 5.9M15 38l3-1.7" strokeDasharray="2 2.5" />
      <path d="M38 38l2 4M8 34l-2 3" />
    </svg>
  );
}

function MicIcon() {
  return (
    <svg {...iconProps}>
      <rect x="17" y="5" width="14" height="24" rx="7" />
      <path d="M11 22a13 13 0 0 0 26 0M24 35v7M17 42h14" />
      <path d="M17 13h5M17 18h5M17 23h5" />
    </svg>
  );
}
