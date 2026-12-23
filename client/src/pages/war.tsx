import { ArrowRight, Check, Crosshair, PencilLine } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import type { DayScore, Plan, War } from "@shared/api";
import { dayMiddle, dayWindow, hoursBetween, warDayNumber, warStart } from "@shared/war/calendar";
import { ACTIONS, WAR_DAYS, type ResourceDay, type WarDay } from "@shared/war/data";
import { scoreMember } from "@shared/war/engine";
import { ACTION_ICON, Field, Loading, NumberInput, PageHeader, Problem } from "@/components/bits";
import { BattleCard } from "@/components/battle";
import { useCurrentClan } from "@/components/shell";
import { WarTrack } from "@/components/track";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useMyResources, usePlans, useSend, useWar } from "@/lib/api";
import { countdown, useNow } from "@/lib/time";
import { ago, clock, compact, full, weekday } from "@/lib/utils";
import { actionsOn, NO_SCORE, standings } from "@/lib/war";

const shortDate = (date: Date) => date.toLocaleDateString(undefined, { month: "short", day: "numeric" });

export function WarPage() {
  const clan = useCurrentClan();
  const now = useNow(1_000);
  const start = warStart(now);
  const today = warDayNumber(now);
  const { data: war, error, refetch } = useWar(clan.id, start);
  const { data: plans } = usePlans(clan.id, start);

  if (error && !war) return <Problem message={error.message} retry={() => void refetch()} />;
  if (!war) return <Loading />;
  const table = standings(war, now);
  const myCalls = (plans ?? []).filter((p) => new Date(p.spendAt) > now && p.callUps.some((c) => c.memberId === clan.memberId));

  return (
    <>
      <PageHeader
        title={war.opponent ? `War against ${war.opponent}` : "This week's war"}
        action={clan.leads && <ScoreDialog war={war} today={today === 7 ? 6 : today} clanId={clan.id} />}
      >
        {shortDate(dayMiddle(start, 1))} to {shortDate(dayMiddle(start, 6))}. Seven of the 13 victory points win it.
      </PageHeader>

      <Card className="gap-5 py-5">
        <CardContent className="px-4 sm:px-6">
          <div className="mb-5 flex items-end justify-between gap-4">
            <div className="flex items-end gap-6">
              <Tally value={table.ours} label={clan.tag || clan.name} className="text-ours" />
              <Tally value={table.theirs} label={war.opponent || "Rival"} className="text-theirs" />
            </div>
            <p className="text-muted-foreground max-w-44 text-right text-sm text-pretty">
              {table.toWin === 0 ? "You have the war." : table.toWin > table.left ? "Out of reach this week." : `${table.toWin} more to win, ${table.left} still open.`}
            </p>
          </div>
          <div data-guide="track"><WarTrack war={war} now={now} /></div>
        </CardContent>
      </Card>

      <BattleCard start={start} />

      {myCalls.map((plan) => <CallCard key={plan.day} plan={plan} memberId={clan.memberId} now={now} />)}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        {today === 7 ? <RewardsDay now={now} start={start} /> : <TodayCard war={war} day={today} now={now} />}
        {today <= 5 && <MyDay day={today as ResourceDay} now={now} start={start} />}
      </div>
    </>
  );
}

function Tally({ value, label, className }: { value: number; label: string; className: string }) {
  return (
    <div className="min-w-0">
      <p className={`score text-5xl font-bold ${className}`}>{value}</p>
      <p className="text-muted-foreground mt-1 max-w-28 truncate text-sm">{label}</p>
    </div>
  );
}

function TodayCard({ war, day, now }: { war: War; day: WarDay; now: Date }) {
  const clan = useCurrentClan();
  const { endsAt } = dayWindow(war.start, day);
  const score = war.days[day] ?? NO_SCORE;
  const gap = score.ours - score.theirs;
  return (
    <Card data-guide={day === 6 ? "fight-day" : "today"}>
      <CardHeader>
        <CardTitle className="text-lg">Day {day}</CardTitle>
        <CardDescription>Ends {weekday(endsAt)} at {clock(endsAt)} your time</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <p className="score text-primary text-5xl font-bold" role="timer" aria-label="Time left today">{countdown(endsAt, now)}</p>
          {score.ours + score.theirs > 0 && (
            <p className="text-sm">
              <span className={`score text-2xl ${gap > 0 ? "text-ours" : "text-theirs"}`}>{gap > 0 ? "+" : "−"}{compact(Math.abs(gap))}</span>
              <span className="text-muted-foreground ml-2">{gap > 0 ? "in front" : "behind"}, as of {ago(war.updatedAt, +now)}</span>
            </p>
          )}
        </div>
        {day === 6 ? (
          <p className="text-muted-foreground text-pretty">
            Fight day. Use your 5 tickets on rivals you can beat, worth up to 50 points each. The all-out brawl at {clock(new Date(+dayWindow(war.start, 6).startsAt + 12 * 3_600_000))} is worth 1,000. Saved resources don't score today.
          </p>
        ) : (
          <div>
            <h3 className="mb-3 text-sm font-medium">What scores today</h3>
            <ul className="flex flex-wrap gap-2">
              {actionsOn(day).map((key) => {
                const Icon = ACTION_ICON[key];
                return (
                  <li key={key} className="bg-muted flex items-center gap-2 rounded-full px-3 py-1.5 text-sm">
                    <Icon className="text-muted-foreground size-3.5" /> {ACTIONS[key].label}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {clan.leads && day !== 6 && (
          <Button asChild variant="secondary">
            <Link to={`/c/${clan.id}/snipe`}><Crosshair /> Plan a snipe for today</Link>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function RewardsDay({ now, start }: { now: Date; start: string }) {
  const next = new Date(+dayWindow(start, 6).endsAt + 86_400_000);
  return (
    <Card data-guide="rewards">
      <CardHeader>
        <CardTitle className="text-lg">Rewards day</CardTitle>
        <CardDescription>Claim your war rewards in the game before the next war starts.</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="score text-primary text-5xl font-bold">{countdown(next, now)}</p>
        <p className="text-muted-foreground mt-2 text-sm">until the next war, {weekday(next)} at {clock(next)}</p>
      </CardContent>
    </Card>
  );
}

function MyDay({ day, now, start }: { day: ResourceDay; now: Date; start: string }) {
  const clan = useCurrentClan();
  const { data } = useMyResources(clan.id);
  if (!data) return null;
  const score = data.updatedAt
    ? scoreMember(data.data, {
        day,
        clanTech: clan.tech,
        hoursUntilSpend: hoursBetween(now, dayWindow(start, day).endsAt),
        hoursSinceUpdate: hoursBetween(new Date(data.updatedAt), now),
      })
    : null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">What you could add</CardTitle>
        <CardDescription>{score ? `From your numbers, saved ${ago(data.updatedAt, +now)}` : "Fill in what you have saved to see this."}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-5">
        {score && (
          <>
            <p className="score text-5xl font-bold">{compact(score.total)}</p>
            <ul className="space-y-2 text-sm">
              {score.lines.slice(0, 4).map((line) => (
                <li key={line.task} className="flex justify-between gap-4">
                  <span className="text-muted-foreground min-w-0">{line.task}</span>
                  <span className="shrink-0 tabular-nums">{full(line.points)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <Button asChild variant={score ? "outline" : "default"} className="mt-auto self-start">
          <Link to={`/c/${clan.id}/resources`}>{score ? "Update my resources" : "Add my resources"} <ArrowRight /></Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function CallCard({ plan, memberId, now }: { plan: Plan; memberId: string; now: Date }) {
  const call = plan.callUps.find((c) => c.memberId === memberId)!;
  const at = new Date(plan.spendAt);
  return (
    <Card data-guide="orders" className="border-primary/50 bg-primary/8 mt-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg"><Crosshair className="text-primary size-5" /> You're in the Day {plan.day} snipe</CardTitle>
        <CardDescription className="text-foreground/80">Hold everything below until {weekday(at)} at {clock(at)}, in {countdown(at, now)}.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="grid gap-x-8 gap-y-2.5 sm:grid-cols-2">
          {call.tasks.map((t) => (
            <li key={t.task} className="flex items-start gap-2.5 text-sm">
              <Check className="text-primary mt-0.5 size-4 shrink-0" />
              <span className="min-w-0 flex-1">{t.task}</span>
              <span className="text-muted-foreground shrink-0 tabular-nums">{full(t.points)}</span>
            </li>
          ))}
        </ul>
        {plan.note && <p className="border-t pt-4 text-sm whitespace-pre-line">{plan.note}</p>}
      </CardContent>
    </Card>
  );
}

function ScoreDialog({ war, today, clanId }: { war: War; today: WarDay; clanId: string }) {
  const [open, setOpen] = useState(false);
  const [opponent, setOpponent] = useState("");
  const [days, setDays] = useState<War["days"]>({});
  const send = useSend({ done: "Scores saved", onDone: () => setOpen(false) });
  const set = (day: WarDay, side: keyof DayScore, value: number) => setDays((d) => ({ ...d, [day]: { ...(d[day] ?? NO_SCORE), [side]: value } }));
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setOpponent(war.opponent);
          setDays(war.days);
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild><Button variant="outline" data-guide="scores"><PencilLine /> Update scores</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>War scores</DialogTitle>
          <DialogDescription>Copy both clans' points from the game. You can type 1.2m or 350k.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            send.mutate({ path: `/clans/${clanId}/wars/${war.start}`, method: "PUT", json: { opponent, days } });
          }}
        >
          <Field label="Rival clan">{(id) => <Input id={id} value={opponent} maxLength={40} onChange={(e) => setOpponent(e.target.value)} />}</Field>
          <div className="grid grid-cols-[3.5rem_1fr_1fr] items-center gap-x-3 gap-y-2.5 text-sm">
            <span />
            <span className="text-ours font-medium">Us</span>
            <span className="text-theirs font-medium">Them</span>
            {WAR_DAYS.filter((d) => d <= today).map((day) => (
              <div key={day} className="contents">
                <span className={day === today ? "font-medium" : "text-muted-foreground"}>Day {day}</span>
                <NumberInput aria-label={`Our points on day ${day}`} max={1e12} value={days[day]?.ours ?? 0} onChange={(v) => set(day, "ours", v)} />
                <NumberInput aria-label={`Their points on day ${day}`} max={1e12} value={days[day]?.theirs ?? 0} onChange={(v) => set(day, "theirs", v)} />
              </div>
            ))}
          </div>
          <DialogFooter><Button type="submit" disabled={send.isPending}>Save scores</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
