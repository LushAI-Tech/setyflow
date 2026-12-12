import type { Metadata } from "next";
import type { ReactNode } from "react";
import { MarketingPage } from "../components/MarketingPage";

export const metadata: Metadata = {
  title: "Features — Setyflow",
  description:
    "Song library, transposing chord charts, a drag-and-drop setlist builder, sharing and a full-screen live mode for the stage.",
};

const features: { title: string; body: string; icon: ReactNode }[] = [
  {
    title: "A song library that remembers",
    body: "Every song keeps its key, tempo, time signature, capo, tuning, length, tags and notes, plus a reference link for learning it. Enter it once and use it in every show.",
    icon: <LibraryIcon />,
  },
  {
    title: "Charts that transpose themselves",
    body: "Write lyrics and chords in ChordPro. Play a song in a different key tonight and the chart follows, chord by chord, spelled for the new key.",
    icon: <ChartIcon />,
  },
  {
    title: "Drag-and-drop setlists",
    body: "Add songs, breaks, set dividers, encores and notes, then drag them into order. Mark whether each song stops, pauses or segues straight into the next.",
    icon: <ListIcon />,
  },
  {
    title: "Per-show tweaks",
    body: "Change the key, tempo or length for one show without touching the song itself. Your library stays the source of truth.",
    icon: <SlidersIcon />,
  },
  {
    title: "Always know the running time",
    body: "Setyflow adds up the show as you build it and measures it against your slot, so you can see the minutes left to fill or the song to cut.",
    icon: <ClockIcon />,
  },
  {
    title: "Share with the band",
    body: "Give the whole band access, or invite a stand-in by email as an editor or a viewer. Guests see that one setlist, never the rest of your library.",
    icon: <UsersIcon />,
  },
  {
    title: "A catalog to start from",
    body: "Search a shared catalog of songs with writer credits and add them to your library in a click, then make them your own.",
    icon: <SearchIcon />,
  },
  {
    title: "Reuse what worked",
    body: "Duplicate last week's set as a starting point, and move each setlist from draft to ready to performed so you know which shows are done.",
    icon: <CopyIcon />,
  },
];

const liveHighlights = [
  "Full screen, with the chart for the song you're on",
  "Works with page-turner pedals and the keyboard",
  "Mark songs played or skipped as the show goes",
  "Keeps the screen awake, and picks up where you left off",
];

export default function FeaturesPage() {
  return (
    <MarketingPage
      current="/features"
      eyebrow="Features"
      title={
        <>
          Everything between
          <br />
          rehearsal and encore
        </>
      }
      intro="Setyflow keeps your songs, your shows and your band in one place, then gets out of the way when it's time to play."
    >
      {/* Live mode spotlight */}
      <section
        aria-labelledby="live-mode"
        className="grid items-center gap-12 rounded-[2rem] border border-white/10 bg-white/[0.04] p-8 sm:p-12 lg:grid-cols-2"
      >
        <div>
          <span className="rounded-full bg-ember px-3 py-1 text-xs font-semibold uppercase tracking-wide">Live mode</span>
          <h2 id="live-mode" className="mt-6 text-3xl font-medium tracking-tight sm:text-4xl">
            Built for the stage, not the desk
          </h2>
          <p className="mt-4 text-white/80">
            Open a setlist in live mode and your phone or tablet becomes a music stand. One tap, or one pedal press, moves
            the whole show forward.
          </p>
          <ul className="mt-8 space-y-4">
            {liveHighlights.map((item) => (
              <li key={item} className="flex gap-3 text-white/90">
                <CheckIcon />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
        <LiveModePreview />
      </section>

      {/* Feature grid */}
      <section aria-labelledby="all-features" className="pt-24">
        <h2 id="all-features" className="text-3xl font-medium tracking-tight sm:text-4xl">
          The whole toolkit
        </h2>
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <article
              key={f.title}
              className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 transition-colors hover:border-white/25 hover:bg-white/[0.07]"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet/25 text-white">{f.icon}</div>
              <h3 className="mt-5 text-lg font-medium">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-white/75">{f.body}</p>
            </article>
          ))}
        </div>
      </section>
    </MarketingPage>
  );
}

function LiveModePreview() {
  return (
    <div className="relative mx-auto w-full max-w-md rounded-3xl border border-white/15 bg-ink/80 p-6 shadow-[0_30px_80px_-20px_rgba(10,0,40,0.8)]">
      <div className="flex items-center justify-between text-xs text-white/60">
        <span>Song 4 of 12</span>
        <span>38:20 left</span>
      </div>
      <p className="mt-4 text-2xl font-semibold">Static Hearts</p>
      <p className="mt-1 text-sm text-white/60">Em · 124 bpm · capo 2</p>
      <pre className="mt-6 font-sans text-sm leading-7 whitespace-pre-wrap text-white/85">
        <span className="font-semibold text-gold">{"Em          C\n"}</span>
        {"Wires are humming in the dark\n"}
        <span className="font-semibold text-gold">{"G                D\n"}</span>
        {"Every signal finds its mark"}
      </pre>
      <div className="mt-6 flex items-center gap-3">
        <span className="flex-1 rounded-full border border-white/20 py-2.5 text-center text-sm text-white/70">Skip</span>
        <span className="flex-1 rounded-full bg-white py-2.5 text-center text-sm font-medium text-ink">Played →</span>
      </div>
      <p className="mt-4 text-xs text-white/50">Next: Last Call · C · segue</p>
    </div>
  );
}

/* ---------- Icons ---------- */

const iconProps = {
  width: 22,
  height: 22,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

function CheckIcon() {
  return (
    <svg {...iconProps} className="mt-0.5 shrink-0 text-ember">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

function LibraryIcon() {
  return (
    <svg {...iconProps}>
      <path d="M9 18V6l11-2v12" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="17.5" cy="16" r="2.5" />
    </svg>
  );
}

function ChartIcon() {
  return (
    <svg {...iconProps}>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M14 3v5h5M9 12h7M9 16h5" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg {...iconProps}>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <circle cx="4.5" cy="6" r="1" />
      <circle cx="4.5" cy="12" r="1" />
      <circle cx="4.5" cy="18" r="1" />
    </svg>
  );
}

function SlidersIcon() {
  return (
    <svg {...iconProps}>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function UsersIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-4-4" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg {...iconProps}>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
    </svg>
  );
}
