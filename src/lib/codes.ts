const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function randomLetters(length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => LETTERS[byte % 26]).join("");
}

export function cleanPlayCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
}

export function isPlayCode(value: string): boolean {
  return /^[A-Z]{4}$/.test(value);
}
