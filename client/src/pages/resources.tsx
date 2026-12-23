import { ChevronDown, Plus, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useBlocker } from "@/lib/blocker";
import { dayMiddle, dayWindow, hoursBetween, warDayNumber, warStart } from "@shared/war/calendar";
import {
  COSTS, FORGE_ASCENSION_GATE, MAX_FORGE_LEVEL, PERSONAL_TECH, PERSONAL_TECH_KEYS, RARITIES, RESOURCE_DAYS, TECH_TIERS, type Rarity, type ResourceDay,
} from "@shared/war/data";
import { scoreMember } from "@shared/war/engine";
import type { ResourceGroup, Resources } from "@shared/war/resources";
import { Field, GROUP_ICON, Loading, NumberInput, PageHeader, Problem, RARITY_DOT, rarityName } from "@/components/bits";
import { useCurrentClan } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { NativeSelect } from "@/components/ui/native-select";
import { useMyResources, useSend } from "@/lib/api";
import { useNow } from "@/lib/time";
import { ago, cn, compact, weekday } from "@/lib/utils";
import { DAY_FOCUS } from "@/lib/war";

type CountKey = "hammers" | "keys" | "tickets" | "skillUpgrades" | "winders" | "mounts" | "coins" | "gems" | "vials" | "eggshells" | "pets";
const STOCK: { title: string; note: string; fields: { key: CountKey; label: string; icon: ResourceGroup; hint?: string }[] }[] = [
  {
    title: "Mounts",
    note: "Score on Days 2 and 4.",
    fields: [
      { key: "winders", label: "Winders", icon: "winders", hint: `${COSTS.windersPerMount} a mount before discounts` },
      { key: "mounts", label: "Spare mounts", icon: "mounts", hint: "Only ones you'd merge" },
    ],
  },
  {
    title: "Pets and eggs",
    note: "Score on Days 3 and 5.",
    fields: [
      { key: "eggshells", label: "Eggshells", icon: "eggshells", hint: `${COSTS.shellsPerEgg} an egg` },
      { key: "pets", label: "Spare pets", icon: "pets", hint: "Only ones you'd merge" },
    ],
  },
  {
    title: "Skills, hammers and keys",
    note: "Skills score on Days 1 and 3, hammers on 1, 3 and 5, keys on 1 and 4.",
    fields: [
      { key: "tickets", label: "Skill tickets", icon: "tickets" },
      { key: "skillUpgrades", label: "Skill upgrades ready", icon: "skillUpgrades" },
      { key: "hammers", label: "Hammers", icon: "hammers" },
      { key: "keys", label: "Dungeon keys", icon: "keys", hint: "8 free ones a day" },
    ],
  },
  {
    title: "Tech and forge",
    note: "Tech scores on Days 2 and 5, the forge on 2 and 4.",
    fields: [
      { key: "vials", label: "Tech vials", icon: "tech" },
      { key: "coins", label: "Coins", icon: "coins" },
      { key: "gems", label: "Gems for war", icon: "gems", hint: "Only what you'd spend" },
    ],
  },
];

export function ResourcesPage() {
  const clan = useCurrentClan();
  const { data, error, refetch } = useMyResources(clan.id);
  if (error && !data) return <Problem message={error.message} retry={() => void refetch()} />;
  if (!data) return <Loading />;
  return <ResourceForm key={clan.id} saved={data.data} updatedAt={data.updatedAt} />;
}

function ResourceForm({ saved, updatedAt }: { saved: Resources; updatedAt: string | null }) {
  const clan = useCurrentClan();
  const now = useNow();
  // Timers keep running after a save, so show what is left now.
  const initial = useMemo(() => {
    const since = updatedAt ? Math.max(0, hoursBetween(new Date(updatedAt), new Date())) : 0;
    const left = (h: number) => Math.max(0, Math.round((h - since) * 10) / 10);
    return {
      ...saved,
      slots: saved.slots.map((s) => ({ ...s, hoursLeft: left(s.hoursLeft) })),
      forgeLevel: saved.forgeHoursLeft > 0 && left(saved.forgeHoursLeft) === 0 ? Math.min(MAX_FORGE_LEVEL, saved.forgeLevel + 1) : saved.forgeLevel,
      forgeHoursLeft: left(saved.forgeHoursLeft),
      researchHoursLeft: left(saved.researchHoursLeft),
    };
  }, [saved, updatedAt]);
  const [r, setR] = useState<Resources>(initial);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty) setR(initial);
  }, [initial, dirty]);
  useBlocker(dirty);

  const set = <K extends keyof Resources>(key: K, value: Resources[K]) => {
    setR((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };
  const send = useSend({ done: "Saved. Your leaders can see it now.", onDone: () => setDirty(false) });
  const save = () => send.mutate({ path: `/clans/${clan.id}/resources/me`, method: "PUT", json: r });

  return (
    <>
      <PageHeader title="My resources">
        Only you can change these. Leaders use them to plan. You can type numbers the way the game shows them, like 12.5k.
      </PageHeader>
      <form
        className="grid items-start gap-6 lg:grid-cols-[1fr_17rem]"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="min-w-0 space-y-6">
          <div className="grid gap-6 md:grid-cols-2">
            {STOCK.map((group) => (
              <Card key={group.title} className="gap-5">
                <CardHeader>
                  <CardTitle>{group.title}</CardTitle>
                  <CardDescription>{group.note}</CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-x-4 gap-y-5">
                  {group.fields.map(({ key, label, icon, hint }) => {
                    const Icon = GROUP_ICON[icon];
                    return (
                      <Field key={key} label={label} hint={hint}>
                        {(id) => (
                          <div className="relative">
                            <Icon className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2" />
                            <NumberInput
                              id={id}
                              className="pl-9"
                              value={r[key]}
                              max={key === "keys" ? 200 : key === "mounts" || key === "pets" || key === "skillUpgrades" ? 999_999 : undefined}
                              onChange={(v) => set(key, v)}
                            />
                          </div>
                        )}
                      </Field>
                    );
                  })}
                </CardContent>
              </Card>
            ))}
          </div>

          <Card className="gap-5">
            <CardHeader>
              <CardTitle>Eggs you haven't hatched</CardTitle>
              <CardDescription>In your bag, not in a hatching slot.</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 sm:gap-y-4">
              {RARITIES.map((rarity) => (
                <label key={rarity} className="flex min-w-0 items-center gap-1.5 sm:gap-3">
                  <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm">
                    <span className={cn("size-2.5 shrink-0 rounded-full", RARITY_DOT[rarity])} />
                    <span className="truncate">{rarityName(rarity)}</span>
                  </span>
                  <div className="w-13 shrink-0 sm:w-16">
                    <NumberInput className="px-2 sm:px-3" value={r.eggs[rarity]} max={99_999} onChange={(v) => set("eggs", { ...r.eggs, [rarity]: v })} />
                  </div>
                </label>
              ))}
            </CardContent>
          </Card>

          <Slots r={r} set={set} />
          <Progress r={r} set={set} />
          <PersonalTech r={r} set={set} />
        </div>

        <aside className="lg:sticky lg:top-9">
          <Card className="gap-4">
            <CardHeader>
              <CardTitle>What it's worth</CardTitle>
              <CardDescription>War points if you spent it all on that day.</CardDescription>
            </CardHeader>
            <CardContent><Worth r={r} now={now} /></CardContent>
          </Card>
          <p className="text-muted-foreground mt-4 hidden px-1 text-sm lg:block">{dirty ? "You have changes to save." : `Saved ${ago(updatedAt, +now)}.`}</p>
          <Button type="submit" size="lg" className="mt-3 hidden w-full lg:flex" disabled={!dirty || send.isPending}>Save</Button>
        </aside>

        <div className={cn("bg-popover fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 flex items-center justify-between gap-4 rounded-xl border p-2.5 pl-4 shadow-lg transition-[transform,visibility] lg:hidden", !dirty && "invisible translate-y-[200%]")}>
          <span className="text-sm">You have changes to save</span>
          <Button type="submit" disabled={send.isPending} tabIndex={dirty ? 0 : -1}>Save</Button>
        </div>
      </form>
    </>
  );
}

type Part = { r: Resources; set: <K extends keyof Resources>(key: K, value: Resources[K]) => void };

function Worth({ r, now }: { r: Resources; now: Date }) {
  const clan = useCurrentClan();
  const start = warStart(now);
  const today = warDayNumber(now);
  const totals = RESOURCE_DAYS.map((day) => {
    const end = dayWindow(start, day).endsAt;
    // A day that is over comes round again next week.
    const at = end > now ? end : new Date(+end + 7 * 86_400_000);
    return { day, total: scoreMember(r, { day, clanTech: clan.tech, hoursUntilSpend: hoursBetween(now, at) }).total };
  });
  const top = Math.max(1, ...totals.map((t) => t.total));
  return (
    <ul className="space-y-3.5">
      {totals.map(({ day, total }) => (
        <li key={day}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <span className="text-sm">
              Day {day} <span className="text-muted-foreground">{day === today ? "today" : weekday(dayMiddle(start, day), "short")}</span>
            </span>
            <span className="score text-xl">{compact(total)}</span>
          </div>
          <div className="bg-muted h-1.5 overflow-hidden rounded-full" title={DAY_FOCUS[day as ResourceDay]}>
            <div className={cn("h-full rounded-full transition-[width] duration-500", day === today ? "bg-primary" : "bg-foreground/45")} style={{ width: `${(total / top) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Slots({ r, set }: Part) {
  const change = (index: number, patch: Partial<Resources["slots"][number]>) => set("slots", r.slots.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  return (
    <Card className="gap-5">
      <CardHeader>
        <CardTitle>Hatching slots</CardTitle>
        <CardDescription>Eggs that finish before the snipe and wait there score the moment you claim them.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="max-w-44">
          <Field label="Slots you have">
            {(id) => (
              <NativeSelect id={id} value={r.slotCount} onChange={(e) => { const n = Number(e.target.value); set("slotCount", n); set("slots", r.slots.slice(0, n)); }}>
                {[2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
              </NativeSelect>
            )}
          </Field>
        </div>
        {r.slots.map((slot, i) => (
          <div key={i} className="grid grid-cols-[auto_1fr_7.5rem_auto] items-center gap-2 sm:gap-3">
            <span className={cn("size-2.5 rounded-full", RARITY_DOT[slot.rarity])} />
            <NativeSelect aria-label={`Egg in slot ${i + 1}`} value={slot.rarity} onChange={(e) => change(i, { rarity: e.target.value as Rarity })}>
              {RARITIES.map((x) => <option key={x} value={x}>{rarityName(x)}</option>)}
            </NativeSelect>
            <NumberInput aria-label={`Hours left in slot ${i + 1}`} decimals max={2_000} suffix="h left" className="pr-14" value={slot.hoursLeft} onChange={(v) => change(i, { hoursLeft: v })} />
            <Button type="button" variant="ghost" size="icon" aria-label={`Empty slot ${i + 1}`} onClick={() => set("slots", r.slots.filter((_, n) => n !== i))}><X /></Button>
          </div>
        ))}
        {r.slots.length < r.slotCount && (
          <Button type="button" variant="outline" size="sm" onClick={() => set("slots", [...r.slots, { rarity: "epic", hoursLeft: 0 }])}><Plus /> Add an egg that's hatching</Button>
        )}
      </CardContent>
    </Card>
  );
}

function Progress({ r, set }: Part) {
  return (
    <Card className="gap-5">
      <CardHeader>
        <CardTitle>Forge and research</CardTitle>
        <CardDescription>These set what your hammers, coins and vials can score.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
        <Field label="Forge level" hint={r.forgeLevel === FORGE_ASCENSION_GATE ? "Coins can't score at 35 until the forge has ascended three times." : undefined}>
          {(id) => (
            <NativeSelect id={id} value={r.forgeLevel} onChange={(e) => set("forgeLevel", Number(e.target.value))}>
              {Array.from({ length: MAX_FORGE_LEVEL }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </NativeSelect>
          )}
        </Field>
        <Field label="Forge upgrade running" hint="Leave empty if none is">
          {(id) => <NumberInput id={id} decimals max={2_000} suffix="h left" className="pr-14" value={r.forgeHoursLeft} onChange={(v) => set("forgeHoursLeft", v)} />}
        </Field>
        <Field label="Tech tier you're working on">
          {(id) => (
            <NativeSelect id={id} value={r.techTier} onChange={(e) => set("techTier", Number(e.target.value))}>
              {TECH_TIERS.map((t, i) => <option key={t.name} value={i + 1}>Tier {t.name}</option>)}
            </NativeSelect>
          )}
        </Field>
        <Field label="Research running" hint="Finished but not claimed is 0h left">
          {(id) => (
            <div className="grid grid-cols-[1fr_7.5rem] gap-2">
              <NativeSelect id={id} value={r.researchTier} onChange={(e) => { const tier = Number(e.target.value); set("researchTier", tier); if (!tier) set("researchHoursLeft", 0); }}>
                <option value={0}>None</option>
                {TECH_TIERS.map((t, i) => <option key={t.name} value={i + 1}>Tier {t.name}</option>)}
              </NativeSelect>
              <NumberInput aria-label="Hours left on research" decimals max={2_000} suffix="h left" className="pr-14" disabled={!r.researchTier} value={r.researchHoursLeft} onChange={(v) => set("researchHoursLeft", v)} />
            </div>
          )}
        </Field>
      </CardContent>
    </Card>
  );
}

function PersonalTech({ r, set }: Part) {
  const filled = PERSONAL_TECH_KEYS.filter((k) => r.tech[k] > 0).length;
  return (
    <Collapsible defaultOpen={filled === 0}>
      <Card className="gap-0 py-0">
        <CollapsibleTrigger className="group focus-visible:ring-ring/50 flex w-full items-center justify-between gap-4 rounded-xl px-6 py-5 text-left outline-none focus-visible:ring-[3px]">
          <span className="min-w-0">
            <span className="block leading-tight font-semibold">Bonuses from your tech tree</span>
            <span className="text-muted-foreground mt-1.5 block text-sm">{filled ? `${filled} of ${PERSONAL_TECH_KEYS.length} filled in.` : "Optional."} Discounts and extra chances make the same stockpile go further.</span>
          </span>
          <ChevronDown className="text-muted-foreground size-5 shrink-0 transition-transform group-data-[state=open]:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent className="grid grid-cols-2 gap-x-4 gap-y-5 pb-6 sm:grid-cols-3">
            {PERSONAL_TECH_KEYS.map((key) => {
              const { label, max, sign } = PERSONAL_TECH[key];
              return (
                <Field key={key} label={label} hint={`${sign === "-" ? "Lowers it by up to" : "Up to"} ${max}%`}>
                  {(id) => <NumberInput id={id} decimals max={max} suffix="%" value={r.tech[key]} onChange={(v) => set("tech", { ...r.tech, [key]: v })} />}
                </Field>
              );
            })}
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
