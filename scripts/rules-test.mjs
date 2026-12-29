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
    prompt: "Select a spy name from the table, the register that spy name in the app using this link.",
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

  await step("player writes their own node", () =>
    assertSucceeds(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}`), playerBody("Amber Shadow"))),
  );
  await step("second player writes their own node", () =>
    assertSucceeds(set(ref(otherDb, `rooms/ABCD/players/${PLAYER_TWO}`), playerBody("Baba Yaga"))),
  );

  await step("host opens the mission briefing", () =>
    assertSucceeds(update(ref(hostDb, "rooms/ABCD"), {
      status: "live",
      phase: "briefing",
      round: 0,
      prompt: "Mission briefing",
      doubleCount: 1,
    })),
  );
  await step("host opens the unused spy names", () =>
    assertSucceeds(update(ref(hostDb, "rooms/ABCD"), {
      status: "live",
      phase: "names",
      round: 0,
      prompt: "Cross these unused spy names off your list.",
    })),
  );
  await step("host updates the phase", () =>
    assertSucceeds(update(ref(hostDb, "rooms/ABCD"), {
      status: "live",
      phase: "round1",
      round: 1,
      prompt: "Talk to other spies. After each conversation, you find out whether that person is the double agent. Mark it in your book.",
      doubleCount: 1,
    })),
  );

  await step("another user cannot update the phase", () =>
    assertFails(update(ref(otherDb, "rooms/ABCD"), { phase: "ended", prompt: "stolen" })),
  );

  const lateDb = testEnv.authenticatedContext("late-player").database();
  await step("new player cannot register after the lobby closes", () =>
    assertFails(set(ref(lateDb, "rooms/ABCD/players/late-player"), playerBody("Late Spy"))),
  );
  await step("registered player can still mark themselves connected", () =>
    assertSucceeds(update(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}`), { connected: true })),
  );
  await step("player cannot write someone else's node", () =>
    assertFails(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_TWO}`), playerBody("Amber Shadow"))),
  );
  await step("host can replace a player's selfie", () =>
    assertSucceeds(update(ref(hostDb, "rooms/ABCD"), {
      [`players/${PLAYER_ONE}/photo`]: `data:image/jpeg;base64,${"B".repeat(40)}`,
    })),
  );
  await step("host cannot set an invalid selfie", () =>
    assertFails(update(ref(hostDb, "rooms/ABCD"), { [`players/${PLAYER_ONE}/photo`]: "nope" })),
  );
  await step("host cannot add a selfie for a missing player", () =>
    assertFails(update(ref(hostDb, "rooms/ABCD"), { "players/missing/photo": PHOTO })),
  );
  await step("player cannot replace someone else's selfie", () =>
    assertFails(update(ref(playerDb, "rooms/ABCD"), { [`players/${PLAYER_TWO}/photo`]: PHOTO })),
  );
  await step("player cannot add an unknown field", () =>
    assertFails(update(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}`), { score: 9 })),
  );
  await step("player cannot use a long name", () =>
    assertFails(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}`), playerBody("x".repeat(25)))),
  );
  await step("player cannot register without a selfie", () =>
    assertFails(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}`), {
      name: "Amber Shadow",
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
  await step("host assigns private roles", () =>
    assertSucceeds(update(ref(hostDb), {
      [`secrets/ABCD/agents/${PLAYER_ONE}/role`]: "spy",
      [`secrets/ABCD/agents/${PLAYER_TWO}/role`]: "double",
    })),
  );
  await step("player can read their own secret", () =>
    assertSucceeds(get(ref(playerDb, `secrets/ABCD/agents/${PLAYER_ONE}`))),
  );
  await step("player cannot read another agent secret", () =>
    assertFails(get(ref(playerDb, `secrets/ABCD/agents/${PLAYER_TWO}`))),
  );
  await step("player cannot read another agent role before contact", () =>
    assertFails(get(ref(playerDb, `secrets/ABCD/agents/${PLAYER_TWO}/role`))),
  );
  await step("host can read all agent secrets", () =>
    assertSucceeds(get(ref(hostDb, "secrets/ABCD/agents"))),
  );
  await step("player cannot write another agent code", () =>
    assertFails(set(ref(playerDb, `secrets/ABCD/agents/${PLAYER_TWO}/code`), "QQQQ")),
  );
  await step("player cannot write another agent loyal intel", () =>
    assertFails(set(ref(playerDb, `secrets/ABCD/agents/${PLAYER_TWO}/loyals/${PLAYER_ONE}`), true)),
  );

  await step("host assigns teams", () =>
    assertSucceeds(update(ref(hostDb, "rooms/ABCD"), {
      teams: { t1: { [PLAYER_ONE]: true, [PLAYER_TWO]: true } },
    })),
  );
  await step("player cannot lock a handshake before the clock starts", () =>
    assertFails(set(ref(playerDb, `rooms/ABCD/active/${PLAYER_ONE}`), PLAYER_TWO)),
  );
  await step("player cannot open a handshake before the clock starts", () =>
    assertFails(set(ref(playerDb, `rooms/ABCD/handshakes/${PLAYER_TWO}`), {
      from: PLAYER_ONE,
      status: "pending",
      question: "What snack would you pack for a stakeout?",
      createdAt: Date.now(),
    })),
  );
  await step("host starts the round 1 clock", () =>
    assertSucceeds(set(ref(hostDb, "rooms/ABCD/timer"), {
      durationMs: 600000,
      remainingMs: 600000,
      running: true,
      startedAt: Date.now(),
      ended: false,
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
  const answeredPath = `rooms/ABCD/handshakes/${PLAYER_TWO}/answered`;
  await step("nobody can confirm an answer before the handshake is accepted", () =>
    assertFails(set(ref(playerDb, `${answeredPath}/${PLAYER_ONE}`), true)),
  );
  await step("asker cannot accept their own handshake", () =>
    assertFails(set(ref(playerDb, `rooms/ABCD/handshakes/${PLAYER_TWO}/status`), "accepted")),
  );
  await step("askee can accept a handshake", () =>
    assertSucceeds(set(ref(otherDb, `rooms/ABCD/handshakes/${PLAYER_TWO}/status`), "accepted")),
  );
  await step("asker cannot confirm for the askee", () =>
    assertFails(set(ref(playerDb, `${answeredPath}/${PLAYER_TWO}`), true)),
  );
  await step("askee cannot confirm for the asker", () =>
    assertFails(set(ref(otherDb, `${answeredPath}/${PLAYER_ONE}`), true)),
  );
  await step("outsider cannot confirm an answer", () =>
    assertFails(set(ref(lateDb, `${answeredPath}/late-player`), true)),
  );
  await step("asker can confirm the askee's answer", () =>
    assertSucceeds(set(ref(playerDb, `${answeredPath}/${PLAYER_ONE}`), true)),
  );
  await step("askee can confirm the asker's answer", () =>
    assertSucceeds(set(ref(otherDb, `${answeredPath}/${PLAYER_TWO}`), true)),
  );
  await step("askee cannot clear the asker's confirmation", () =>
    assertFails(set(ref(otherDb, `${answeredPath}/${PLAYER_ONE}`), null)),
  );
  await step("asker can record a contact", () =>
    assertSucceeds(set(ref(playerDb, `rooms/ABCD/contacts/${PLAYER_ONE}~${PLAYER_TWO}`), true)),
  );
  await step("asker can record the ask", () =>
    assertSucceeds(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}/asked/${PLAYER_TWO}`), true)),
  );
  await step("player cannot mark seen before contact", () =>
    assertFails(set(ref(playerDb, `proofs/ABCD/seen/${PLAYER_ONE}/missing-player`), true)),
  );
  await step("asker can mark the partner as seen", () =>
    assertSucceeds(set(ref(playerDb, `proofs/ABCD/seen/${PLAYER_ONE}/${PLAYER_TWO}`), true)),
  );
  await step("asker can read the partner role after contact", () =>
    assertSucceeds(get(ref(playerDb, `secrets/ABCD/agents/${PLAYER_TWO}/role`))),
  );
  await step("asker can store a private check", () =>
    assertSucceeds(set(ref(playerDb, `secrets/ABCD/agents/${PLAYER_ONE}/checks/${PLAYER_TWO}`), "double")),
  );
  await step("outsider cannot open a handshake as someone else", () =>
    assertFails(set(ref(otherDb, `rooms/ABCD/handshakes/${PLAYER_ONE}`), {
      from: PLAYER_ONE,
      status: "pending",
      question: "What snack would you pack for a stakeout?",
      createdAt: Date.now(),
    })),
  );

  await step("askee can leave an accepted conversation", async () => {
    await assertSucceeds(set(ref(otherDb, `rooms/ABCD/handshakes/${PLAYER_TWO}`), null));
    await assertSucceeds(set(ref(otherDb, `rooms/ABCD/active/${PLAYER_TWO}`), null));
    await assertSucceeds(set(ref(otherDb, `rooms/ABCD/active/${PLAYER_ONE}`), null));
  });
  await step("asker can cancel a pending handshake", async () => {
    await assertSucceeds(set(ref(hostDb, "rooms/ABCD/active"), null));
    await assertSucceeds(set(ref(hostDb, "rooms/ABCD/handshakes"), null));
    await assertSucceeds(set(ref(playerDb, "rooms/ABCD/active/player-one"), "player-two"));
    await assertSucceeds(set(ref(playerDb, "rooms/ABCD/active/player-two"), "player-one"));
    await assertFails(set(ref(playerDb, "rooms/ABCD/handshakes/player-two"), {
      from: PLAYER_ONE,
      status: "pending",
      question: "What snack would you pack for a stakeout?",
      createdAt: Date.now(),
      answered: { [PLAYER_ONE]: true, [PLAYER_TWO]: true },
    }));
    await assertSucceeds(set(ref(playerDb, "rooms/ABCD/handshakes/player-two"), {
      from: PLAYER_ONE,
      status: "pending",
      question: "What snack would you pack for a stakeout?",
      createdAt: Date.now(),
    }));
    await assertSucceeds(set(ref(playerDb, "rooms/ABCD/handshakes/player-two"), null));
  });
  await step("host can clear stuck handshakes", () =>
    assertSucceeds(update(ref(hostDb, "rooms/ABCD"), { handshakes: null, active: null })),
  );
  await step("player cannot clear every handshake", () =>
    assertFails(update(ref(playerDb, "rooms/ABCD"), { handshakes: null, active: null })),
  );
  await step("host pauses the round 1 clock", () =>
    assertSucceeds(set(ref(hostDb, "rooms/ABCD/timer"), {
      durationMs: 600000,
      remainingMs: 540000,
      running: false,
      startedAt: null,
      ended: false,
    })),
  );
  await step("player cannot lock a handshake while the clock is paused", () =>
    assertFails(set(ref(playerDb, `rooms/ABCD/active/${PLAYER_ONE}`), PLAYER_TWO)),
  );
  await step("player cannot open a handshake while the clock is paused", () =>
    assertFails(set(ref(playerDb, `rooms/ABCD/handshakes/${PLAYER_TWO}`), {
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

  await step("host moves to the Sasha dance", () =>
    assertSucceeds(update(ref(hostDb, "rooms/ABCD"), {
      status: "live",
      phase: "round2",
      round: 2,
      prompt: "Sasha dance",
    })),
  );
  await step("player cannot mark a dance partner before the dance is done", () =>
    assertFails(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}/danceMarks/${PLAYER_TWO}`), true)),
  );
  await step("player cannot mark the dance done", () =>
    assertFails(set(ref(playerDb, "rooms/ABCD/danceDone"), true)),
  );
  await step("player cannot start the dolls dancing", () =>
    assertFails(set(ref(playerDb, "rooms/ABCD/dancePlaying"), true)),
  );
  await step("host starts and stops the dolls dancing", async () => {
    await assertSucceeds(set(ref(hostDb, "rooms/ABCD/dancePlaying"), true));
    await assertSucceeds(set(ref(hostDb, "rooms/ABCD/dancePlaying"), null));
  });
  await step("host marks the dance done", () =>
    assertSucceeds(update(ref(hostDb, "rooms/ABCD"), {
      danceDone: true,
      prompt: "Select the spies you danced with",
    })),
  );
  await step("player marks a dance partner", () =>
    assertSucceeds(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}/danceMarks/${PLAYER_TWO}`), true)),
  );
  await step("player cannot mark a dance partner as seen before they match", () =>
    assertFails(set(ref(playerDb, `proofs/ABCD/seen/${PLAYER_ONE}/${PLAYER_TWO}`), true)),
  );
  await step("partner marks the first player back", () =>
    assertSucceeds(set(ref(otherDb, `rooms/ABCD/players/${PLAYER_TWO}/danceMarks/${PLAYER_ONE}`), true)),
  );
  await step("player can mark a matched dance partner as seen", () =>
    assertSucceeds(set(ref(playerDb, `proofs/ABCD/seen/${PLAYER_ONE}/${PLAYER_TWO}`), true)),
  );
  await step("player cannot clear another player's dance marks", () =>
    assertFails(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_TWO}/danceMarks`), null)),
  );
  await step("host can clear dance marks to start the dance over", () =>
    assertSucceeds(set(ref(hostDb, `rooms/ABCD/players/${PLAYER_ONE}/danceMarks`), null)),
  );
  await step("host can clear a dance proof to start the dance over", () =>
    assertSucceeds(set(ref(hostDb, `proofs/ABCD/seen/${PLAYER_ONE}/${PLAYER_TWO}`), null)),
  );
  await step("host can reopen the dance", () =>
    assertSucceeds(update(ref(hostDb, "rooms/ABCD"), {
      danceDone: null,
      dancePlaying: null,
      prompt: "Sasha dance",
    })),
  );

  await step("player listener receives the next phase", async () => {
    const seen = waitForValue(playerDb, "rooms/ABCD/phase", "round3");
    await update(ref(hostDb, "rooms/ABCD"), {
      status: "live",
      phase: "round3",
      round: 3,
      prompt: "Dice roll",
      gameIndex: 0,
    });
    await seen;
  });
  await step("host marks picture misses", () =>
    assertSucceeds(update(ref(hostDb, "rooms/ABCD/round2/pictures"), { misses: { t1: 1 } })),
  );
  await step("host marks candy cane counts", () =>
    assertSucceeds(update(ref(hostDb, "rooms/ABCD/round2/candy"), { counts: { t1: 0, t2: 5 } })),
  );
  await step("host cannot mark more than 5 candy canes", () =>
    assertFails(set(ref(hostDb, "rooms/ABCD/round2/candy/counts/t1"), 6)),
  );
  await step("player cannot mark candy cane counts", () =>
    assertFails(set(ref(playerDb, "rooms/ABCD/round2/candy/counts/t1"), 3)),
  );
  await step("host marks dice counts", () =>
    assertSucceeds(update(ref(hostDb, "rooms/ABCD/round2/dice"), { counts: { t1: 0, t2: 7 } })),
  );
  await step("host cannot mark more than 7 dice matches", () =>
    assertFails(set(ref(hostDb, "rooms/ABCD/round2/dice/counts/t1"), 8)),
  );
  await step("player cannot mark dice counts", () =>
    assertFails(set(ref(playerDb, "rooms/ABCD/round2/dice/counts/t1"), 3)),
  );
  await step("host starts a bomb timer", () =>
    assertSucceeds(set(ref(hostDb, "rooms/ABCD/timer"), {
      durationMs: 120000,
      remainingMs: 120000,
      running: true,
      startedAt: Date.now(),
      ended: false,
    })),
  );
  await step("player cannot write the timer", () =>
    assertFails(set(ref(playerDb, "rooms/ABCD/timer"), {
      durationMs: 1000,
      remainingMs: 1000,
      running: false,
    })),
  );
  await step("host moves to the seventh drawing", () =>
    assertSucceeds(update(ref(hostDb, "rooms/ABCD"), {
      "round2/pictionary/pictionaryIndex": 6,
      "round2/pictionary/winnerTeams": null,
      "round2/pictionary/pictionaryRoundGranted": null,
    })),
  );
  await step("host marks a group that guessed the drawing", () =>
    assertSucceeds(set(ref(hostDb, "rooms/ABCD/round2/pictionary/winnerTeams/t1"), true)),
  );
  await step("player cannot mark their own group as a winner", () =>
    assertFails(set(ref(playerDb, "rooms/ABCD/round2/pictionary/winnerTeams/t1"), true)),
  );
  await step("host grants loyal intel", () =>
    assertSucceeds(set(ref(hostDb, `secrets/ABCD/agents/${PLAYER_ONE}/loyals/${PLAYER_TWO}`), true)),
  );
  await step("player cannot grant themselves loyal intel", () =>
    assertFails(set(ref(playerDb, `secrets/ABCD/agents/${PLAYER_ONE}/loyals/${PLAYER_TWO}`), true)),
  );
  await step("player cannot rewrite their own role", () =>
    assertFails(set(ref(playerDb, `secrets/ABCD/agents/${PLAYER_ONE}/role`), "double")),
  );
  await step("host opens the hunt", () =>
    assertSucceeds(update(ref(hostDb, "rooms/ABCD"), {
      huntOpen: true,
      prompt: "Name the 1 double agent",
    })),
  );
  await step("player locks hunt guesses", () =>
    assertSucceeds(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}/huntGuesses`), { [PLAYER_TWO]: true })),
  );
  await step("player can name themselves in hunt guesses", () =>
    assertSucceeds(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}/huntGuesses`), { [PLAYER_ONE]: true })),
  );
  await step("player cannot read public doubles during the hunt", async () => {
    const snap = await get(ref(playerDb, "rooms/ABCD/reveal"));
    if (snap.exists()) throw new Error("reveal leaked during round 3");
  });
  await step("host opens voting", () =>
    assertSucceeds(update(ref(hostDb, "rooms/ABCD"), {
      status: "live",
      phase: "vote",
      round: 3,
      prompt: "Pick your top 3 in each category. You cannot vote for yourself",
    })),
  );
  await step("player cannot vote with a single pick", () =>
    assertFails(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}/votes`), {
      dressed: PLAYER_TWO,
      actor: PLAYER_TWO,
      cover: PLAYER_TWO,
    })),
  );
  await step("player cannot vote for themselves", () =>
    assertFails(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}/votes`), {
      dressed: [PLAYER_ONE, PLAYER_TWO, "player-three"],
      actor: [PLAYER_TWO, "player-three", "player-four"],
      cover: [PLAYER_TWO, "player-three", "player-four"],
    })),
  );
  await step("player cannot pick more than 3 spies", () =>
    assertFails(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}/votes`), {
      dressed: [PLAYER_TWO, "player-three", "player-four", "player-five"],
      actor: [PLAYER_TWO, "player-three", "player-four"],
      cover: [PLAYER_TWO, "player-three", "player-four"],
    })),
  );
  await step("player submits top 3 votes", () =>
    assertSucceeds(set(ref(playerDb, `rooms/ABCD/players/${PLAYER_ONE}/votes`), {
      dressed: [PLAYER_TWO, "player-three", "player-four"],
      actor: [PLAYER_TWO, "player-three", "player-four"],
      cover: [PLAYER_TWO, "player-three", "player-four"],
    })),
  );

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

  await step("host creates a lobby for removal", () =>
    assertSucceeds(set(ref(hostDb, "rooms/WXYZ"), roomBody(HOST))),
  );
  await step("player joins the removal lobby", () =>
    assertSucceeds(set(ref(playerDb, `rooms/WXYZ/players/${PLAYER_ONE}`), playerBody("Amber Room"))),
  );
  await step("player cannot remove another player", () =>
    assertFails(set(ref(otherDb, `rooms/WXYZ/players/${PLAYER_ONE}`), null)),
  );
  await step("host can remove a lobby player", () =>
    assertSucceeds(set(ref(hostDb, `rooms/WXYZ/players/${PLAYER_ONE}`), null)),
  );
} finally {
  await testEnv.cleanup();
}

if (process.exitCode) process.exit(process.exitCode);
