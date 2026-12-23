import { Check, X } from "lucide-react";
import type { War } from "@shared/api";
import { dayMiddle } from "@shared/war/calendar";
import { VICTORY_POINTS, WAR_DAYS, type WarDay } from "@shared/war/data";
import { DAY_FOCUS, dayState } from "@/lib/war";
import { cn, compact, weekday } from "@/lib/utils";

const TONE = {
  won: "bg-ours text-background border-transparent",
  lost: "bg-theirs text-background border-transparent",
  open: "border-primary bg-primary/12 text-foreground",
  next: "bg-muted/60 text-muted-foreground border-transparent",
  unknown: "bg-muted/60 text-muted-foreground border-dashed border-foreground/25",
};
const WORD = { won: "Won", lost: "Lost", open: "Today", next: "", unknown: "No score" };

/**
 * The whole war on one line. Each day is as wide as the victory points it is
 * worth, so Day 6 visibly weighs as much as two others.
 */
export function WarTrack({ war, now }: { war: War; now: Date }) {
  return (
    <ol className="grid gap-1.5" style={{ gridTemplateColumns: WAR_DAYS.map((d) => `minmax(0, ${VICTORY_POINTS[d]}fr)`).join(" ") }}>
      {WAR_DAYS.map((day) => {
        const state = dayState(war, day, now);
        // A one-point day is too thin for its word on a phone.
        const narrow = VICTORY_POINTS[day] === 1 && (state === "won" || state === "lost");
        return (
          <li key={day} className="min-w-0">
            <div className={cn("flex h-14 flex-col justify-between rounded-md border px-1.5 py-1.5 sm:h-16 sm:px-2.5", VICTORY_POINTS[day] === 1 && "px-1", TONE[state])}>
              <span className="score text-lg sm:text-xl">{VICTORY_POINTS[day]}</span>
              {narrow ? (
                <>
                  {state === "won" ? <Check className="size-3 sm:hidden" /> : <X className="size-3 sm:hidden" />}
                  <span className="sr-only text-xs leading-none font-medium sm:not-sr-only">{WORD[state]}</span>
                </>
              ) : (
                <span className="truncate text-[0.65rem] leading-none font-medium sm:text-xs">{WORD[state] || weekday(dayMiddle(war.start, day), "short")}</span>
              )}
            </div>
            <DayNote war={war} day={day} />
          </li>
        );
      })}
    </ol>
  );
}

function DayNote({ war, day }: { war: War; day: WarDay }) {
  const score = war.days[day];
  return (
    <div className="mt-2 hidden pl-0.5 sm:block">
      <p className="text-xs font-medium">Day {day}</p>
      <p className="text-muted-foreground mt-0.5 text-xs text-pretty">
        {score && (score.ours > 0 || score.theirs > 0) ? `${compact(score.ours)} to ${compact(score.theirs)}` : day === 1 ? "Keys, skills" : DAY_FOCUS[day]}
      </p>
    </div>
  );
}
