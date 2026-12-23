import { ChevronsUpDown, Crosshair, LogOut, Moon, PackageOpen, Plus, Settings2, Sun, Swords, Users } from "lucide-react";
import { createContext, useContext, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, useParams } from "react-router";
import { isLeader, type ClanDetail } from "@shared/api";
import { Loading, Logo, Problem } from "@/components/bits";
import { Guides } from "@/components/guide";
import { AskServer } from "@/components/server";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useClan, useMe } from "@/lib/api";
import { guideFor } from "@/lib/guides";
import { signOut } from "@/lib/session";
import { cn } from "@/lib/utils";

const ClanContext = createContext<ClanDetail | null>(null);
/** The clan on screen. Only for pages inside the shell. */
export function useCurrentClan(): ClanDetail & { leads: boolean } {
  const clan = useContext(ClanContext)!;
  return { ...clan, leads: isLeader(clan.role) };
}

const PAGES = [
  { to: "", label: "War", icon: Swords, leaders: false },
  { to: "resources", label: "My resources", short: "Resources", icon: PackageOpen, leaders: false },
  { to: "snipe", label: "Snipe planning", short: "Snipe", icon: Crosshair, leaders: true },
  { to: "members", label: "Members", icon: Users, leaders: false },
  { to: "clan", label: "Clan", icon: Settings2, leaders: false },
];

export function ThemeButton() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const Icon = dark ? Sun : Moon;
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={dark ? "Use light colors" : "Use dark colors"}
      onClick={() => {
        document.documentElement.classList.toggle("dark", !dark);
        setDark(!dark);
        try {
          localStorage.setItem("theme", dark ? "light" : "dark");
        } catch {
          // Private windows can refuse storage. The choice still holds until the page closes.
        }
      }}
    >
      <Icon />
    </Button>
  );
}

function ClanMenu({ clan }: { clan: ClanDetail }) {
  const { data: me } = useMe();
  const navigate = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="hover:bg-accent focus-visible:ring-ring/50 flex min-w-0 items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm outline-none focus-visible:ring-[3px] lg:w-full lg:border">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{clan.name}</span>
          {clan.server !== null && <span className="text-muted-foreground block truncate text-xs">Server {clan.server}</span>}
        </span>
        <ChevronsUpDown className="text-muted-foreground size-4 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel className="text-muted-foreground truncate text-xs font-normal">{me?.user?.email}</DropdownMenuLabel>
        {me?.clans.filter((c) => c.id !== clan.id).map((c) => (
          <DropdownMenuItem key={c.id} onSelect={() => navigate(`/c/${c.id}`)}>
            <span className="truncate">{c.name}</span>
            {c.server !== null && <span className="text-muted-foreground ml-auto shrink-0 text-xs">Server {c.server}</span>}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem onSelect={() => navigate("/clans")}>
          <Plus /> New or other clan
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Shell() {
  const { clanId = "" } = useParams();
  const { pathname } = useLocation();
  const { data: clan, error, refetch } = useClan(clanId);
  if (error && !clan) return <Problem message={error.message} retry={() => void refetch()} />;
  if (!clan) return <Loading />;
  const pages = PAGES.filter((page) => !page.leaders || isLeader(clan.role));
  const link = (to: string) => `/c/${clanId}${to && `/${to}`}`;

  return (
    <ClanContext value={clan}>
      <div className="lg:grid lg:min-h-dvh lg:grid-cols-[15.5rem_1fr]">
        <aside className="sticky top-(--banner,0px) hidden h-[calc(100dvh-var(--banner,0px))] flex-col gap-6 border-r px-4 py-5 lg:flex">
          <div className="flex items-center justify-between pl-2.5">
            <Link to={link("")}><Logo /></Link>
            <ThemeButton />
          </div>
          <ClanMenu clan={clan} />
          <nav className="flex flex-col gap-1" aria-label="Clan pages">
            {pages.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={link(to)}
                end
                data-guide={`nav-${to || "war"}`}
                className={({ isActive }) =>
                  cn(
                    "focus-visible:ring-ring/50 flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium outline-none focus-visible:ring-[3px]",
                    isActive ? "bg-accent text-foreground [&_svg]:text-primary" : "text-muted-foreground hover:text-foreground hover:bg-accent/50",
                  )
                }
              >
                <Icon className="size-4.5" /> {label}
              </NavLink>
            ))}
          </nav>
          <p className="text-muted-foreground mt-auto px-2.5 text-xs text-pretty">Made by fans. Not affiliated with Lessmore or Forge Master. Game pictures belong to Lessmore.</p>
        </aside>

        <header data-guide-bar="top" className="bg-background/85 sticky top-0 z-30 flex items-center justify-between gap-2 border-b px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur-md lg:hidden">
          <ClanMenu clan={clan} />
          <ThemeButton />
        </header>

        <main className="mx-auto w-full max-w-6xl min-w-0 px-4 pt-6 pb-28 sm:px-6 lg:px-10 lg:pt-9 lg:pb-16">
          <AskServer key={clan.id} />
          <Guides key={clan.id} guide={guideFor(pathname.split("/").slice(3).filter(Boolean).join("/"), isLeader(clan.role))} role={clan.role}><Outlet /></Guides>
        </main>

        <nav
          aria-label="Clan pages"
          data-guide-bar="bottom"
          className="bg-background/90 fixed inset-x-0 bottom-0 z-30 flex border-t px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
        >
          {pages.map(({ to, label, short, icon: Icon }) => (
            <NavLink
              key={to}
              to={link(to)}
              end
              data-guide={`nav-${to || "war"}`}
              className={({ isActive }) =>
                cn("flex min-w-0 flex-1 flex-col items-center gap-1 py-2.5 text-[0.7rem] font-medium", isActive ? "text-primary" : "text-muted-foreground")
              }
            >
              <Icon className="size-5" />
              <span className="max-w-full truncate">{short ?? label}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </ClanContext>
  );
}
