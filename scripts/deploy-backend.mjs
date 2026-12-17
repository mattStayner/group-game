import { spawnSync } from "node:child_process";

const projects = {
  test: "funfollowme-group-game-test",
  production: "funfollowme-group-game-prod",
};

const branch = process.env.BRANCH ?? "";
const context = process.env.CONTEXT ?? "";

const target =
  context === "production" || branch === "production"
    ? "production"
    : branch === "test"
      ? "test"
      : null;

if (!target) {
  console.log(`Skipping Firebase deploy for branch "${branch || "local"}".`);
  process.exit(0);
}

if (!process.env.FIREBASE_TOKEN) {
  console.error("FIREBASE_TOKEN is required to deploy Realtime Database rules and Auth.");
  process.exit(1);
}

const project = projects[target];
console.log(`Deploying database rules and Auth to ${project}.`);

const result = spawnSync(
  "npx",
  [
    "-y",
    "firebase-tools@latest",
    "deploy",
    "--only",
    "database,auth",
    "--project",
    project,
    "--non-interactive",
  ],
  { stdio: "inherit", shell: process.platform === "win32" },
);

process.exit(result.status ?? 1);
