import { Crosshair, PackageOpen, ShieldCheck } from "lucide-react";
import { Link } from "react-router";
import type { War } from "@shared/api";
import type { SnipeResult } from "@shared/war/engine";
import { GAME_VERSION, POINTS } from "@shared/war/data";
import { Logo } from "@/components/bits";
import { ThemeButton } from "@/components/shell";
import { WarTrack } from "@/components/track";
import { ScoreLine, Verdict } from "@/components/verdict";
import { Button } from "@/components/ui/button";
import { full } from "@/lib/utils";

/** A made-up war, seen on its Day 4. */
const EXAMPLE: War = {
  start: "2026-12-15",
  opponent: "Rival",
  updatedAt: null,
  days: { 1: { ours: 1_210_000, theirs: 1_940_000 }, 2: { ours: 8_460_000, theirs: 7_900_000 }, 3: { ours: 9_120_000, theirs: 6_300_000 } },
};
const EXAMPLE_NOW = new Date("2026-12-18T20:00:00Z");
const EXAMPLE_SNIPE: SnipeResult = {
  needed: 1_980_001, potential: 4_120_000, selected: ["a", "b", "c", "d"], selectedTotal: 2_140_000, margin: 159_999, verdict: "covered",
};
const WORTH: [string, number][] = [
  ["50 winders, summoned and merged", POINTS.mountSummon + POINTS.mountMerge],
  ["100 eggshells, merged as an egg", POINTS.petMerge],
  ["A finished Mythic egg", POINTS.hatch.mythic + POINTS.petMerge],
  ["One tier V tech upgrade", POINTS.tech[4]],
];

export function LandingPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-10">
      <header className="flex items-center justify-between py-5">
        <Logo className="text-lg" />
        <div className="flex items-center gap-1.5">
          <ThemeButton />
          <Button asChild variant="ghost"><Link to="/sign-in">Sign in</Link></Button>
        </div>
      </header>

      <main>
        <section className="grid items-center gap-x-14 gap-y-12 pt-12 pb-16 sm:pt-20 sm:pb-20 lg:grid-cols-[1.05fr_1fr]">
          <div>
          <h1 className="text-4xl leading-[1.05] font-semibold tracking-tight sm:text-5xl xl:text-6xl">Know you can take the day before you spend a thing.</h1>
          <p className="text-muted-foreground mt-6 max-w-xl text-lg text-pretty">
            Everyone in your Forge Master clan saves what they have. Warchest turns it into war points, and tells your leaders who has to spend to win the day.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg"><Link to="/sign-up">Start your clan</Link></Button>
          </div>
          </div>
          <figure className="bg-card min-w-0 rounded-2xl border p-5 shadow-2xl shadow-black/20 sm:p-7">
            <figcaption className="text-muted-foreground mb-5 text-sm">Example: Day 4, half an hour left</figcaption>
            <Verdict result={EXAMPLE_SNIPE} people={4} />
            <div className="mt-7"><ScoreLine ours={3_900_000} theirs={5_350_000} reserve={250_000} result={EXAMPLE_SNIPE} /></div>
          </figure>
        </section>

        <section className="bg-card rounded-2xl border p-5 sm:p-8" aria-label="Example of a war week">
          <div className="mb-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h2 className="text-lg font-semibold">A war is 13 victory points. Seven win it.</h2>
            <p className="text-muted-foreground text-sm">Example week</p>
          </div>
          <WarTrack war={EXAMPLE} now={EXAMPLE_NOW} />
        </section>

        <section className="grid gap-12 py-20 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
          <div className="space-y-8">
            {[
              { icon: PackageOpen, title: "Members save their numbers", text: "Winders, eggshells, unhatched eggs, pets, mounts, vials and the rest. It takes a minute on a phone." },
              { icon: ShieldCheck, title: "Only leaders see them", text: "The owner appoints leaders. Members see the war and their own orders, and other clans see nothing." },
              { icon: Crosshair, title: "Leaders plan the snipe", text: "Put in both scores. You get a yes or a no, the fewest people who cover it, and what each of them does." },
            ].map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex gap-4">
                <Icon className="text-primary mt-0.5 size-5 shrink-0" />
                <div><h3 className="font-semibold">{title}</h3><p className="text-muted-foreground mt-1 text-pretty">{text}</p></div>
              </div>
            ))}
          </div>
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">What your stockpile is worth</h2>
            <dl className="mt-6 divide-y border-y">
              {WORTH.map(([what, points]) => (
                <div key={what} className="flex items-baseline justify-between gap-6 py-4"><dt className="min-w-0">{what}</dt><dd className="score text-3xl">{full(points)}</dd></div>
              ))}
            </dl>
            <p className="text-muted-foreground mt-4 text-sm">War points before clan tech, which can add up to 80%. Checked against game version {GAME_VERSION}.</p>
          </div>
        </section>
      </main>
      <footer className="text-muted-foreground border-t py-8 text-sm">Made by fans. Not affiliated with Lessmore or Forge Master. Game pictures belong to Lessmore.</footer>
    </div>
  );
}
