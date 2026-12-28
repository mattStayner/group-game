import { initializeApp, type FirebaseApp } from "firebase/app";
import { browserLocalPersistence, connectAuthEmulator, getAuth, setPersistence, type Auth } from "firebase/auth";
import { connectDatabaseEmulator, getDatabase, type Database } from "firebase/database";

const useEmulator = import.meta.env.VITE_FIREBASE_EMULATOR === "true";

const cloudConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const missingCloudKeys = Object.entries(cloudConfig)
  .filter(([, value]) => !value)
  .map(([key]) => key);

export const configError = !useEmulator && missingCloudKeys.length > 0
  ? "Add the Firebase web config to .env.local, or set VITE_FIREBASE_EMULATOR=true and run the emulators."
  : null;

const firebaseConfig = useEmulator
  ? {
      apiKey: "demo-api-key",
      authDomain: "localhost",
      databaseURL: "https://demo-party-game-default-rtdb.firebaseio.com",
      projectId: "demo-party-game",
      appId: "demo-app-id",
    }
  : cloudConfig;

export const firebaseApp: FirebaseApp | null = configError ? null : initializeApp(firebaseConfig);
export const auth: Auth | null = firebaseApp ? getAuth(firebaseApp) : null;
export const db: Database | null = firebaseApp ? getDatabase(firebaseApp) : null;
export const authPersistenceReady: Promise<void> = auth
  ? setPersistence(auth, browserLocalPersistence).then(() => undefined).catch(() => undefined)
  : Promise.resolve();

const emulatorFlag = globalThis as { __partyEmulatorsConnected?: boolean };

if (useEmulator && auth && db && !emulatorFlag.__partyEmulatorsConnected) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectDatabaseEmulator(db, "127.0.0.1", 9000);
  emulatorFlag.__partyEmulatorsConnected = true;
}

export const emulatorMode = useEmulator;
