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

/** The whole war on one line, six blocks of the same width. The number is what the day is worth. */
export function WarTrack({ war, now }: { war: War; now: Date }) {
  return (
    <ol className="grid grid-cols-6 gap-1.5 sm:gap-2">
      {WAR_DAYS.map((day) => {
        const state = dayState(war, day, now);
        return (
          <li key={day} className="min-w-0" data-day={state}>
            <div className={cn("flex h-15 flex-col items-center justify-center gap-0.5 rounded-md border text-center sm:h-16 sm:items-start sm:justify-between sm:px-2.5 sm:py-1.5 sm:text-left", TONE[state])}>
              <span className="score text-xl">{VICTORY_POINTS[day]}</span>
              {/* Two lines high on a phone, where "No score" needs both. */}
              <span className="flex h-5 items-center text-[0.65rem] leading-[0.625rem] font-medium sm:h-auto sm:text-xs sm:leading-none">{WORD[state] || weekday(dayMiddle(war.start, day), "short")}</span>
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
        {score && (score.ours > 0 || score.theirs > 0) ? `${compact(score.ours)} to ${compact(score.theirs)}` : DAY_FOCUS[day]}
      </p>
    </div>
  );
}
