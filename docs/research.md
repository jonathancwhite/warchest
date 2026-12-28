# Forge Master clan war research

Read on Dec 23, 2026. Game version on the main source that day: 2.13.0.
Everything below is in our own words. Values live in code in `shared/war/data.ts`.

## Sources

| Source | What it gave | Date on it |
|---|---|---|
| forgemaster.pro (clans/war, clans/tech-tree, clans/war-rewards, clans, pets/eggs, pets/leveling, mounts/summoning, mounts/leveling, skills/summoning, skills/upgrades, tech, tech/power, tech/forge, tech/skills-pets, forge/upgrades, forge/age-odds, dungeons) | Main source. Points per action, days, costs, odds, tech bonuses | Game 2.12.1 to 2.13.0, updated daily |
| forge-master.fandom.com, Clan Wars page | Which resource scores on which day, tier points | Undated, matches the main source |
| War Resource Tracker, a player's Google Sheet by blacky703 (listed on forgemaster.pro) | Three members with totals per day: our worked example | Rows dated Oct 9, 2026 |
| Turmoil Resource Tracker on GitHub, PR 40 and PR 86 | Base points from the official Discord, clan tech adds up, how one clan uses "snipe" | Dec 2026 |
| 1vcian.me/ForgeMasterCalculator guide, deepwiki on 1vcian/fm | Older day list and points. Also: hatching and merging the same egg both score | Values older than Apr 2026 |
| clashiverse.com clan war guide | Older day list and points | Nov 19, 2025 |
| note.com player notes | Old tech points | Jan 2026 |

Could not read: four more Turmoil pull requests (the fetch service was at its limit for GitHub), and anything on Discord or Reddit.

## How a war works
- Starts Tuesday 00:00 UTC. The day changes at 00:00 UTC (6 PM Central in winter, 7 PM in summer).
- Day 1 is worth 1 victory point, Days 2 to 5 are worth 2 each, Day 6 is worth 4. 7 of 13 wins the war.
- The clan with more war points that day takes all of that day's victory points.
- Day 6 (Sunday) is fighting: 5 tickets each, up to 50 points per rival beaten, 1,000 for the brawl. Resources do not help. The brawl has [its own page](clan-battle.md).
- Day 7 (Monday) is for claiming rewards.
- Up to 50 members. Someone who joins mid-war cannot take part until the next one. Leaving mid-war takes that day's points away from the clan.

## What scores (base points, before clan tech)

| Action | Points | Days |
|---|---|---|
| Forge an item | 1 (Primitive to Early-Modern), 2 (Modern to Interstellar), 3 (Multiverse and up) | 1, 3, 5 |
| Dungeon key, any dungeon | 3,000 | 1, 4 |
| Summon a skill / upgrade a skill | 125 / 125 | 1, 3 |
| Coins on the forge, per 1,000 | 27 | 2, 4 |
| Gems on the forge, each | 50 | 2, 4 |
| Finish a tech upgrade, tier I to VI | 920 / 9,000 / 26,000 / 47,800 / 90,700 / 181,000 | 2, 5 |
| Summon a mount / merge a mount | 600 / 600 | 2, 4 |
| Hatch an egg, Common to Eternal | 400 / 1,600 / 3,200 / 6,400 / 12,800 / 25,600 / 33,000 / 45,000 / 65,000 | 3, 5 |
| Merge a pet or an egg | 1,250 | 3, 5 |

## Costs
- Mount: 50 winders, minus 1% per Mount Summon Cost level (max 30%). Members enter the price the game shows them. Extra Mount Chance +2% per level (max 50%).
- Skill: 40 tickets (sold in fives), minus 1% per Skill Summon Cost level (max 30%).
- Egg: 100 eggshells. Extra Egg Chance +2% per level (max 50%).
- Forge: 1 hammer an item. Free Forge Chance +1% per level (max 25%). What comes out depends on forge level.
- Forge upgrade: coins in steps, then a timer. Coins minus 1% per level (max 30%), timer speed +2% per level (max 60%). Skipping costs about 8.28 gems an hour left.
- Tech: vials and hours per tier and level, one at a time. Cost minus 2% per level (max 60%), research speed +4% per level (max 100%).
- Hatching: 30 min / 2h / 4h / 8h / 16h / 32h / 41h / 55h / 83h by rarity, 2 to 4 slots.
- Dungeon keys: 2 free a day in each of 4 dungeons, so 8. They do not stack past 2 each.

- Skill upgrade: 2 copies a level from level 1, 3 from 6, 4 from 11, 5 from 15, 6 from 22, 7 from 26, 8 from 30 to 100. The same for every rarity (forgemaster.pro, skills/upgrades). All nine prices on a player's Skills tab from Dec 23, 2026 match.

## Pets
- 170 fresh pets of its own rarity take a pet from level 1 to 100, for every rarity up to Infinite (forgemaster.pro, pets/leveling, Dec 28, 2026).
- The Upgrade window shows how many pets of each tier are selected, on a button for each tier, and their sum as "Selected". Pets that are equipped or locked can't be selected.
- Selecting a tier takes all of it, also past the top level. On a player's picture from Dec 28, 2026, a common pet needing 16,946 had pets worth 442,600 selected.
- Not seen yet: a tier that isn't selected, a tier above Epic, and whether a tier without pets has a button. The reader leaves such a tier empty and says so.

## Skills
- 18 skills, three for each rarity from Common to Mythic. The game's Skills tab and the Fandom wiki both say 18.
- forgemaster.pro lists 27. The other nine (Heroic, Infinite, Eternal) only drop after the third skill ascension.
- Names differ a little: Fandom writes "High Morale" and "Strafe", and calls the common "Arrows" Arrow Rain, which is also an epic. We use forgemaster.pro's names and the order the game shows.

## What that means for a snipe
- 50 winders are worth 1,200 points: 600 for the summon and 600 for merging that mount.
- 100 eggshells are worth 1,250 straight away by merging the egg. No wait.
- A finished egg is worth its hatch points plus 1,250 if the pet is then merged.
- Hatching pays about 800 points per slot per hour at every rarity, so it can't be rushed at the last minute. Eggs already finished in the slots are the ones that count.
- Vials need gems to count on the night: a tier V upgrade gives 90,700 points for roughly 680 gems of skips. That beats 50 points a gem on the forge at every tier.

## Clan tech
- Each action type has a node: +4% a level, 10 levels. Each war day has one too, same size.
- The two add up: both full is x1.8 (125 becomes 225). forgemaster.pro calls the adding up its own reading; Turmoil's figures from Discord agree.
- Past level 10, +1% a level for 1,000 tech points, probably only once the whole tree is full. UNCONFIRMED.
- The clan tree resets every 8 weeks, on a Monday.

## Where sources disagree
| Value | Newer (used) | Older |
|---|---|---|
| Which actions score on which day | forgemaster.pro and Fandom, as above | 1vcian guide, clashiverse: a different list for every day |
| Tech upgrade I to V | 920 / 9,000 / 26,000 / 47,800 / 90,700 | 300 / 7,500 / 20,000 / 35,000 / 62,000 |
| Dungeon key | 3,000 | 1,000 |
| Coins per 1,000 | 27 | 10, plus 10,000 for starting or finishing a forge upgrade |
| Hatching | 400 to 25,600 (Mythic) | 250 to 16,000 |
| Merging a pet | 1,250 flat | 50 to 3,200, or 250 to 16,000 |
| Mounts | 600 flat | 400 to 3,000 by rarity |
| Skills | 125 flat | 50 to 175 by rarity |
| Underworld item | 3 | 2 |
| Victory points | 1 / 2 / 2 / 2 / 2 / 4 | 1vcian guide: 1 / 2 / 3 / 4 / 5 / 2 |
| Clan size | 50 | clashiverse: 30 |

## Unconfirmed, a player could read these off the game
1. Whether an extra (free) mount also gives 600 summon points. The player sheet counts it, so we do.
2. Gems to skip a hatch. Not found, so the planner never assumes it.
3. Clan tech past level 10.
4. Whether a pet hatched that day can be merged that day for the extra 1,250. 1vcian's tool counts both.
5. Whether personal and clan egg timers add up (assumed) or multiply.

## "Snipe" as players use it
The player sheet has a "Can snipe" tick per member. Turmoil's tracker has "snipe days": members hold their resources unless a snipe is called and they join it. That is how this site uses it.
