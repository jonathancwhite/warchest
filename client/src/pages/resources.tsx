import { Check, ChevronDown, Plus, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { useBlocker } from "@/lib/blocker";
import { dayMiddle, dayWindow, hoursBetween, warDayNumber, warStart } from "@shared/war/calendar";
import {
  COSTS, FORGE_ASCENSION_GATE, MAX_FORGE_LEVEL, MAX_SKILL_LEVEL, PERSONAL_TECH, PERSONAL_TECH_KEYS, POINTS, RARITIES, RESOURCE_DAYS, skillCost, SKILLS, TECH_TIERS,
  type PersonalTechKey, type Rarity, type ResourceDay, type SkillKey,
} from "@shared/war/data";
import { levelUp, scoreMember, skillUpgrades } from "@shared/war/engine";
import { oldSkillTotals, skillTotal, totalOf, type ResourceGroup, type Resources } from "@shared/war/resources";
import { EggPicture, Field, GROUP_ICON, Loading, NumberInput, PageHeader, Problem, RARITY_DOT, rarityName, SkillPicture, StockInput } from "@/components/bits";
import { GameBuildCard } from "@/components/game";
import { Screenshots } from "@/components/screenshots";
import { useCurrentClan } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useAllResources, useMyResources, useSend } from "@/lib/api";
import { useNow } from "@/lib/time";
import { ago, cn, compact, full, weekday } from "@/lib/utils";
import { DAY_FOCUS } from "@/lib/war";

export function ResourcesPage() {
  const clan = useCurrentClan();
  const { data, error, refetch } = useMyResources(clan.id);
  if (error && !data) return <Problem message={error.message} retry={() => void refetch()} />;
  if (!data) return <Loading />;
  return <ResourceForm key={clan.id} saved={data.data} updatedAt={data.updatedAt} reportedBy={data.reportedBy} />;
}

/** A leader filling in for someone else. */
export function MemberResourcesPage() {
  const clan = useCurrentClan();
  const { memberId } = useParams();
  const { data, error, refetch } = useAllResources(clan.id, clan.leads);
  if (!clan.leads) return <Navigate to={`/c/${clan.id}`} replace />;
  if (memberId === clan.memberId) return <Navigate to={`/c/${clan.id}/resources`} replace />;
  if (error && !data) return <Problem message={error.message} retry={() => void refetch()} />;
  if (!data) return <Loading />;
  const member = clan.members.find((m) => m.id === memberId);
  const saved = data.find((r) => r.memberId === memberId);
  if (!member || !saved) return <Navigate to={`/c/${clan.id}/members`} replace />;
  return <ResourceForm key={member.id} saved={saved.data} updatedAt={saved.updatedAt} reportedBy={saved.reportedBy} other={member} />;
}

function ResourceForm({ saved, updatedAt, reportedBy, other }: { saved: Resources; updatedAt: string | null; reportedBy: string | null; other?: { id: string; name: string } }) {
  const clan = useCurrentClan();
  const navigate = useNavigate();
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
  const send = useSend({ done: other ? `Saved for ${other.name}.` : "Saved. Your leaders can see it now.", onDone: () => setDirty(false) });
  const save = () => send.mutate({ path: `/clans/${clan.id}/resources/${other?.id ?? "me"}`, method: "PUT", json: r }, { onSuccess: () => { if (other) void navigate(`/c/${clan.id}/members`); } });
  const fillIn = (changes: Partial<Resources>) => {
    setR((prev) => ({ ...prev, ...changes }));
    setDirty(true);
  };
  const parts = { r, set };

  return (
    <>
      <PageHeader
        title={other ? `${other.name}'s resources` : "My resources"}
        action={
          <div className="flex flex-wrap gap-2">
            <span data-guide="screenshots"><Screenshots r={r} onFill={fillIn} /></span>
            {updatedAt && !dirty && <Button type="button" variant="outline" disabled={send.isPending} onClick={save}><Check /> Nothing has changed</Button>}
          </div>
        }
      >
        {other ? "You're filling this in for them, and it's saved with your name." : "Leaders use these to plan."} Leave a box blank if you don't know, and enter 0 for none. You can type numbers the way the game shows them, like 12.5k.
      </PageHeader>
      <form
        className="grid items-start gap-6 lg:grid-cols-[1fr_17rem]"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="min-w-0 space-y-6">
          <div data-guide="player" className="empty:hidden"><GameBuildCard memberId={other?.id ?? clan.memberId} own={!other} r={r} onFill={fillIn} /></div>
          <div data-guide="skills"><Skills {...parts} /></div>
          <Eggs {...parts} />
          <Section title="Hatched pets" note="Count single pets, not rows, and leave out those you have equipped. A screenshot of a pet's Upgrade window fills them in. They score when merged, on Days 3 and 5." total={totalOf(r.pets)}>
            <ByRarity label="hatched pets" value={r.pets} onChange={(v) => set("pets", v)} />
          </Section>
          <Section title="Mounts" note="Summons and merges score on Days 2 and 4. Leave out the one you have equipped." total={totalOf(r.mounts)}>
            <div className="mb-6 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 [&_label]:min-h-7 [&_label]:items-end">
              <Stock {...parts} name="winders" label="Clock Winders available" icon="winders" />
              <Price label="Winders needed for 1 mount summon" hint={`The price now, not what you have. Blank counts as ${COSTS.windersPerMount}.`} max={COSTS.windersPerMount} value={r.windersPerMount} onChange={(v) => set("windersPerMount", v)} />
              <Bonus {...parts} name="extraMount" />
            </div>
            <ByRarity label="mounts" value={r.mounts} onChange={(v) => set("mounts", v)} />
          </Section>
          <div className="grid gap-6 md:grid-cols-2">
            <Section title="Hammers and keys" note="Hammers score on Days 1, 3 and 5, keys on 1 and 4.">
              <div className="grid grid-cols-2 gap-x-4 gap-y-5">
                <Stock {...parts} name="hammers" label="Hammers" icon="hammers" />
                <Field label="Dungeon keys" hint="8 free ones a day">{(id) => <NumberInput id={id} max={200} value={r.keys} onChange={(v) => set("keys", v)} />}</Field>
              </div>
            </Section>
            <Section title="Tech and forge" note="Tech scores on Days 2 and 5, the forge on 2 and 4.">
              <div className="grid grid-cols-2 gap-x-4 gap-y-5">
                <Stock {...parts} name="vials" label="Tech vials" icon="tech" hint="For your own tech tree" />
                <Stock {...parts} name="coins" label="Coins" icon="coins" />
                <Stock {...parts} name="gems" label="Gems for war" icon="gems" hint="Only what you'd spend" />
              </div>
            </Section>
          </div>
          <Slots {...parts} />
          <Progress {...parts} />
          <PersonalTech {...parts} />
          <Section title="Clan tech and notes" note="Green vials are for donations. They don't score in the war.">
            <div className="grid gap-x-4 gap-y-5 sm:grid-cols-[1fr_2fr]">
              <Stock {...parts} name="greenVials" label="Green vials for clan tech" />
              <Field label="Notes" hint="Anything leaders should know. Only they can see it.">{(id) => <Textarea id={id} rows={2} maxLength={500} value={r.notes} onChange={(e) => set("notes", e.target.value)} />}</Field>
            </div>
          </Section>
        </div>

        <aside className="lg:sticky lg:top-9">
          <Card className="gap-4" data-guide="worth">
            <CardHeader>
              <CardTitle>What it's worth</CardTitle>
              <CardDescription>War points if {other ? "they" : "you"} spent it all on that day.</CardDescription>
            </CardHeader>
            <CardContent><Worth r={r} now={now} /></CardContent>
          </Card>
          <p className="text-muted-foreground mt-4 hidden px-1 text-sm lg:block">
            {dirty ? "You have changes to save." : updatedAt ? `Saved ${ago(updatedAt, +now)}${reportedBy ? ` by ${reportedBy}` : ""}.` : "Nothing saved yet."}
          </p>
          <Button type="submit" size="lg" data-guide="save" className="mt-3 hidden w-full lg:flex" disabled={!dirty || send.isPending}>Save</Button>
        </aside>

        <div className={cn("bg-popover fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 flex items-center justify-between gap-4 rounded-xl border p-2.5 pl-4 shadow-lg transition-[transform,visibility] lg:hidden", !dirty && "invisible translate-y-[200%]")}>
          <span className="text-sm">You have changes to save</span>
          <Button type="submit" data-guide="save" disabled={send.isPending} tabIndex={dirty ? 0 : -1}>Save</Button>
        </div>
      </form>
    </>
  );
}

function Section({ title, note, total, children }: { title: string; note: string; total?: number | null; children: React.ReactNode }) {
  return (
    <Card className="gap-5">
      <CardHeader>
        <CardTitle className="flex items-baseline justify-between gap-4">{title}{total != null && <span className="text-muted-foreground text-sm font-normal tabular-nums">{full(total)} in all</span>}</CardTitle>
        <CardDescription className="text-pretty">{note}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

type StockKey = "hammers" | "tickets" | "winders" | "coins" | "gems" | "vials" | "eggshells" | "greenVials";
function Stock({ r, set, name, label, icon, hint }: Part & { name: StockKey; label: string; icon?: ResourceGroup; hint?: string }) {
  const Icon = icon && GROUP_ICON[icon];
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <div className="relative">
          {Icon && <Icon className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2" />}
          <StockInput id={id} className={Icon && "pl-9"} value={r[name]} onChange={(v) => set(name, v)} />
        </div>
      )}
    </Field>
  );
}
const Price = ({ label, hint, max, value, onChange }: { label: string; hint: string; max: number; value: number | null; onChange: (v: number | null) => void }) => (
  // Nothing is free, so a 0 here means it was left out.
  <Field label={label} hint={hint}>{(id) => <StockInput id={id} decimals max={max} value={value} onChange={(v) => onChange(v !== null && v < 1 ? null : v)} />}</Field>
);
function Bonus({ r, set, name }: Part & { name: PersonalTechKey }) {
  const { label, max, sign } = PERSONAL_TECH[name];
  return (
    <Field label={label} hint={`${sign === "-" ? "Lowers it by up to" : "Up to"} ${max}%`}>
      {(id) => <NumberInput id={id} decimals max={max} suffix="%" value={r.tech[name]} onChange={(v) => set("tech", { ...r.tech, [name]: v })} />}
    </Field>
  );
}

/** Enter goes to the next box of the group, so counts can be typed one after another. */
function nextOnEnter(e: React.KeyboardEvent<HTMLElement>) {
  if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
  e.preventDefault();
  const boxes = [...e.currentTarget.querySelectorAll("input")];
  const next = boxes[boxes.indexOf(e.target) + 1];
  if (next) next.focus();
  else e.target.blur();
}

type Counts = Record<Rarity, number | null>;
const FIRST = RARITIES.slice(0, 6);
/** One box a rarity. The top three stay folded away until someone has them. `per` counts in rows. */
function ByRarity({ label, value, onChange, per = 1, eggs = false }: { label: string; eggs?: boolean; value: Counts; onChange: (v: Counts) => void; per?: number }) {
  const [more, setMore] = useState(() => RARITIES.slice(6).some((x) => value[x] !== null));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3 sm:gap-x-6 sm:gap-y-4" onKeyDown={nextOnEnter}>
        {(more ? RARITIES : FIRST).map((rarity) => {
          const n = value[rarity];
          return (
            <label key={rarity} className="flex min-w-0 items-center gap-1.5 sm:gap-3">
              <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm">
                {eggs ? <EggPicture rarity={rarity} className="-mr-0.5 size-5 sm:mr-0 sm:size-6" /> : <span className={cn("size-2.5 shrink-0 rounded-full", RARITY_DOT[rarity])} />}
                <span className="truncate">{rarityName(rarity)}</span>
              </span>
              <div className={cn("shrink-0 sm:w-20", eggs ? "w-12" : "w-14")}>
                <StockInput
                  aria-label={`${rarityName(rarity)} ${label}`}
                  enterKeyHint="next"
                  placeholder="–"
                  className="px-1.5 sm:px-3"
                  decimals={per > 1}
                  max={999_999 / per}
                  value={n === null ? null : n / per}
                  onChange={(v) => onChange({ ...value, [rarity]: v === null ? null : Math.round(v * per) })}
                />
              </div>
            </label>
          );
        })}
      </div>
      {!more && <button type="button" className="text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline" onClick={() => setMore(true)}>Add Heroic, Infinite or Eternal</button>}
    </div>
  );
}

/** Laid out like the game's Skills tab: a level, and copies over the price of the next level. */
function Skills({ r, set }: Part) {
  const [more, setMore] = useState(() => SKILLS.slice(18).some((s) => r.ownedSkills[s.key].level !== null));
  const change = (key: SkillKey, patch: Partial<Resources["ownedSkills"]["meat"]>) => set("ownedSkills", { ...r.ownedSkills, [key]: { ...r.ownedSkills[key], ...patch } });
  const upgrades = skillUpgrades(r);
  const old = oldSkillTotals(r);
  const groups = RARITIES.slice(0, more ? 9 : 6).map((rarity) => ({ rarity, skills: SKILLS.filter((s) => s.rarity === rarity) }));
  return (
    <Section title="Skills" note="Summons and upgrades score on Days 1 and 3." total={skillTotal(r)}>
      <div className="mb-6 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 [&_label]:min-h-7 [&_label]:items-end">
        <Stock r={r} set={set} name="tickets" label="Skill tickets available" icon="tickets" />
        <Price label="Tickets needed for 5 skill summons" hint={`The price now, not what you have. Blank counts as ${COSTS.ticketsPer5Skills}.`} max={COSTS.ticketsPer5Skills} value={r.ticketsPer5} onChange={(v) => set("ticketsPer5", v)} />
      </div>
      <p className="text-muted-foreground mb-5 text-sm text-pretty">Copy these from the Skills tab in the game: the level, and the number before the "/". Skip skills you don't have.</p>
      <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
        {groups.map(({ rarity, skills }) => (
          <div key={rarity} role="group" aria-label={`${rarityName(rarity)} skills`}>
            <div className="text-muted-foreground mb-2 grid grid-cols-[1fr_3.75rem_5.5rem] items-center gap-2 text-xs">
              <span className="text-foreground flex items-center gap-2 text-sm font-medium"><span className={cn("size-2.5 rounded-full", RARITY_DOT[rarity])} />{rarityName(rarity)}</span>
              <span>Level</span>
              <span>Copies</span>
            </div>
            <ul className="space-y-2">
              {skills.map(({ key, name }) => {
                const { level, copies } = r.ownedSkills[key];
                const next = level && copies !== null ? levelUp(level, copies) : null;
                return (
                  <li key={key} className="grid grid-cols-[1.75rem_1fr_3.75rem_5.5rem] items-center gap-2">
                    <SkillPicture skill={key} className="size-7" />
                    <span className="min-w-0 text-sm leading-tight">
                      <span className="block">{name}</span>
                      {next && next.upgrades > 0 && <span className="text-ours block text-xs tabular-nums">+{next.upgrades} to {next.level}</span>}
                      {copies !== null && copies > 0 && !level && <span className="text-legendary block text-xs">Add its level</span>}
                    </span>
                    <StockInput aria-label={`${name} level`} placeholder="–" className="px-2.5" max={MAX_SKILL_LEVEL} value={level} onChange={(v) => change(key, { level: v || null })} />
                    <StockInput aria-label={`${name} copies`} placeholder="–" className="pr-8 pl-2.5" max={999_999} suffix={level && level < MAX_SKILL_LEVEL ? `/${skillCost(level)}` : undefined} value={copies} onChange={(v) => change(key, { copies: v })} />
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      {!more && <button type="button" className="text-muted-foreground hover:text-foreground mt-5 text-sm underline-offset-4 hover:underline" onClick={() => setMore(true)}>Add the nine skills from the third ascension</button>}
      {(upgrades > 0 || old.length > 0) && (
        <div className="mt-6 space-y-1.5 border-t pt-4 text-sm">
          {upgrades > 0 && <p><span className="font-medium">{full(upgrades)} {upgrades === 1 ? "upgrade" : "upgrades"} ready</span><span className="text-muted-foreground">, worth {full(upgrades * POINTS.skillUpgrade)} war points before clan tech.</span></p>}
          {old.length > 0 && <p className="text-muted-foreground text-pretty">Still counting totals saved earlier: {old.map((x) => `${full(r.skills[x].count!)} ${rarityName(x)}`).join(", ")}. Filling in a skill of that rarity replaces its total.</p>}
        </div>
      )}
    </Section>
  );
}

const ROWS_KEY = "eggs-in-rows";
function Eggs({ r, set }: Part) {
  const [rows, setRows] = useState(() => {
    try {
      return localStorage.getItem(ROWS_KEY) === "yes";
    } catch {
      return false;
    }
  });
  return (
    <Section title="Unhatched eggs" note="In your bag, not in a hatching slot. They score when merged or hatched, on Days 3 and 5." total={totalOf(r.eggs)}>
      <div className="mb-6 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 [&_label]:min-h-7 [&_label]:items-end">
        <Stock r={r} set={set} name="eggshells" label="Eggshells available" icon="eggshells" hint={`${COSTS.shellsPerEgg} an egg`} />
        <Bonus r={r} set={set} name="extraEgg" />
      </div>
      <label className="mb-4 flex items-start gap-3 text-sm">
        <Checkbox
          className="mt-0.5"
          checked={rows}
          onCheckedChange={(on) => {
            setRows(on === true);
            try {
              localStorage.setItem(ROWS_KEY, on === true ? "yes" : "no");
            } catch {
              // Private windows can refuse storage. The choice still holds until the page closes.
            }
          }}
        />
        <span>Count in rows of 5 <span className="text-muted-foreground block">6 rows and 1 egg is 6.2</span></span>
      </label>
      <ByRarity eggs key={rows ? "rows" : "eggs"} label={rows ? "unhatched egg rows" : "unhatched eggs"} per={rows ? 5 : 1} value={r.eggs} onChange={(v) => set("eggs", v)} />
    </Section>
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
            <EggPicture rarity={slot.rarity} />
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

/** Extra mounts and eggs are asked for next to what they change. */
const OWN_TECH = PERSONAL_TECH_KEYS.filter((k) => k !== "extraMount" && k !== "extraEgg");
function PersonalTech({ r, set }: Part) {
  const filled = OWN_TECH.filter((k) => r.tech[k] > 0).length;
  return (
    <Collapsible defaultOpen={filled === 0}>
      <Card className="gap-0 py-0">
        <CollapsibleTrigger className="group focus-visible:ring-ring/50 flex w-full items-center justify-between gap-4 rounded-xl px-6 py-5 text-left outline-none focus-visible:ring-[3px]">
          <span className="min-w-0">
            <span className="block leading-tight font-semibold">Bonuses from your tech tree</span>
            <span className="text-muted-foreground mt-1.5 block text-sm">{filled ? `${filled} of ${OWN_TECH.length} filled in.` : "Optional."} They make the same stockpile go further.</span>
          </span>
          <ChevronDown className="text-muted-foreground size-5 shrink-0 transition-transform group-data-[state=open]:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent className="grid grid-cols-2 gap-x-4 gap-y-5 pb-6 sm:grid-cols-3">{OWN_TECH.map((key) => <Bonus key={key} r={r} set={set} name={key} />)}</CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
