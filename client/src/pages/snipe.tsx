import { ChevronDown, Copy, Crosshair, Trash2, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router";
import { toast } from "sonner";
import type { Plan, War } from "@shared/api";
import { dayMiddle, dayWindow, warDayNumber, warStart } from "@shared/war/calendar";
import { RESOURCE_DAYS, UNCONFIRMED, VICTORY_POINTS, type ResourceDay } from "@shared/war/data";
import { planSnipe } from "@shared/war/engine";
import { RESOURCE_GROUPS, type ResourceGroup } from "@shared/war/resources";
import { Field, GROUP_ICON, Initials, Loading, NumberInput, PageHeader, Problem } from "@/components/bits";
import { useCurrentClan } from "@/components/shell";
import { ScoreLine, Verdict } from "@/components/verdict";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAllResources, usePlans, useSend, useWar } from "@/lib/api";
import { useNow } from "@/lib/time";
import { ago, clock, cn, compact, full, weekday } from "@/lib/utils";
import { NO_SCORE, scoreClan } from "@/lib/war";

const STALE_HOURS = 24;
/** Which resources matter on which day, for the "hold back" switches. */
const GROUPS_ON: Record<ResourceDay, ResourceGroup[]> = {
  1: ["tickets", "hammers", "keys", "skillUpgrades"],
  2: ["winders", "mounts", "tech", "gems", "coins"],
  3: ["pets", "eggshells", "hatch", "eggs", "tickets", "hammers", "skillUpgrades"],
  4: ["winders", "mounts", "keys", "gems", "coins"],
  5: ["pets", "eggshells", "hatch", "eggs", "tech", "gems", "hammers"],
};
const LEAD_TIMES = [15, 30, 60, 120, 180, 360, 720];
const leadLabel = (m: number) => (m < 60 ? `${m} minutes` : m === 60 ? "1 hour" : `${m / 60} hours`);

export function SnipePage() {
  const clan = useCurrentClan();
  const now = useNow();
  const start = warStart(now);
  const today = warDayNumber(now);
  const war = useWar(clan.id, start);
  const plans = usePlans(clan.id, start);
  const resources = useAllResources(clan.id, clan.leads);
  const [day, setDay] = useState<ResourceDay>(() => (today <= 5 ? (today as ResourceDay) : 1));

  if (!clan.leads) return <Navigate to={`/c/${clan.id}`} replace />;
  const error = war.error ?? plans.error ?? resources.error;
  if (error) return <Problem message={error.message} retry={() => void Promise.all([war.refetch(), plans.refetch(), resources.refetch()])} />;
  if (!war.data || !plans.data || !resources.data) return <Loading />;

  const perDay = RESOURCE_DAYS.map((d) => {
    const { endsAt } = dayWindow(start, d);
    const over = endsAt <= now;
    const total = over ? 0 : scoreClan({ members: clan.members, resources: resources.data, plans: plans.data, clanTech: clan.tech, day: d, now, spendAt: endsAt }).reduce((s, m) => s + m.score.total, 0);
    return { day: d, over, total, planned: plans.data.some((p) => p.day === d) };
  });
  const top = Math.max(1, ...perDay.map((d) => d.total));

  return (
    <>
      <PageHeader title="Snipe planning">
        See if your clan can take a day at the last minute, and who has to spend. Resources promised to one day are left out of the others.
      </PageHeader>

      <div className="-mx-4 mb-6 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="radiogroup" aria-label="War day" data-guide="days">
        <div className="grid min-w-[36rem] grid-cols-5 gap-2.5">
          {perDay.map(({ day: d, over, total, planned }) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={d === day}
              disabled={over}
              onClick={() => setDay(d)}
              className={cn(
                "focus-visible:ring-ring/50 bg-card relative min-w-0 rounded-xl border p-3.5 text-left transition-colors outline-none focus-visible:ring-[3px]",
                d === day ? "border-primary bg-primary/8" : "hover:border-foreground/25",
                over && "opacity-45",
              )}
            >
              <span className="flex items-center justify-between gap-2 text-sm font-medium">
                Day {d}
                {planned && <Crosshair className="text-primary size-4" aria-label="Snipe called" />}
              </span>
              <span className="text-muted-foreground mt-0.5 block truncate text-xs">{over ? "Over" : d === today ? "Today" : weekday(dayMiddle(start, d), "short")}, {VICTORY_POINTS[d]} VP</span>
              <span className="score mt-3 block text-2xl">{over ? "–" : compact(total)}</span>
              <span className="bg-muted mt-2 block h-1 overflow-hidden rounded-full"><span className="bg-foreground/50 block h-full rounded-full" style={{ width: `${(total / top) * 100}%` }} /></span>
            </button>
          ))}
        </div>
      </div>

      {dayWindow(start, day).endsAt > now ? (
        <Planner key={`${start}-${day}`} day={day} war={war.data} plans={plans.data} resources={resources.data} now={now} />
      ) : (
        <p className="text-muted-foreground py-10 text-center">This war's spending days are over. The next war starts {weekday(new Date(+dayWindow(start, 1).startsAt + 7 * 86_400_000))}.</p>
      )}
    </>
  );
}

function Planner({ day, war, plans, resources, now }: { day: ResourceDay; war: War; plans: Plan[]; resources: NonNullable<ReturnType<typeof useAllResources>["data"]>; now: Date }) {
  const clan = useCurrentClan();
  const saved = plans.find((p) => p.day === day);
  const { endsAt } = dayWindow(war.start, day);
  const score = war.days[day] ?? NO_SCORE;

  const [ours, setOurs] = useState(score.ours);
  const [theirs, setTheirs] = useState(score.theirs);
  const [reserve, setReserve] = useState(saved?.theirReserve ?? 0);
  const [cushion, setCushion] = useState(saved?.cushionPercent ?? 5);
  const [lead, setLead] = useState(() => {
    const minutes = saved ? Math.round((+endsAt - Date.parse(saved.spendAt)) / 60_000) : 30;
    return LEAD_TIMES.includes(minutes) ? minutes : 30;
  });
  const [held, setHeld] = useState<ResourceGroup[]>(saved?.exclude ?? []);
  const [note, setNote] = useState(saved?.note ?? "");
  /** null lets the planner pick the fewest people. */
  const [picked, setPicked] = useState<string[] | null>(saved ? saved.callUps.map((c) => c.memberId) : null);

  // Another leader may update the scores while this page is open.
  useEffect(() => {
    setOurs(score.ours);
    setTheirs(score.theirs);
  }, [score.ours, score.theirs]);

  const spendAt = new Date(Math.max(+endsAt - lead * 60_000, +now));
  const rows = useMemo(
    () => scoreClan({ members: clan.members, resources, plans, clanTech: clan.tech, day, now, spendAt, exclude: held }).sort((a, b) => b.score.total - a.score.total),
    // spendAt follows from lead and now.
    [clan.members, clan.tech, resources, plans, day, now, lead, held],
  );
  const result = planSnipe(
    { ours, theirs, cushionPercent: cushion, theirReserve: reserve },
    rows.map((row) => ({ id: row.member.id, score: row.score, available: true })),
    picked ?? undefined,
  );
  const chosen = new Set(result.selected);
  const shown = GROUPS_ON[day];
  const missing = rows.filter((row) => !row.updatedAt);
  const stale = rows.filter((row) => row.updatedAt && chosen.has(row.member.id) && +now - Date.parse(row.updatedAt) > STALE_HOURS * 3_600_000);

  const call = useSend({ done: "Snipe called. Everyone picked sees it on their War page." });
  const cancel = useSend({ done: "Snipe called off", onDone: () => setPicked(null) });
  const scores = useSend();

  async function save() {
    if (ours !== score.ours || theirs !== score.theirs)
      await scores.mutateAsync({ path: `/clans/${clan.id}/wars/${war.start}`, method: "PUT", json: { opponent: war.opponent, days: { ...war.days, [day]: { ours, theirs } } } });
    call.mutate({
      path: `/clans/${clan.id}/wars/${war.start}/plans/${day}`,
      method: "PUT",
      json: { spendAt: spendAt.toISOString(), cushionPercent: cushion, theirReserve: reserve, exclude: held, note, memberIds: result.selected },
    });
  }

  function copyOrders() {
    const lines = [
      `Day ${day} snipe${war.opponent ? ` against ${war.opponent}` : ""}`,
      // Discord turns these into each reader's own time.
      `Hold everything until <t:${Math.floor(+spendAt / 1000)}:t> (<t:${Math.floor(+spendAt / 1000)}:R>), then spend.`,
      ...(note ? ["", note] : []),
      ...rows.filter((r) => chosen.has(r.member.id)).flatMap((r) => ["", `**${r.member.name}**: ${full(r.score.total)}`, ...r.score.lines.map((l) => `- ${l.task}`)]),
    ];
    navigator.clipboard.writeText(lines.join("\n")).then(
      () => toast.success("Copied. Paste it in your clan's Discord."),
      () => toast.error("Your browser blocked copying."),
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="space-y-7">
          <div className="space-y-7" data-guide="verdict">
            <Verdict result={result} people={result.selected.length} />
            <ScoreLine ours={ours} theirs={theirs} reserve={reserve} result={result} />
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-5 border-t pt-6 lg:grid-cols-5" data-guide="points">
            <Field label="Our points now">{(id) => <NumberInput id={id} max={1e12} value={ours} onChange={setOurs} />}</Field>
            <Field label="Their points now">{(id) => <NumberInput id={id} max={1e12} value={theirs} onChange={setTheirs} />}</Field>
            <Field label="They might add" hint="Your guess at what they're saving">{(id) => <NumberInput id={id} max={1e12} value={reserve} onChange={setReserve} />}</Field>
            <Field label="Safety margin" hint="On top of their total">{(id) => <NumberInput id={id} max={100} suffix="%" value={cushion} onChange={setCushion} />}</Field>
            <Field label="Spend before the end" hint={`${weekday(spendAt)} at ${clock(spendAt)}`}>
              {(id) => <NativeSelect id={id} value={lead} onChange={(e) => setLead(Number(e.target.value))}>{LEAD_TIMES.map((m) => <option key={m} value={m}>{leadLabel(m)}</option>)}</NativeSelect>}
            </Field>
          </div>
          <div data-guide="hold">
            <h3 className="mb-1 text-sm font-medium">Resources to spend</h3>
            <p className="text-muted-foreground mb-3 text-sm">Turn one off to hold it back.</p>
            <ToggleGroup type="multiple" value={shown.filter((g) => !held.includes(g))} onValueChange={(on: string[]) => setHeld([...held.filter((g) => !shown.includes(g)), ...shown.filter((g) => !on.includes(g))])}>
              {shown.map((g) => {
                const Icon = GROUP_ICON[g];
                return <ToggleGroupItem key={g} value={g} className="data-[state=off]:line-through data-[state=off]:opacity-60"><Icon /> {RESOURCE_GROUPS[g]}</ToggleGroupItem>;
              })}
            </ToggleGroup>
          </div>
        </CardContent>
      </Card>

      {(missing.length > 0 || stale.length > 0) && (
        <div className="flex items-start gap-3 rounded-xl border px-5 py-4 text-sm">
          <TriangleAlert className="text-legendary mt-0.5 size-4 shrink-0" />
          <div className="space-y-1">
            {stale.length > 0 && <p>{stale.map((r) => r.member.name).join(", ")} {stale.length === 1 ? "hasn't" : "haven't"} updated in over a day. Check with them before you count on it.</p>}
            {missing.length > 0 && <p className="text-muted-foreground">{missing.map((r) => r.member.name).join(", ")} {missing.length === 1 ? "hasn't" : "haven't"} added any numbers, so they count as nothing here.</p>}
          </div>
        </div>
      )}

      <Card className="gap-4" data-guide="spenders">
        <CardHeader className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <CardTitle>Who spends</CardTitle>
            <CardDescription>{picked ? "Your pick. Tick or untick anyone." : "The fewest people who cover it. Tick or untick to choose yourself."}</CardDescription>
          </div>
          <div className="flex gap-2">
            {picked && <Button variant="outline" size="sm" onClick={() => setPicked(null)}>Pick the fewest</Button>}
            <Button variant="outline" size="sm" onClick={() => setPicked(rows.filter((r) => r.score.total > 0).map((r) => r.member.id))}>Pick everyone</Button>
          </div>
        </CardHeader>
        <CardContent className="px-0">
          <ul className="divide-y border-y">
            {rows.filter((r) => r.updatedAt).map((row) => (
              <MemberRow
                key={row.member.id}
                row={row}
                day={day}
                now={now}
                checked={chosen.has(row.member.id)}
                onCheck={(on) => setPicked(on ? [...result.selected, row.member.id] : result.selected.filter((id) => id !== row.member.id))}
              />
            ))}
          </ul>
          {rows.every((r) => !r.updatedAt) && <p className="text-muted-foreground px-6 py-8 text-center">Nobody has added their resources yet. Ask your members to fill in My resources.</p>}
        </CardContent>
        <CardContent className="space-y-4">
          <Field label="Note to everyone picked" hint="Optional. For example where to meet, or what to do if the score changes.">
            {(id) => <Textarea id={id} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}
          </Field>
          <div className="flex flex-wrap gap-2.5" data-guide="call">
            <Button onClick={() => void save()} disabled={result.selected.length === 0 || call.isPending}><Crosshair /> {saved ? "Update the snipe" : "Call this snipe"}</Button>
            <Button variant="outline" onClick={copyOrders} disabled={result.selected.length === 0}><Copy /> Copy for Discord</Button>
            {saved && <Button variant="ghost" onClick={() => cancel.mutate({ path: `/clans/${clan.id}/wars/${war.start}/plans/${day}`, method: "DELETE" })}><Trash2 /> Call it off</Button>}
          </div>
        </CardContent>
      </Card>

      <Fine day={day} />
    </div>
  );
}

function MemberRow({ row, checked, onCheck, now, day }: { day: ResourceDay; row: ReturnType<typeof scoreClan>[number]; checked: boolean; onCheck: (on: boolean) => void; now: Date }) {
  const { member, score, updatedAt, promised } = row;
  const blank = row.blank.filter((g) => GROUPS_ON[day].includes(g)).map((g) => RESOURCE_GROUPS[g].toLowerCase());
  const old = updatedAt !== null && +now - Date.parse(updatedAt) > STALE_HOURS * 3_600_000;
  return (
    <Collapsible asChild>
      <li className={cn(checked && "bg-ours/6")}>
        <div className="flex items-center gap-3 px-4 sm:gap-4 sm:px-6">
          <Checkbox checked={checked} disabled={score.total === 0} onCheckedChange={(v) => onCheck(v === true)} aria-label={`${member.name} spends`} />
          <CollapsibleTrigger className="group focus-visible:ring-ring/50 flex min-w-0 flex-1 items-center gap-3 rounded-md py-3.5 text-left outline-none focus-visible:ring-[3px] sm:gap-4">
            <Initials name={member.name} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{member.name}</span>
              <span className={cn("text-muted-foreground block truncate text-xs", old && "text-legendary")}>
                Updated {ago(updatedAt, +now)}{promised.length > 0 && ", partly promised to another day"}
              </span>
            </span>
            <span className="score text-2xl">{compact(score.total)}</span>
            <ChevronDown className="text-muted-foreground size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180" />
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent>
          <ul className="space-y-2 pr-6 pb-5 pl-13 text-sm sm:pl-15">
            {score.lines.length === 0 && <li className="text-muted-foreground">Nothing to spend on this day.</li>}
            {score.lines.map((line) => {
              const Icon = GROUP_ICON[line.group];
              return (
                <li key={line.task} className="flex items-start gap-3">
                  <Icon className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                  <span className="min-w-0 flex-1">{line.task}</span>
                  <span className="tabular-nums">{full(line.points)}</span>
                </li>
              );
            })}
            {blank.length > 0 && <li className="text-muted-foreground text-pretty">Left blank, so counted as nothing: {blank.join(", ")}.</li>}
          </ul>
        </CollapsibleContent>
      </li>
    </Collapsible>
  );
}

function Fine({ day }: { day: ResourceDay }) {
  const notes = [
    (day === 2 || day === 4) && UNCONFIRMED.extraMountsScore,
    (day === 3 || day === 5) && UNCONFIRMED.hatchThenMerge,
    (day === 2 || day === 5) && "Tech counts only what vials and gems can finish by then, at the average price of the member's tier.",
    "Free mounts, eggs and forges are averages. Real luck lands a little either side, which is what the safety margin is for.",
  ].filter(Boolean);
  return (
    <section className="text-muted-foreground max-w-prose px-1 text-sm">
      <h2 className="text-foreground mb-2 font-medium">How this is counted</h2>
      <ul className="list-disc space-y-1.5 pl-5">{notes.map((n) => <li key={String(n)}>{n}</li>)}</ul>
    </section>
  );
}
