# Clans and players from forgemaster.pro

Warchest can show a clan's roster and its members' builds next to what members save. They come from
[forgemaster.pro](https://forgemaster.pro), with its permission: no key, at most **50 reads a minute**. Warchest never talks to the
game's own servers. Every page answers from saved copies, and one line for the whole site does the reading.

Without `GAME_CLAN_URL` and `GAME_PLAYER_URL` all of it is off and hidden. Both are addresses with `{key}` where a record's
key goes. `GAME_LINEUP_URL` is a third, for the [clan battle prediction](clan-battle.md), which is hidden without it.
They aren't in this repository.

## How a clan is tied

A leader pastes the address of the clan's page on forgemaster.pro. Its key names the clan's record, and the record lists the
players with a key each, so a member picks their name from the roster, or a leader matches everyone with the same name at once.

## How it stays under 50

- Every read is one request and one row in Postgres, counted under a lock, so all copies of the server share one count. Tries that fail count too.
- Reads go out one by one, 1.5 seconds apart, because the source turns away a handful at once. At most 45 in any 65 seconds. Upkeep that nobody is waiting for stops at 30.
- A failure holds back every read: 15 seconds, doubling up to half an hour. If the source says how long to wait, we wait that long.
- If the source turns us away or shows a page instead of a record, reading stops for six hours at a time and the log says so.
- Asking for the same thing twice makes one entry in the line. A person who is waiting goes ahead of upkeep.
- Only clans tied here are read, and only builds of players tied to a member here. The clan a clan faces is read as one lineup, for that war only.

## How fresh it is

The source makes new records every few hours, so a record of theirs that is under 3 hours old is never read again. Past that:

| | Read again when someone looks and our copy is older than | "Refresh" | Upkeep |
|---|---|---|---|
| Roster (one read) | 1 hour | 10 minutes | every 3 hours |
| A build (one read) | 3 hours | 30 minutes | every 6 hours |
| A lineup for the clan battle (one read) | 1 hour | 10 minutes | every 3 hours |

A clan of 50 is 51 reads: a little over a minute the first time, then about 210 a day. Pages show both ages: when the source
updated its record, and when we copied it. We never ask the source to update a record early.
Upkeep covers clans opened in the last two days. Copies nobody is tied to are deleted, and lineups go
once the war they were for is over.

## Pictures

Eggs and skills can show the game's own pictures, which belong to Lessmore. The files aren't in this repository.
`GAME_PICTURES` says where each one is (`{"egg-epic": "https://..."}`, names from `PICTURES` in `shared/api.ts`). When the
server starts it copies any it doesn't have into Postgres, once, within the same limit, and serves its own copies after that.
Where one is missing the site shows a plain egg or star in the rarity's color. To get a new copy, delete its row in `pictures` and restart.

## What it never does

Numbers from the game never replace what a member saved. They show side by side, with a button to use them.
A player who hides on forgemaster.pro shows no build here, and the old copy goes with the next read.
What players have in stock isn't in this data, and of clan tech only the total and the two war nodes are, so members and screenshots still cover those.

`test/browser/game-service.ts` is a stand-in with an invented clan. Tests hold no real players.
