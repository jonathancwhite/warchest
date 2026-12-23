import type { SnipeResult } from "@shared/war/engine";
import { cn, compact, full } from "@/lib/utils";

export function Verdict({ result, people }: { result: SnipeResult; people: number }) {
  const { verdict, needed, margin, potential } = result;
  const everyoneCovers = potential >= needed;
  const title =
    verdict === "ahead" ? "You're already in front" : verdict === "covered" ? "Yes, you can take this day" : everyoneCovers ? "Not with this group" : "Not enough yet";
  const text =
    verdict === "ahead"
      ? "Your score beats theirs with the margin you set. Nobody has to spend."
      : verdict === "covered"
        ? `${people} ${people === 1 ? "member covers" : "members cover"} the ${full(needed)} you need, with ${full(margin)} to spare.`
        : everyoneCovers
          ? `This group is ${full(-margin)} short, but the whole clan has enough. Add more people.`
          : `Everyone together can add ${full(potential)}. You need ${full(needed)}, so you're ${full(needed - potential)} short.`;
  return (
    <div role="status">
      <h2 className={cn("text-2xl font-semibold tracking-tight sm:text-3xl", verdict === "short" ? "text-theirs" : "text-ours")}>{title}</h2>
      <p className="mt-2 max-w-prose text-pretty">{text}</p>
    </div>
  );
}

export function ScoreLine({ ours, theirs, reserve, result }: { ours: number; theirs: number; reserve: number; result: SnipeResult }) {
  const rest = Math.max(0, result.potential - result.selectedTotal);
  const target = ours + result.needed;
  const scale = Math.max(ours + result.potential, theirs + reserve, target, 1) * 1.02;
  const w = (n: number) => `${(n / scale) * 100}%`;
  return (
    <div className="space-y-3">
      <div className="relative">
        <Bar label="Us" total={ours + result.selectedTotal} className="text-ours">
          <span className="bg-current" style={{ width: w(ours) }} />
          <span className="hatched transition-[width] duration-500" style={{ width: w(result.selectedTotal) }} />
          <span className="bg-current/12" style={{ width: w(rest) }} />
        </Bar>
        <Bar label="Them" total={theirs + reserve} className="text-theirs mt-2.5">
          <span className="bg-current" style={{ width: w(theirs) }} />
          <span className="hatched" style={{ width: w(reserve) }} />
        </Bar>
        <div className="pointer-events-none absolute inset-y-0 right-[4.25rem] left-12">
          <span className="border-foreground absolute -inset-y-1.5 border-l-2 border-dashed" style={{ left: w(target) }} />
        </div>
      </div>
      <ul className="text-muted-foreground flex flex-wrap gap-x-5 gap-y-1.5 text-xs">
        <Key className="text-ours bg-current">On the board</Key>
        <Key className="text-ours hatched">This group adds</Key>
        <Key className="text-ours bg-current/15">Rest of the clan</Key>
        <li className="flex items-center gap-2"><span className="border-foreground h-3 border-l-2 border-dashed" /> Needed: {full(target)}</li>
      </ul>
    </div>
  );
}
function Bar({ label, total, className, children }: { label: string; total: number; className: string; children: React.ReactNode }) {
  return (
    <div className={cn("grid grid-cols-[3rem_1fr_4.25rem] items-center", className)}>
      <span className="text-foreground text-sm font-medium">{label}</span>
      <span className="bg-muted flex h-8 overflow-hidden rounded-md">{children}</span>
      <span className="score text-right text-xl">{compact(total)}</span>
    </div>
  );
}
const Key = ({ className, children }: { className: string; children: React.ReactNode }) => (
  <li className="flex items-center gap-2"><span className={cn("size-3 rounded-[3px]", className)} /> {children}</li>
);
