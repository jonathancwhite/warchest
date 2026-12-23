# Predicting the clan battle

On Day 6 (Sunday) both clans meet in one all-out brawl. It's worth 1,000 war points on the day that gives 4 of the 13 victory
points. A leader links the clan they face on the War page, for that war only, and everyone in the clan sees an estimate.

## What it uses

One read a clan from forgemaster.pro (see [game-lookup.md](game-lookup.md)): every member's power, damage, health, weapon and
bonuses, plus the clan's levels of Clan War Damage and Clan War Health. `shared/war/brawl.ts` plays the fight out 200 times and
counts who wins. The same two records always give the same answer.

## Clan tech

- **Clan War Damage and Clan War Health** add 100% for each level, up to 100 levels, and only count in war fights. They are added on
  top of each member's damage and health, for both clans.
- Power doesn't include them, so nothing counts twice. Checked on 591 players: listed power is 24 times base damage plus 3 times
  base health, with gear and pets in and war tech out. One player was off.
- The rest of clan tech that matters in a fight (attack range, move speed) is already in each player's bonuses, so it isn't added.
- When one clan's levels aren't known, both count as equal in them, and the page says so.

## What is known about the fight

From forgemaster.pro's guides, read December 23, 2026: two minutes, everyone from both clans at once, melee fighters with 2.6 times
the health, a hit every 1.7 seconds before attack speed, melee reach 0.3 and ranged reach 7.

## What is guessed

Where players stand, how fast they walk, whom they attack and how long a swing takes to land aren't published. We chose values that
agree with forgemaster.pro's own fight viewer. Of 25 matchups between real clans both picked the same winner in 24, and the chance
differed by 9 points on average. Nine of the 25 weren't used to choose the values, and all nine agreed. The viewer is a model too, so this
shows agreement with it, not with the game.

Also not known, or left out:

- Whether every member really takes part. We assume so.
- Skills. The lineup has none.
- Who wins when time runs out. The side with more members left counts as the winner, and level is half a win each.
- Members whose build isn't known fight by their power alone, as melee fighters.
- Ticket attacks earlier that day, worth up to 50 points for each rival beaten. Twenty more wins than the other clan outweigh the brawl.
