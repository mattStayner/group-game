import type { Round2Game } from "../types";

export const GAME_TITLE = "The Man Who Knew Too Little";
export const BIRTHDAY_NAME = "Rusky Matt";
export const THANK_YOU_MESSAGE =
  "Thank you for coming tonight and celebrating with me. I am grateful for every one of you. Love, Rusky Matt.";

export const PLAYER_MAX = 44;
export const GROUP_COUNT = 6;
export const DANCE_PARTNER_MAX = 6;
export const VOTE_PICK_MAX = 3;
export const ROUND1_TIMER_SECONDS = 300;
export const NAME_MAX = 24;
export const PHOTO_MAX_CHARS = 50000;

export const BOOK_NAMES = [
  "Amber Room",
  "Babushka Blade",
  "Balalaika",
  "Black Sea",
  "Bolshoi Phantom",
  "Borscht Bandit",
  "Caviar Courier",
  "Cheka Charm",
  "Cossack Ghost",
  "Dacha Double",
  "Faberge Fox",
  "Frostbite",
  "Golden Dome",
  "Iron Curtain",
  "Ivan the Whisper",
  "Kazan Cobra",
  "KGB Kitten",
  "Kremlin Key",
  "Kremlin Shadow",
  "Leningrad Lynx",
  "Matryoshka",
  "Midnight Borscht",
  "Moscow Mule",
  "Perestroika",
  "Red Sparrow",
  "Red Square Rogue",
  "Sable Shadow",
  "Samovar Spy",
  "Siberian Fox",
  "Siberian Storm",
  "Sputnik Shadow",
  "St. Petersburg Spy",
  "Steppe Stalker",
  "Taiga Tiger",
  "Trans-Siberian",
  "Troika Trickster",
  "Tsar of Secrets",
  "Tundra Phantom",
  "Ural Operative",
  "Valentina Viper",
  "Velvet Viper",
  "Volga Viper",
  "White Night",
  "Winter Palace",
] as const;

export const PICTIONARY_ROUNDS = 7;
export const CANDY_MAX = 5;
export const DICE_MAX = 7;
export const TOWER_INTEL = 3;
export const TALK_MAX = 6;

/** Chronological Matt photos for the picture-order reveal. */
export const PICTURE_SLIDES = [
  { src: "/pictures/01-1976.jpg", caption: "1976" },
  { src: "/pictures/02-1984.jpg", caption: "1984" },
  { src: "/pictures/03-1992-06.jpg", caption: "June 1992" },
  { src: "/pictures/04-1995.jpg", caption: "1995" },
  { src: "/pictures/05-1996.jpg", caption: "1996" },
  { src: "/pictures/06-2000-06.jpg", caption: "June 2000" },
  { src: "/pictures/07-2000-07.jpg", caption: "July 2000" },
  { src: "/pictures/08-2000-08.jpg", caption: "August 2000" },
  { src: "/pictures/09-2001.png", caption: "2001" },
  { src: "/pictures/10-2004.png", caption: "2004" },
  { src: "/pictures/11-2005.png", caption: "2005" },
  { src: "/pictures/12-2014.png", caption: "2014" },
  { src: "/pictures/13-2017.png", caption: "2017" },
  { src: "/pictures/14-2018.png", caption: "2018" },
  { src: "/pictures/15-2019.png", caption: "2019" },
  { src: "/pictures/16-2022.png", caption: "2022" },
  { src: "/pictures/17-2026-08.png", caption: "August 2026" },
  { src: "/pictures/18-2026-09.png", caption: "September 2026" },
] as const;

export const ROUND2_GAMES: Round2Game[] = [
  {
    id: "dice",
    title: "Dice roll",
    rules: "Each group has 30 seconds. Roll 5 dice. The host counts how many people got all 5 dice with the same number, up to 7. That is how many intel names your group gets.",
    scoring: "count",
    timerSeconds: 30,
    countMax: DICE_MAX,
  },
  {
    id: "pictionary",
    title: "Pictionary with lights",
    rules: "Each group sends one artist to the head table to draw. Then your group has 30 seconds to agree on 1 best guess. Every group that gets it right wins 1 intel name.",
    scoring: "pictionary",
    timerSeconds: 30,
    pictionaryRounds: PICTIONARY_ROUNDS,
  },
  {
    id: "tower",
    title: "Tallest tower",
    rules: "Build a tower of cups on someone's back. You have 2 minutes. The tallest tower wins. The winning group, or 2 groups that tie, each get 3 intel names.",
    scoring: "winners",
    timerSeconds: 120,
  },
  {
    id: "candy",
    title: "Candycane drop",
    rules: "Each group has 2 minutes to get as many candy canes in the cup as they can, up to 5. After time is up, the host records how many were in each cup. That is how many intel names your group gets.",
    scoring: "count",
    timerSeconds: 120,
    countMax: CANDY_MAX,
  },
  {
    id: "pictures",
    title: "Picture order",
    rules: "Put Matt's pictures in order. You have 2 minutes.",
    scoring: "accuracy",
    timerSeconds: 120,
  },
];

export const VOTE_CATEGORIES: {
  id: "dressed" | "actor" | "cover";
  label: string;
  prompt: string;
  emoji: string;
}[] = [
  { id: "dressed", label: "Best dressed spy", prompt: "Pick your top 3 best dressed spies", emoji: "👔" },
  { id: "actor", label: "Best actor", prompt: "Pick your top 3 best actors", emoji: "🎭" },
  { id: "cover", label: "Most talented spy", prompt: "Pick your top 3 most talented spies", emoji: "😎" },
];

export const HUNT_VOTE = {
  id: "hunt" as const,
  label: "Double Agent",
  emoji: "🕵️",
};

export const VOTE_STEPS = VOTE_CATEGORIES.length + 1;

export const AWARD_SHOWS: {
  id: "hunters" | "dressed" | "actor" | "cover";
  title: string;
  emoji: string;
}[] = [
  { id: "dressed", title: "Best dressed spy", emoji: "👔" },
  { id: "actor", title: "Best actor", emoji: "🎭" },
  { id: "cover", title: "Most talented spy", emoji: "😎" },
  { id: "hunters", title: "Top double-agent hunters", emoji: "🕵️" },
];

export const PODIUM_PLACES: { place: 1 | 2 | 3; label: string; emoji: string }[] = [
  { place: 3, label: "Third place", emoji: "🥉" },
  { place: 2, label: "Second place", emoji: "🥈" },
  { place: 1, label: "First place", emoji: "🥇" },
];

export const ICEBREAKERS = [
  "If you had an animal code name, what would it be and why?",
  "How would you sneak a birthday cake past security?",
  "If you were in a chase scene, what would you ride and why?",
  "What snack would you pack for a stakeout?",
  "Show off your secret handshake.",
  "If you could have any spy gadget, what would it be and why?",
  "What is your interrogation tactic?",
  "How can you tell when a double agent is lying?",
  "What would your signature spy outfit look like?",
  "What is your ultimate excuse for being late when you were actually saving the world?",
  "What mundane talent do you have that would be useful on a mission?",
  "If you had to go off the grid for 1 month, what would be the hardest thing to leave behind?",
  "What is your go to code phrase that you would slip into a conversation to signal that you need backup?",
  "What everyday object do you have on you right now that could actually be a spy gadget?",
  "If you had to leave a secret message in this room, how would you do it?",
  "What snack would you offer someone to get them to talk?",
];

export const PHASE_PROMPTS: Record<string, string> = {
  lobby: "Select a spy name from the table, then register that spy name in the app using this link.",
  briefing: "Mission briefing",
  names: "Cross these unused spy names off your list.",
  round1: "Pick a spy to talk to. Max of 6.",
  round2: "Sasha dance",
  round3: "Group games",
  reveal: THANK_YOU_MESSAGE,
  vote: "Pick your top 3 in each category. You cannot vote for yourself",
  awards: "Awards time",
  ended: "That's the game",
};

export function missionBriefing(doubleCount: number) {
  const one = doubleCount === 1;
  return {
    setup: one
      ? "1 double agent has infiltrated the party."
      : `${doubleCount} double agents have infiltrated the party.`,
    secret: "Nobody knows their own role. You might be a double agent yourself.",
    mission: one
      ? "Find the double agent before the final vote."
      : `Find ${doubleCount === 2 ? "both" : `all ${doubleCount}`} double agents before the final vote.`,
    book: one
      ? "Write down every clue in your book with the spy pen. You'll need it for the final vote, where the players who name the double agent win."
      : "Write down every clue in your book with the spy pen. You'll need it for the final vote, where the players who name the most double agents win.",
  };
}

export function huntCountLine(doubleCount: number): string {
  return doubleCount === 1 ? "There is 1 double agent." : `There are ${doubleCount} double agents.`;
}

export function huntNamePrompt(doubleCount: number): string {
  if (doubleCount === 1) return "Name the double agent";
  return `Name the ${doubleCount} double agents`;
}

export function huntPrompt(doubleCount: number): string {
  return round1HostBrief(doubleCount);
}

export function round1HostBrief(doubleCount: number): string {
  const agents =
    doubleCount === 1 ? "the double agent" : `one of the ${doubleCount} double agents`;
  return `Talk to other spies. Max of 6. Both of you answer the same question. After each conversation, you find out whether that person is ${agents}. Mark it in your book.`;
}

export const DANCE_SELECT_PROMPT = "Select the spies you danced with";

export function round2HostDanceBrief(): string {
  return "Dance with other spies. Remeber who you dance with. At the end, you will find out if they are a double agent or not.";
}

export function round2SelectBrief(): string {
  return `Everyone marks the spies they danced with on their phone. Up to ${DANCE_PARTNER_MAX} partners.`;
}
