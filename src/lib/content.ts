export const GAME_TITLE = "The Man Who Knew Too Little";
export const BIRTHDAY_NAME = "Rusky Matt";
export const THANK_YOU_MESSAGE =
  "Thank you for coming tonight and celebrating with me. I am grateful for every one of you. Love, Rusky Matt.";

export const STATION_COUNT = 8;
export const DOUBLE_AGENT_COUNT = 3;
export const NAME_MAX = 24;
export const PHOTO_MAX_CHARS = 50000;

export const STATION_IDS = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8"] as const;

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
  id: "mixer" | "stations" | "overall" | "dressed" | "actor" | "sidekick" | "cover";
  title: string;
  emoji: string;
}[] = [
  { id: "mixer", title: "Top mixer", emoji: "🤝" },
  { id: "stations", title: "Station champ", emoji: "🎯" },
  { id: "overall", title: "Overall winner", emoji: "🏆" },
  { id: "dressed", title: "Best dressed spy", emoji: "👔" },
  { id: "actor", title: "Best actor", emoji: "🎭" },
  { id: "sidekick", title: "Best sidekick", emoji: "👯" },
  { id: "cover", title: "Most likely to blow their cover", emoji: "💥" },
];

export const PODIUM_PLACES: { place: 1 | 2 | 3; label: string; emoji: string }[] = [
  { place: 3, label: "Third place", emoji: "🥉" },
  { place: 2, label: "Second place", emoji: "🥈" },
  { place: 1, label: "First place", emoji: "🥇" },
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
  round1: "Ask other spies questions and find everyone on your team",
  round2: "Start at your group's station, then finish every station",
  dance: "Sasha break! All agents to the dance floor",
  round3: "Share clues. Three double agents are hiding",
  reveal: THANK_YOU_MESSAGE,
  parade: "Optional parade: dressed spy, actor, and sidekick",
  vote: "Vote on your phone. You cannot vote for yourself",
  awards: "Awards time",
  ended: "That's the game",
};
