export const GAME_TITLE = "The Man Who Knew Too Little";
export const BIRTHDAY_NAME = "Rusky Matt";
export const THANK_YOU_MESSAGE =
  "Thank you for coming tonight and celebrating with me. I am grateful for every one of you. Love, Rusky Matt.";

export const CONTACT_COUNT = 4;
export const STATION_COUNT = 8;
export const DOUBLE_AGENT_COUNT = 3;
export const NAME_MAX = 24;
export const PHOTO_MAX_CHARS = 50000;

export const STATION_IDS = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8"] as const;

export const VOTE_CATEGORIES: { id: "dressed" | "actor" | "sidekick" | "cover"; label: string; prompt: string }[] = [
  { id: "dressed", label: "Best dressed spy", prompt: "Who is the best dressed spy?" },
  { id: "actor", label: "Best actor", prompt: "Who is the best actor?" },
  { id: "sidekick", label: "Best sidekick", prompt: "Who has the best sidekick?" },
  { id: "cover", label: "Most likely to blow their cover", prompt: "Who is most likely to blow their cover?" },
];

export const COVER_NAMES = [
  "Sasha",
  "Boris",
  "Natasha",
  "Misha",
  "Anya",
  "Ivan",
  "Katya",
  "Dima",
  "Olga",
  "Pavel",
  "Agent Wallace",
  "Too Little",
  "Red Square",
  "Snow Drop",
  "Matryoshka",
  "Borscht",
  "Dead Drop",
  "Night Train",
  "Samovar",
  "Ballet Fox",
  "Cold Front",
  "Paper Plane",
  "Quiet Comrade",
  "Golden Onion",
  "Moscow Mule",
  "Tiny Briefcase",
  "Lost Tourist",
  "Double Borscht",
];

export const ICEBREAKERS = [
  "What is your cover job in Moscow?",
  "What ridiculous gadget is hidden in your coat?",
  "Teach me a silly Russian code word.",
  "Two truths and a lie, spy edition.",
  "If this were a chase scene, what would you ride?",
  "What snack would you pack for a stakeout?",
  "What is your secret handshake?",
  "Which Matryoshka doll are you, and why?",
  "What would you order at a spy cafe in Russia?",
  "How would you sneak a birthday cake past security?",
];

export const TRUE_CLUES = [
  "Thank you for coming tonight",
  "and celebrating with me.",
  "I am grateful for every one of you.",
  "Love, Rusky Matt.",
];

export const DOUBLE_CLUES = [
  "Thank you for coming tonight and bringing pizza.",
  "and celebrating with cake first.",
  "I am grateful for every spy in Moscow.",
  "Love, Agent Wallace.",
];

export const PHASE_PROMPTS: Record<string, string> = {
  lobby: "Register with a cover name and selfie",
  round1: "Find your contacts and trade 4-letter codes",
  round2: "Finish the stations and type each 4-letter code",
  dance: "Sasha break! All agents to the dance floor",
  round3: "Share clues. Three double agents are hiding",
  reveal: THANK_YOU_MESSAGE,
  parade: "Optional parade: dressed spy, actor, and sidekick",
  vote: "Vote on your phone. You cannot vote for yourself",
  awards: "Awards time",
  ended: "That's the game",
};
