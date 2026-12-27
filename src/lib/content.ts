import type { Round2Game } from "../types";

export const GAME_TITLE = "The Man Who Knew Too Little";
export const BIRTHDAY_NAME = "Rusky Matt";
export const THANK_YOU_MESSAGE =
  "Thank you for coming tonight and celebrating with me. I am grateful for every one of you. Love, Rusky Matt.";

export const PLAYER_MAX = 44;
export const GROUP_COUNT = 6;
export const DANCE_PARTNER_MAX = 5;
export const ROUND1_TIMER_SECONDS = 600;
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

export const PICTIONARY_ROUNDS = 6;
export const PICTIONARY_WORDS = [
  "apple",
  "bicycle",
  "cat",
  "house",
  "tree",
  "guitar",
  "umbrella",
  "pizza",
  "snowman",
  "rocket",
  "camera",
  "key",
  "fish",
  "hat",
  "car",
  "star",
  "flower",
  "book",
  "clock",
  "glasses",
  "boat",
  "cake",
  "dog",
  "sun",
  "moon",
  "bridge",
  "ladder",
  "candle",
  "balloon",
  "spider",
] as const;

export const ROUND2_GAMES: Round2Game[] = [
  {
    id: "pictures",
    title: "Picture order",
    rules: "Put Matt's pictures in order. You have 2 minutes. All right gets 6 names. Each miss drops one name.",
    scoring: "accuracy",
    timerSeconds: 120,
  },
  {
    id: "dice",
    title: "Dice roll relay",
    rules: "Each player rolls 5 dice until they all match, then passes to the next player. First group done gets 6 names, then 5, then 4, and so on.",
    scoring: "places",
  },
  {
    id: "pictionary",
    title: "Pictionary with lights",
    rules: "One player from each group draws the secret object with a spy pen. After 30 seconds, use your lights and guess. The first group to guess gets 2 names.",
    scoring: "pictionary",
    timerSeconds: 30,
    pictionaryRounds: PICTIONARY_ROUNDS,
  },
  {
    id: "tower",
    title: "Tallest tower",
    rules: "Build a tower of cups on someone's back. You have 2 minutes. The tallest tower gets 6 names. Ties share.",
    scoring: "winners",
    timerSeconds: 120,
  },
  {
    id: "candy",
    title: "Candycane drop",
    rules: "Two players drop a candycane into a bottle. You have 2 minutes. The most drops gets 6 names. Ties share.",
    scoring: "winners",
    timerSeconds: 120,
  },
];

export const VOTE_CATEGORIES: {
  id: "dressed" | "actor" | "sidekick" | "cover";
  label: string;
  prompt: string;
  emoji: string;
}[] = [
  { id: "dressed", label: "Best dressed spy", prompt: "Who is the best dressed spy?", emoji: "👔" },
  { id: "actor", label: "Best actor", prompt: "Who is the best actor?", emoji: "🎭" },
  { id: "sidekick", label: "Best sidekick", prompt: "Who has the best sidekick?", emoji: "👯" },
  { id: "cover", label: "Most likely to blow their cover", prompt: "Who is most likely to blow their cover?", emoji: "💥" },
];

export const AWARD_SHOWS: {
  id: "hunters" | "dressed" | "actor" | "sidekick" | "cover";
  title: string;
  emoji: string;
}[] = [
  { id: "dressed", title: "Best dressed spy", emoji: "👔" },
  { id: "actor", title: "Best actor", emoji: "🎭" },
  { id: "sidekick", title: "Best sidekick", emoji: "👯" },
  { id: "cover", title: "Most likely to blow their cover", emoji: "💥" },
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
  "If this were a chase scene, what would you ride?",
  "What snack would you pack for a stakeout?",
  "Teach me your secret handshake.",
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
  lobby: "Pick a book name and take a selfie",
  round1: "Pick a spy to talk to.",
  round2: "Sasha dance",
  round3: "Group games. Winners get loyal names",
  reveal: THANK_YOU_MESSAGE,
  vote: "Vote on your phone. You cannot vote for yourself",
  awards: "Awards time",
  ended: "That's the game",
};

export function huntPrompt(doubleCount: number): string {
  return round1HostBrief(doubleCount);
}

export function round1HostBrief(doubleCount: number): string {
  const agents =
    doubleCount === 1 ? "the double agent" : `one of the ${doubleCount} double agents`;
  return `Talk to other spies. After each conversation, you find out whether that person is ${agents}, and whether they are on your team. Mark it in your book.`;
}

export const DANCE_SELECT_PROMPT = "Select the spies you danced with";

export function round2HostDanceBrief(): string {
  return "Play the Sasha track. Dance with other spies. For each person you dance with, you find out if they are a spy.";
}

export function round2SelectBrief(): string {
  return `Everyone marks the spies they danced with on their phone. Up to ${DANCE_PARTNER_MAX} partners.`;
}
