import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { BattleView, ClanDetail, GameClanView, GamePlayerView, Invite, Me, MemberResources, Plan, War } from "@shared/api";

/** The demo swaps these for an in-page copy of the server. */
export const runtime = {
  demo: false,
  request: (path: string, init: RequestInit): Promise<Response> => fetch(`/api${path}`, init),
  pictureUrl: (name: string) => `/api/pictures/${name}`,
};

export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, method = "GET", json?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await runtime.request(path, {
      method,
      headers: json === undefined ? undefined : { "content-type": "application/json" },
      body: json === undefined ? undefined : JSON.stringify(json),
    });
  } catch {
    throw new RequestError(0, "Can't reach the server. Check your connection and try again.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new RequestError(response.status, data?.error ?? "Something went wrong. Try again.");
  return data as T;
}

export const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/me") });
/** Names of the pictures this site has. They change only when the server starts with new ones. */
export const usePictures = () => useQuery({ queryKey: ["pictures"], queryFn: () => api<string[]>("/pictures"), staleTime: 600_000 });
const clanKey = (clanId: string, ...rest: string[]) => ["clan", clanId, ...rest];
export const useClan = (clanId: string) => useQuery({ queryKey: clanKey(clanId), queryFn: () => api<ClanDetail>(`/clans/${clanId}`) });
export const useMyResources = (clanId: string) =>
  useQuery({ queryKey: clanKey(clanId, "mine"), queryFn: () => api<MemberResources>(`/clans/${clanId}/resources/me`) });
export const useAllResources = (clanId: string, enabled: boolean) =>
  useQuery({ queryKey: clanKey(clanId, "resources"), queryFn: () => api<MemberResources[]>(`/clans/${clanId}/resources`), enabled, refetchInterval: 60_000 });
/** Asks again often while something is being read, and now and then otherwise. */
const pace = (query: { state: { data?: { on: boolean; updating: boolean; stuck: boolean; buildsLeft?: number } } }) => {
  const data = query.state.data;
  return !data?.on ? (false as const) : (data.updating || data.buildsLeft) && !data.stuck ? 3_000 : 60_000;
};
export const useGameClan = (clanId: string, enabled: boolean) =>
  useQuery({ queryKey: clanKey(clanId, "game"), queryFn: () => api<GameClanView>(`/clans/${clanId}/game`), enabled, refetchInterval: pace });
export const useGamePlayer = (clanId: string, memberId: string) =>
  useQuery({ queryKey: clanKey(clanId, "game", memberId), queryFn: () => api<GamePlayerView>(`/clans/${clanId}/game/members/${memberId}`), refetchInterval: pace });
export const useWar = (clanId: string, start: string) =>
  useQuery({ queryKey: clanKey(clanId, "war", start), queryFn: () => api<War>(`/clans/${clanId}/wars/${start}`), refetchInterval: 60_000 });
export const useBattle = (clanId: string, start: string) =>
  useQuery({ queryKey: clanKey(clanId, "battle", start), queryFn: () => api<BattleView>(`/clans/${clanId}/wars/${start}/battle`), refetchInterval: pace });
export const usePlans = (clanId: string, start: string) =>
  useQuery({ queryKey: clanKey(clanId, "plans", start), queryFn: () => api<Plan[]>(`/clans/${clanId}/wars/${start}/plans`), refetchInterval: 60_000 });
export const useInvites = (clanId: string) =>
  useQuery({ queryKey: clanKey(clanId, "invites"), queryFn: () => api<Invite[]>(`/clans/${clanId}/invites`) });

/** Sends a change, then refreshes what's on screen. Errors show as a message. */
export function useSend<T = unknown>(options: { done?: string; onDone?: (data: T) => void } = {}) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ path, method = "POST", json }: { path: string; method?: string; json?: unknown }) => api<T>(path, method, json),
    onSuccess: async (data) => {
      if (options.done) toast.success(options.done);
      options.onDone?.(data);
      await client.invalidateQueries();
    },
    onError: (error) => toast.error(error.message),
  });
}
