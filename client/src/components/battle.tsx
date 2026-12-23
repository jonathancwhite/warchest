import { ChevronDown, RefreshCw, Swords, Unlink } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import type { BattleSide, BattleView } from "@shared/api";
import { dayWindow } from "@shared/war/calendar";
import type { BrawlOdds } from "@shared/war/brawl";
import { Field } from "@/components/bits";
import { Busy, Source, STUCK } from "@/components/game";
import { useCurrentClan } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { useBattle, useSend } from "@/lib/api";
import { useNow } from "@/lib/time";
import { ago, clock, cn, compact, full, weekday } from "@/lib/utils";

/** Fights that end level count half for each side. */
const chance = (odds: BrawlOdds) => odds.win + (1 - odds.win - odds.lose) / 2;
/** An estimate never says it's certain. */
const percent = (p: number) => (p > 0.95 ? "Over 95%" : p < 0.05 ? "Under 5%" : `${Math.round(p * 100)}%`);
const verdict = (p: number) => (p >= 0.9 ? "You should win the brawl" : p >= 0.65 ? "You're favored in the brawl" : p > 0.35 ? "Too close to call" : p > 0.1 ? "They're favored in the brawl" : "They should win the brawl");

/** On the war page: the clan faced this war, and how the Day 6 brawl against them would go. */
export function BattleCard({ start }: { start: string }) {
  const clan = useCurrentClan();
  const { data } = useBattle(clan.id, start);
  const refresh = useSend<BattleView>({ onDone: (view) => { if (!view.updating) toast("This is the newest forgemaster.pro has."); } });
  const send = useSend();
  if (!data?.on || (!data.id && !clan.leads)) return null;
  const path = `/clans/${clan.id}/wars/${start}/battle`;
  const at = new Date(+dayWindow(start, 6).startsAt + 12 * 3_600_000);
  const { ours, theirs, odds } = data;
  const ready = ours && theirs && odds;
  return (
    <Card className="mt-6 gap-5">
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5 text-lg"><Swords className="text-muted-foreground size-5" /> Clan battle{theirs && ` against ${theirs.name}`}</CardTitle>
        <CardDescription>The all-out brawl, {weekday(at)} at {clock(at)} your time. It's worth 1,000 war points on the day that gives 4 victory points.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {!data.id ? (
          <LinkOpponent path={path} />
        ) : (
          <>
            {data.missing === "theirs" && <p className="text-sm">forgemaster.pro has no lineup for the clan at this link. Check the link, or try again later.</p>}
            {data.missing === "ours" && <p className="text-sm">forgemaster.pro has no lineup for your own clan yet.</p>}
            {data.needsOurs && <p className="text-sm text-pretty">{clan.leads ? <>Link your own clan too, on <Link className="underline underline-offset-4" to={`/c/${clan.id}/members`}>Members</Link>, and the two can be compared.</> : "Your leaders still have to link your own clan."}</p>}
            {!ready && data.updating && (data.stuck ? <p className="text-sm" role="status">{STUCK}</p> : <p className="text-muted-foreground text-sm"><Busy>Loading both clans from forgemaster.pro</Busy></p>)}
            {ready && <Outcome ours={ours} theirs={theirs} odds={odds} />}
            {clan.leads && (
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" disabled={data.updating || refresh.isPending} onClick={() => refresh.mutate({ path: `${path}/refresh` })}><RefreshCw /> Refresh</Button>
                <Button type="button" size="sm" variant="ghost" className="text-muted-foreground" disabled={send.isPending} onClick={() => send.mutate({ path, method: "PUT", json: { id: null } })}><Unlink /> Unlink this clan</Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function LinkOpponent({ path }: { path: string }) {
  const [link, setLink] = useState("");
  const send = useSend({ done: "Looking up their clan" });
  return (
    <form className="max-w-xl" onSubmit={(e) => { e.preventDefault(); send.mutate({ path, method: "PUT", json: { id: link } }); }}>
      <Field label="Link to the clan you're facing, on forgemaster.pro" hint={<>Find them on <a href="https://forgemaster.pro/live/find-clan.html" target="_blank" rel="noreferrer" className="underline underline-offset-4">forgemaster.pro</a>, open their page, and copy the address. It's kept for this war only.</>}>
        {(field) => (
          <div className="flex gap-2">
            <Input id={field} inputMode="url" autoComplete="off" autoCapitalize="off" spellCheck={false} value={link} onChange={(e) => setLink(e.target.value)} />
            <Button type="submit" variant="secondary" disabled={!link.trim() || send.isPending}>Predict it</Button>
          </div>
        )}
      </Field>
    </form>
  );
}

function Outcome({ ours, theirs, odds }: { ours: BattleSide; theirs: BattleSide; odds: BrawlOdds }) {
  const p = chance(odds);
  const level = (side: BattleSide, key: "damage" | "health") => (side.war ? `+${full(side.war[key] * 100)}%` : "Unknown");
  const strongest = ({ strongest: s }: BattleSide) => <>{compact(s.power)}{s.name && <span className="text-muted-foreground block truncate text-xs font-normal">{s.name}</span>}</>;
  const rows: [string, React.ReactNode, React.ReactNode][] = [
    ["Members", ours.members, theirs.members],
    ["Total power", compact(ours.power), compact(theirs.power)],
    ["Strongest player", strongest(ours), strongest(theirs)],
    ["Clan War Damage", level(ours, "damage"), level(theirs, "damage")],
    ["Clan War Health", level(ours, "health"), level(theirs, "health")],
    ["Left standing, on average", Math.round(odds.left[0]), Math.round(odds.left[1])],
  ];
  return (
    <>
      <div role="status">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <h2 className={cn("text-2xl font-semibold tracking-tight sm:text-3xl", p >= 0.65 ? "text-ours" : p <= 0.35 && "text-theirs")}>{verdict(p)}</h2>
          <p className="text-sm"><span className="score text-3xl">{percent(p)}</span> <span className="text-muted-foreground">chance of winning, estimated</span></p>
        </div>
        <div className="bg-theirs mt-4 h-3 overflow-hidden rounded-full" aria-hidden="true"><div className="bg-ours border-background h-full border-r-2" style={{ width: `${Math.min(97, Math.max(3, p * 100))}%` }} /></div>
      </div>
      <table className="w-full table-fixed text-sm">
        <thead><tr><th className="w-[38%]"><span className="sr-only">What</span></th><th className="text-ours truncate pb-2 text-right font-medium">{ours.name}</th><th className="text-theirs truncate pb-2 pl-3 text-right font-medium">{theirs.name}</th></tr></thead>
        <tbody>
          {rows.map(([what, a, b]) => (
            <tr key={what} className="border-t align-top">
              <th scope="row" className="text-muted-foreground py-2.5 text-left font-normal">{what}</th>
              <td className="py-2.5 text-right font-medium tabular-nums">{a}</td>
              <td className="py-2.5 pl-3 text-right font-medium tabular-nums">{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Basis ours={ours} theirs={theirs} />
    </>
  );
}

function Basis({ ours, theirs }: { ours: BattleSide; theirs: BattleSide }) {
  const now = +useNow();
  const age = (side: BattleSide) => `${side.name}'s builds are from ${side.asOf ? ago(side.asOf, now) : "an unknown time"}${side.techAsOf ? ` and its war tech from ${ago(side.techAsOf, now)}` : ""}.`;
  const unseen = ours.unseen + theirs.unseen;
  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted-foreground text-xs text-pretty">From <Source />. {age(ours)} {age(theirs)}</p>
      <Collapsible>
        <CollapsibleTrigger className="group flex items-center gap-1.5 font-medium"><ChevronDown className="size-4 transition-transform group-data-[state=open]:rotate-180" /> What this estimate rests on</CollapsibleTrigger>
        <CollapsibleContent>
          <ul className="text-muted-foreground mt-3 list-disc space-y-2 pl-5 text-pretty">
            <li>We play the brawl out 200 times with every member's damage, health, weapon type and bonuses, and count who wins.</li>
            <li>Clan tech counts for both clans. Clan War Damage and Health are added on top, because the power you see in the game leaves them out. The rest of clan tech is already in each player's numbers, so it isn't added again.</li>
            {(!ours.war || !theirs.war) && <li>The war tech of one clan isn't known, so both are treated as equal in it.</li>}
            {unseen > 0 && <li>{unseen} {unseen === 1 ? "member's build isn't" : "members' builds aren't"} known. They fight by their power alone.</li>}
            <li>The game doesn't publish where players stand or whom they attack, so that part is our guess. Skills aren't counted, and we assume everyone in both clans takes part.</li>
            <li>It covers the brawl only. Ticket attacks score up to 50 points for each rival beaten, so 20 or more extra wins there can outweigh the brawl's 1,000.</li>
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
