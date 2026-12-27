const PIN_STORE_KEY = "party.hostPin";

export const PIN_LENGTH = 4;

type StoredPin = {
  salt: string;
  hash: string;
};

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function readStored(): StoredPin | null {
  try {
    const raw = localStorage.getItem(PIN_STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPin>;
    if (!parsed.salt || !parsed.hash) return null;
    return { salt: parsed.salt, hash: parsed.hash };
  } catch {
    return null;
  }
}

export function hostPinIsSet(): boolean {
  return Boolean(readStored());
}

export function cleanPin(value: string): string {
  return value.replace(/\D/g, "").slice(0, PIN_LENGTH);
}

export function isCompletePin(pin: string): boolean {
  return new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin);
}

async function hashPin(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`party-host:${salt}:${pin}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return bytesToHex(new Uint8Array(digest));
}

export async function saveHostPin(pin: string): Promise<void> {
  if (!isCompletePin(pin)) throw new Error("Use a 4-digit PIN.");
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const salt = bytesToHex(saltBytes);
  const hash = await hashPin(pin, salt);
  const stored: StoredPin = { salt, hash };
  localStorage.setItem(PIN_STORE_KEY, JSON.stringify(stored));
}

export async function verifyHostPin(pin: string): Promise<boolean> {
  const stored = readStored();
  if (!stored || !isCompletePin(pin)) return false;
  const hash = await hashPin(pin, stored.salt);
  return hash === stored.hash;
}
