import "./lib/zod-setup";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { addSampleClan, SAMPLE_PEOPLE, type SampleCall } from "@shared/sample";
import { warStart } from "@shared/war/calendar";
import { createApp } from "../../server/app";
import { memoryGameStore } from "../../server/game/gameStore";
import { createLookup } from "../../server/game/lookup";
import { SAMPLE_CLAN, SAMPLE_RIVAL, sampleConnector } from "../../server/game/sample";
import { memoryStore } from "../../server/memoryStore";
import { App } from "./App";
import { runtime } from "./lib/api";
import { cn } from "./lib/utils";
import "./styles.css";

/**
 * The real pages and the real server rules, with an invented clan kept in this
 * page's memory. Nothing is saved: closing the page puts everything back.
 */
let clock: Date | null = null;
let current = "leader";
const store = memoryStore(() => clock ?? new Date());
// An invented clan answers in place of forgemaster.pro.
const lookup = createLookup({ store: memoryGameStore(() => new Date(), store.gameTies), connector: sampleConnector([...SAMPLE_PEOPLE.map((p) => p.name), "Quill", "Orrin"], 250) });
lookup.start();
/** Filled in when the demo is built, from outside this repository. */
declare const __PICTURES__: Record<string, string>;
runtime.pictureUrl = (name) => __PICTURES__[name]!;
const server = createApp({
  store,
  lookup,
  pictures: new Map(Object.keys(__PICTURES__).map((name) => [name, { type: "image/png", bytes: new Uint8Array() }])),
  now: () => clock ?? new Date(),
  getUser: async (request) => {
    const id = request.headers.get("x-demo-user") ?? current;
    const person = SAMPLE_PEOPLE.find((p) => p.user === id);
    return { id, name: person?.name ?? id, email: "demo" };
  },
});
const call: SampleCall = async (user, method, path, json) => {
  const response = await server.request(`/api${path}`, {
    method,
    headers: { "x-demo-user": user, ...(json !== undefined && { "content-type": "application/json" }) },
    body: json === undefined ? undefined : JSON.stringify(json),
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status}`);
  return response.json();
};
runtime.demo = true;
runtime.request = async (path, init) => server.request(`/api${path}`, init);

const VIEWS = [
  { user: "owner", label: "Owner" },
  { user: "leader", label: "Leader" },
  { user: "member", label: "Member" },
];

function Demo({ clanId }: { clanId: string }) {
  const [user, setUser] = useState(current);
  return (
    <div className="[--banner:2.75rem]">
      <div className="bg-primary text-primary-foreground z-40 flex flex-wrap lg:sticky lg:top-0 lg:h-11 items-center justify-center gap-x-4 gap-y-2 px-4 py-2 text-sm">
        <span>Demo with an invented clan. Nothing is saved.</span>
        <span className="flex items-center gap-1" role="radiogroup" aria-label="See it as">
          <span className="mr-1 font-medium">See it as</span>
          {VIEWS.map((v) => (
            <button
              key={v.user}
              type="button"
              role="radio"
              aria-checked={v.user === user}
              className={cn("rounded-full px-3 py-1 font-medium", v.user === user ? "bg-primary-foreground text-primary" : "hover:bg-primary-foreground/15")}
              onClick={() => {
                current = v.user;
                setUser(v.user);
              }}
            >
              {v.label}
            </button>
          ))}
        </span>
      </div>
      {/* A new person starts from the first page with nothing carried over. */}
      <MemoryRouter key={user} initialEntries={[`/c/${clanId}`]}>
        <App />
      </MemoryRouter>
    </div>
  );
}

const clanId = await addSampleClan(call, new Date(), (at) => (clock = at));
clock = null;
await call("leader", "PUT", `/clans/${clanId}/game`, { id: SAMPLE_CLAN });
await call("leader", "PUT", `/clans/${clanId}/wars/${warStart(new Date())}/battle`, { id: SAMPLE_RIVAL });
createRoot(document.getElementById("root")!).render(<Demo clanId={clanId} />);
