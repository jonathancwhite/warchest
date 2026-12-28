import type { GuideKey, Role } from "@shared/api";

/**
 * What each page's guide says. `at` names the element it points to, by its data-guide.
 * Steps with `needs` are left out when that element isn't on the page. The rest still make sense without it.
 */
export interface GuideStep {
  at?: string;
  needs?: boolean;
  only?: Role;
  title: string;
  text: string;
}

export const GUIDES: Record<GuideKey, GuideStep[]> = {
  "war-leader": [
    { at: "track", title: "This is your war at a glance", text: "Each block is a war day, and its number is the victory points it gives. Seven of the 13 win the war." },
    { at: "nav-members", title: "Get your clan in", text: "On Members you invite people, add players who don't use the site, and link your clan on forgemaster.pro." },
    { at: "battle-link", needs: true, title: "Link the clan you're facing", text: "Paste their forgemaster.pro link to see your odds in Sunday's brawl. It's kept for this war only, so do it again each week." },
    { at: "battle", needs: true, title: "Check your odds in the brawl", text: "This compares both clans, with clan tech counted. Link a new rival here each week." },
    { at: "scores", title: "Update the scores each day", text: "Copy both clans' points from the game. Everyone sees who's ahead, and snipe planning starts from these numbers." },
    { at: "today", needs: true, title: "See what scores today", text: "What's worth spending on, and how long the day still runs. Your members see the same." },
    { at: "fight-day", needs: true, title: "Today is fight day", text: "Remind everyone to use their 5 tickets and be ready for the all-out brawl. Saved resources don't score today." },
    { at: "rewards", needs: true, title: "The war is over for this week", text: "Everyone claims their rewards in the game. This shows when the next war starts." },
    { at: "nav-snipe", title: "Plan a snipe", text: "See if your clan can take a day at the last minute, and pick who spends. Everyone you pick gets their orders here on War." },
  ],
  "war-member": [
    { at: "track", title: "This is your clan's war", text: "Each block is a war day, and its number is the victory points it gives. Seven of the 13 win the war." },
    { at: "today", needs: true, title: "See what scores today", text: "What's worth spending on, and how long the day still runs." },
    { at: "fight-day", needs: true, title: "Today is fight day", text: "Use your 5 tickets on rivals you can beat, and be ready for the all-out brawl. Saved resources don't score today." },
    { at: "rewards", needs: true, title: "The war is over for this week", text: "Claim your rewards in the game. This shows when the next war starts." },
    { at: "battle", needs: true, title: "Your odds in Sunday's brawl", text: "How your clan compares with the one you're facing, clan tech included." },
    { at: "orders", title: "Watch for your orders", text: "When a leader picks you for a snipe, a card on this page tells you what to spend and when." },
    { at: "nav-resources", title: "Keep your numbers up to date", text: "Leaders plan with what you save on My resources. A quick update each day is enough." },
  ],
  resources: [
    { at: "screenshots", title: "Start with screenshots", text: "Pick pictures of your main screen, Skills, Pets and Mounts. The site reads the numbers and you check them. Your pictures stay on your device." },
    { at: "screenshots", title: "Get your pets counted too", text: "In the game, open a pet, tap Upgrade, then tap every tier so each shows its number. Take the picture, then close that window. Pressing Upgrade again would merge them." },
    { at: "player", needs: true, title: "Match yourself to your player", text: "Your forge level and equipped skills can then come from forgemaster.pro." },
    { at: "skills", title: "Type in the rest", text: "Eggs and tech are typed by hand. Leave a box blank if you don't know, and enter 0 for none. 12.5k works too." },
    { at: "worth", title: "See what it's worth", text: "The war points you'd make by spending everything on each day. It changes as you type." },
    { at: "save", title: "Save, and your leaders see it", text: "Press Save once you've changed something. On a day when nothing did, press Nothing has changed, so they know it's current." },
  ],
  "fill-in": [
    { at: "screenshots", title: "You're filling this in for someone else", text: "Read their screenshots here, or type their numbers in below. It's saved with your name." },
    { at: "save", title: "Save when you're done", text: "Their numbers then count in snipe planning. If they join later under the same name, all of this becomes theirs." },
  ],
  snipe: [
    { at: "days", title: "Pick a day", text: "Each one shows what your clan could still score. Days that are over can't be picked." },
    { at: "points", title: "Enter both clans' points", text: "Take them from the game. Add a guess at what the rival is still saving, and a safety margin on top." },
    { at: "verdict", title: "Read the answer", text: "It says if you can take the day, who has to spend, and how much is left over." },
    { at: "hold", title: "Hold things back", text: "Turn a resource off to save it for another day. The answer changes right away." },
    { at: "spenders", title: "Choose who spends", text: "The site picks the fewest people who cover it. Tick or untick anyone, or tap a name to see what they'd spend." },
    { at: "call", title: "Call the snipe", text: "Everyone picked sees what to spend and when on their War page. Copy for Discord gives you the same orders to paste." },
  ],
  "members-leader": [
    { at: "invite", title: "Invite your clan", text: "Make a link and post it where only your clan can see it. Anyone who opens it can join, and it works for 7 days." },
    { at: "add", title: "Add people who aren't on the site", text: "Type their names and fill in for them. If they join later under the same name, their numbers are waiting." },
    { at: "game", needs: true, title: "Bring in your roster", text: "Link your clan's forgemaster.pro page for ranks, power and builds. Predicting the brawl needs this too." },
    { at: "list", title: "See what everyone has", text: "Tap a name for all their numbers. A question mark means they left it blank." },
    { at: "manage", title: "Manage a member", text: "The three dots next to a name let you fill in for them or remove them. The owner can also make someone a leader there." },
  ],
  "members-member": [
    { at: "list", title: "Everyone in your clan", text: "The badges show who owns the clan and who leads it. Only leaders can see what each person has saved." },
  ],
  "clan-leader": [
    { at: "tech", title: "Enter your clan tech", text: "Copy the levels from the clan tech tree in the game. Every point total on this site uses them." },
    { at: "name", title: "Your name", text: "Use the name you have in the game, so people know who you are." },
    { at: "details", title: "Clan details", text: "Set your game server here. The owner can also change the clan's name and tag." },
    { at: "transfer", only: "owner", title: "Hand the clan over", text: "You can make another member the owner. You stay on as a leader." },
  ],
  "clan-member": [
    { at: "tech", title: "Your clan's tech", text: "Your leaders keep these levels up to date. They raise the war points everyone makes." },
    { at: "name", title: "Your name", text: "Use the name you have in the game, so your leaders know who you are." },
  ],
};

/** The last step of someone's very first guide. */
export const REPLAY_STEP: GuideStep = { at: "guide", title: "See this again any time", text: "Every page has its own guide. Press Guide next to the page's title to replay it." };

/** Which guide belongs to the page on screen, for this person. */
export function guideFor(page: string, leads: boolean): GuideKey | null {
  const [name = "", rest] = page.split("/");
  if (name === "members" && rest) return leads ? "fill-in" : null;
  if (name === "resources") return "resources";
  if (name === "snipe") return leads ? "snipe" : null;
  if (name === "" || name === "members" || name === "clan") return `${name || "war"}-${leads ? "leader" : "member"}` as GuideKey;
  return null;
}
