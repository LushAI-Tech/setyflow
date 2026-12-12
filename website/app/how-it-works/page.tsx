import type { Metadata } from "next";
import { MarketingPage } from "../components/MarketingPage";

export const metadata: Metadata = {
  title: "How it works — Setyflow",
  description:
    "From an empty library to a finished show in five steps: add your songs, plan the set, share it, play it live and reuse it.",
};

const steps = [
  {
    title: "Add your songs",
    body: "Create your library by hand or pick songs from the catalog. Give each one its key, tempo, length and capo, and paste in a ChordPro chart if you have one.",
    detail: ["Key, BPM, time signature, capo and tuning", "ChordPro lyrics and chords", "Tags, notes and a reference link"],
  },
  {
    title: "Plan the show",
    body: "Start a setlist with the date, venue and how long your slot is. Add songs, breaks, set dividers, encores and notes, and drag everything into order.",
    detail: ["Running time against your slot", "Stop, pause or segue between songs", "Change a song's key for this show only"],
  },
  {
    title: "Share it with the band",
    body: "Give your band access, or invite a stand-in by email. Editors can change the set; viewers can only read it. Everyone sees the same, current list.",
    detail: ["Share with a whole band or one person", "Editor and viewer roles", "Guests see only that setlist"],
  },
  {
    title: "Play it live",
    body: "Open live mode on stage. The chart for the current song fills the screen, already transposed. Tap or press a pedal to mark it played and move on.",
    detail: ["Page-turner pedal and keyboard support", "Screen stays awake", "Resumes where you left off"],
  },
  {
    title: "Reuse what worked",
    body: "After the gig, the setlist shows what you played and what you skipped. Mark it performed, then duplicate it as the start of the next one.",
    detail: ["Played and skipped songs recorded", "Draft, ready and performed status", "Duplicate a setlist in one click"],
  },
];

export default function HowItWorksPage() {
  return (
    <MarketingPage
      current="/how-it-works"
      eyebrow="How it works"
      title={
        <>
          From first song
          <br />
          to last call
        </>
      }
      intro="No spreadsheets, no group-chat screenshots. Here's how a show comes together in Setyflow."
    >
      <ol className="relative space-y-6 before:absolute before:top-8 before:bottom-8 before:left-[1.6rem] before:w-px before:bg-gradient-to-b before:from-ember before:via-violet before:to-gold sm:before:left-[2.1rem]">
        {steps.map((step, i) => (
          <li key={step.title} className="relative flex gap-5 sm:gap-8">
            <span className="relative z-10 flex h-13 w-13 shrink-0 items-center justify-center rounded-full border border-white/20 bg-ink text-lg font-medium tabular-nums sm:h-17 sm:w-17 sm:text-2xl">
              {i + 1}
            </span>
            <div className="grid flex-1 gap-6 rounded-3xl border border-white/10 bg-white/[0.04] p-6 sm:p-8 lg:grid-cols-[3fr_2fr]">
              <div>
                <h2 className="text-2xl font-medium tracking-tight sm:text-3xl">{step.title}</h2>
                <p className="mt-3 leading-relaxed text-white/80">{step.body}</p>
              </div>
              <ul className="space-y-2 self-center text-sm text-white/75">
                {step.detail.map((d) => (
                  <li key={d} className="flex items-center gap-3">
                    <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-ember" />
                    {d}
                  </li>
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ol>
    </MarketingPage>
  );
}
