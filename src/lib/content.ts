import type { Round2Game } from "../types";

export const GAME_TITLE = "The Man Who Knew Too Little";
export const BIRTHDAY_NAME = "Rusky Matt";
export const THANK_YOU_MESSAGE =
  "Thank you for coming tonight and celebrating with me. I am grateful for every one of you. Love, Rusky Matt.";

export const PLAYER_MAX = 44;
export const GROUP_COUNT = 6;
export const NAME_MAX = 24;
export const PHOTO_MAX_CHARS = 50000;

export const BOOK_NAMES = [
  "Amber Shadow",
  "Baba Yaga",
  "Black Caviar",
  "Cobalt Lynx",
  "Crimson Sparrow",
  "Dr. Volga",
  "Echoes of Moscow",
  "Emerald Raven",
  "Frostbite",
  "Ghost of Kiev",
  "Golden Samovar",
  "Ice Dagger",
  "Iron Wolf",
  "KGBee",
  "Kremlin Kite",
  "Matryoshka",
  "Midnight Birch",
  "Midnight Borscht",
  "Midnight Troika",
  "Neon Sputnik",
  "Obsidian Fox",
  "Permafrost",
  "Phantom",
  "Kalashnikov",
  "Red October",
  "Red Rook",
  "Scarlet Ballet",
  "Shadow Cossack",
  "Siberian Tiger",
  "Silent Bear",
  "Silver Falcon",
  "Snow Leopard",
  "Spyglass",
  "Tsar of Shadows",
  "Tundra Ghost",
  "Velvet Comrade",
  "Velvet Kremlin",
  "Velvet Viper",
  "Winter Phantom",
  "Copper Kettle",
  "Night Orchid",
  "Polar Star",
  "Black Tulip",
  "Iron Curtain",
  "Quiet Comrade",
  "Dead Drop",
  "Night Train",
  "Cold Front",
] as const;

export const ROUND2_GAMES: Round2Game[] = [
  {
    id: "g1",
    title: "Placeholder group game",
    rules: "Play the group challenge. Host marks the winning group. Replace this when the real games are ready.",
    winnerType: "group",
  },
  {
    id: "g2",
    title: "Placeholder individual game",
    rules: "Each group sends a player. Host marks one winner from each group. Replace this when the real games are ready.",
    winnerType: "individual",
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
  round1: "Handshake, then mark your book",
  round2: "Minute to Win It. Winners get a loyal name",
  dance: "Sasha break! Dance, then mark who you danced with",
  round3: "Put the photos in order, then name the double agents",
  reveal: THANK_YOU_MESSAGE,
  vote: "Vote on your phone. You cannot vote for yourself",
  awards: "Awards time",
  ended: "That's the game",
};

export function huntPrompt(doubleCount: number): string {
  return doubleCount === 1
    ? "There is 1 double agent. Handshake, then mark your book"
    : `There are ${doubleCount} double agents. Handshake, then mark your book`;
}
