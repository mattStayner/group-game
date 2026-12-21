import { readFileSync } from "node:fs";
import { get, onValue, ref, set, update } from "firebase/database";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";

const HOST = "host-user";
const PLAYER_ONE = "player-one";
const PLAYER_TWO = "player-two";
const PHOTO = `data:image/jpeg;base64,${"A".repeat(40)}`;

function roomBody(hostUid, createdAt = Date.now()) {
  return {
    hostUid,
    status: "lobby",
    phase: "lobby",
    round: 0,
    prompt: "Register with a cover name and selfie",
    createdAt,
  };
}

function playerBody(name) {
  return { name, photo: PHOTO, connected: true, joinedAt: Date.now() };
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
  await step("host cannot write outside rooms", () => assertFails(set(ref(hostDb, "outside"), { leak: true })));
  await step("host cannot read outside rooms", () => assertFails(get(ref(hostDb, "outside"))));

  await step("host creates a room", () => assertSucceeds(set(ref(hostDb, "rooms/ABCD"), roomBody(HOST))));
  await step("host reads the room", () => assertSucceeds(get(ref(hostDb, "rooms/ABCD"))));
  await step("player reads the room", () => assertSucceeds(get(ref(playerDb, "rooms/ABCD"))));

  await step("host writes station codes", () =>
    assertSucceeds(set(ref(hostDb, "secrets/ABCD/stations"), {
      s1: "WXYZ",
      s2: "QRST",
      s3: "HJKL",
      s4: "MNPQ",
      s5: "BCDF",
      s6: "GHJK",
      s7: "LMNP",
      s8: "RSTV",
    })),
  );
  await step("host reads station codes", () => assertSucceeds(get(ref(hostDb, "secrets/ABCD/stations"))));
  await step("player cannot read station codes", () => assertFails(get(ref(playerDb, "secrets/ABCD/stations"))));

  await step("host updates the phase", () =>
    assertSucceeds(update(ref(hostDb, "rooms/ABCD"), {
      status: "live",
      phase: "round1",
      round: 1,
      prompt: "Ask other spies questions and find everyone on your team",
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
  await step("player cannot register without a selfie", () =>
    assertFails(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}`), {
      name: "Sam",
      connected: true,
      joinedAt: Date.now(),
    })),
  );

  await step("player writes their own agent code", () =>
    assertSucceeds(set(ref(playerDb, `secrets/ABCD/agents/${PLAYER_ONE}`), { code: "ABCD" })),
  );
  await step("second player writes their own agent code", () =>
    assertSucceeds(set(ref(otherDb, `secrets/ABCD/agents/${PLAYER_TWO}`), { code: "WXYZ" })),
  );
  await step("player can read their own secret", () =>
    assertSucceeds(get(ref(playerDb, `secrets/ABCD/agents/${PLAYER_ONE}`))),
  );
  await step("player cannot read another agent secret", () =>
    assertFails(get(ref(playerDb, `secrets/ABCD/agents/${PLAYER_TWO}`))),
  );
  await step("host can read all agent secrets", () =>
    assertSucceeds(get(ref(hostDb, "secrets/ABCD/agents"))),
  );
  await step("player cannot write another agent code", () =>
    assertFails(set(ref(playerDb, `secrets/ABCD/agents/${PLAYER_TWO}/code`), "QQQQ")),
  );

  await step("host assigns teams", () =>
    assertSucceeds(update(ref(hostDb, "rooms/ABCD"), {
      teams: { t1: { [PLAYER_ONE]: true, [PLAYER_TWO]: true } },
      starts: { t1: "s1" },
    })),
  );
  await step("player can lock a handshake", () =>
    assertSucceeds(set(ref(playerDb, `rooms/ABCD/active/${PLAYER_ONE}`), PLAYER_TWO)),
  );
  await step("player can lock the askee", () =>
    assertSucceeds(set(ref(playerDb, `rooms/ABCD/active/${PLAYER_TWO}`), PLAYER_ONE)),
  );
  await step("player can open a handshake", () =>
    assertSucceeds(set(ref(playerDb, `rooms/ABCD/handshakes/${PLAYER_TWO}`), {
      from: PLAYER_ONE,
      status: "pending",
      question: "What snack would you pack for a stakeout?",
      createdAt: Date.now(),
    })),
  );
  await step("askee can accept a handshake", () =>
    assertSucceeds(set(ref(otherDb, `rooms/ABCD/handshakes/${PLAYER_TWO}/status`), "accepted")),
  );
  await step("asker can record a teammate find", () =>
    assertSucceeds(set(ref(playerDb, `rooms/ABCD/finds/t1/${PLAYER_ONE}~${PLAYER_TWO}`), true)),
  );
  await step("asker can mark the team done", () =>
    assertSucceeds(set(ref(playerDb, "rooms/ABCD/teamDone/t1"), Date.now())),
  );
  await step("asker can record the ask", () =>
    assertSucceeds(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}/asked/${PLAYER_TWO}`), "ally")),
  );
  await step("outsider cannot open a handshake as someone else", () =>
    assertFails(set(ref(otherDb, `rooms/ABCD/handshakes/${PLAYER_ONE}`), {
      from: PLAYER_ONE,
      status: "pending",
      question: "What snack would you pack for a stakeout?",
      createdAt: Date.now(),
    })),
  );

  await step("host sees both players", async () => {
    const snap = await get(ref(hostDb, "rooms/ABCD/players"));
    const players = snap.val();
    if (!players?.[PLAYER_ONE] || !players?.[PLAYER_TWO]) {
      throw new Error(`expected both players, got ${JSON.stringify(players)}`);
    }
  });

  await step("host moves to stations", () =>
    assertSucceeds(update(ref(hostDb, "rooms/ABCD"), {
      status: "live",
      phase: "round2",
      round: 2,
      prompt: "Start at your group's station, then finish every station",
    })),
  );
  await step("wrong station code is rejected", () =>
    assertFails(set(ref(playerDb, `proofs/ABCD/${PLAYER_ONE}/stations/s1`), "AAAA")),
  );
  await step("matching station code is accepted", () =>
    assertSucceeds(set(ref(playerDb, `proofs/ABCD/${PLAYER_ONE}/stations/s1`), "WXYZ")),
  );
  await step("player can mark a proven station", () =>
    assertSucceeds(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}/stations/s1`), true)),
  );

  await step("host assigns a private clue", () =>
    assertSucceeds(update(ref(hostDb, `secrets/ABCD/agents/${PLAYER_ONE}`), {
      role: "spy",
      clue: "Thank you for coming tonight",
    })),
  );
  await step("player listener receives the next phase", async () => {
    const seen = waitForValue(playerDb, "rooms/ABCD/phase", "round3");
    await update(ref(hostDb, "rooms/ABCD"), {
      status: "live",
      phase: "round3",
      round: 3,
      prompt: "Share clues. Three double agents are hiding",
    });
    await seen;
  });
  await step("player cannot read public doubles during the hunt", async () => {
    const snap = await get(ref(playerDb, "rooms/ABCD/reveal"));
    if (snap.exists()) throw new Error("reveal leaked during round 3");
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
    assertFails(update(ref(staleHost, "rooms/GONE"), { phase: "round1", prompt: "too late" })),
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
