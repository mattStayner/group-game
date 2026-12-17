import { readFileSync } from "node:fs";
import { get, onValue, ref, set, update } from "firebase/database";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";

const HOST = "host-user";
const PLAYER_ONE = "player-one";
const PLAYER_TWO = "player-two";

function roomBody(hostUid, createdAt = Date.now()) {
  return {
    hostUid,
    status: "lobby",
    phase: "lobby",
    round: 0,
    prompt: "Waiting for the host",
    createdAt,
  };
}

function playerBody(name) {
  return { name, connected: true, joinedAt: Date.now() };
}

async function step(name, fn) {
  try {
    await fn();
    console.log(`ok  ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    console.error(error);
    process.exitCode = 1;
    throw error;
  }
}

function waitForValue(database, path, expected) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error(`timed out waiting for ${path} = ${expected}`));
    }, 5000);
    const unsubscribe = onValue(
      ref(database, path),
      (snap) => {
        if (snap.val() === expected) {
          clearTimeout(timer);
          unsubscribe();
          resolve();
        }
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

const testEnv = await initializeTestEnvironment({
  projectId: "demo-party-game",
  database: {
    rules: readFileSync(new URL("../database.rules.json", import.meta.url), "utf8"),
  },
});

try {
  const hostDb = testEnv.authenticatedContext(HOST).database();
  const playerDb = testEnv.authenticatedContext(PLAYER_ONE).database();
  const otherDb = testEnv.authenticatedContext(PLAYER_TWO).database();
  const anonDb = testEnv.unauthenticatedContext().database();

  await step("unsigned read outside rooms is denied", () => assertFails(get(ref(anonDb, "secret"))));
  await step("unsigned write outside rooms is denied", () => assertFails(set(ref(anonDb, "secret"), true)));
  await step("unsigned room read is denied", () => assertFails(get(ref(anonDb, "rooms/ABCD"))));
  await step("host cannot write outside rooms", () => assertFails(set(ref(hostDb, "secret"), { leak: true })));
  await step("host cannot read outside rooms", () => assertFails(get(ref(hostDb, "secret"))));

  await step("host creates a room", () => assertSucceeds(set(ref(hostDb, "rooms/ABCD"), roomBody(HOST))));
  await step("host reads the room", () => assertSucceeds(get(ref(hostDb, "rooms/ABCD"))));
  await step("player reads the room", () => assertSucceeds(get(ref(playerDb, "rooms/ABCD"))));

  await step("host updates the phase", () =>
    assertSucceeds(update(ref(hostDb, "rooms/ABCD"), {
      status: "live",
      phase: "round",
      round: 1,
      prompt: "Round 1",
    })),
  );

  await step("another user cannot update the phase", () =>
    assertFails(update(ref(otherDb, "rooms/ABCD"), { phase: "ended", prompt: "stolen" })),
  );

  await step("player writes their own node", () =>
    assertSucceeds(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}`), playerBody("Sam"))),
  );
  await step("second player writes their own node", () =>
    assertSucceeds(set(ref(otherDb, `rooms/ABCD/players/${PLAYER_TWO}`), playerBody("Jo"))),
  );
  await step("player cannot write someone else's node", () =>
    assertFails(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_TWO}`), playerBody("Sam"))),
  );
  await step("player cannot add an unknown field", () =>
    assertFails(update(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}`), { score: 9 })),
  );
  await step("player cannot use a long name", () =>
    assertFails(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}`), playerBody("x".repeat(25)))),
  );

  await step("host sees both players", async () => {
    const snap = await get(ref(hostDb, "rooms/ABCD/players"));
    const players = snap.val();
    if (!players?.[PLAYER_ONE] || !players?.[PLAYER_TWO]) {
      throw new Error(`expected both players, got ${JSON.stringify(players)}`);
    }
  });

  await step("player listener receives the next round", async () => {
    const seen = waitForValue(playerDb, "rooms/ABCD/prompt", "Round 2");
    await update(ref(hostDb, "rooms/ABCD"), {
      status: "live",
      phase: "round",
      round: 2,
      prompt: "Round 2",
    });
    await seen;
  });

  await step("player listener receives the end state", async () => {
    const seen = waitForValue(playerDb, "rooms/ABCD/phase", "ended");
    await update(ref(hostDb, "rooms/ABCD"), {
      status: "ended",
      phase: "ended",
      prompt: "That's the game",
    });
    await seen;
  });

  await testEnv.withSecurityRulesDisabled(async (context) => {
    await set(ref(context.database(), "rooms/GONE"), roomBody("old-host", Date.now() - 25 * 60 * 60 * 1000));
  });

  const staleHost = testEnv.authenticatedContext("old-host").database();
  const newHost = testEnv.authenticatedContext("new-host").database();
  await step("expired room rejects host updates", () =>
    assertFails(update(ref(staleHost, "rooms/GONE"), { phase: "round", prompt: "too late" })),
  );
  await step("expired room can be reclaimed", () =>
    assertSucceeds(set(ref(newHost, "rooms/GONE"), roomBody("new-host"))),
  );
  await step("codes must be four letters", () =>
    assertFails(set(ref(hostDb, "rooms/STALE"), roomBody(HOST))),
  );
} finally {
  await testEnv.cleanup();
}

if (process.exitCode) process.exit(process.exitCode);
