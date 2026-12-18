// build-stamp data: STUDENT_TAG · AI_MODE · short commit · server UTC time (+ GPU box instance id in GPU mode: Modal sandbox id)
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

function readCommit() {
  if (process.env.GIT_COMMIT) return process.env.GIT_COMMIT.slice(0, 7);
  const dir = process.env.GIT_DIR_MOUNT || "/repo-git";
  try {
    const head = readFileSync(path.join(dir, "HEAD"), "utf8").trim();
    if (!head.startsWith("ref:")) return head.slice(0, 7);
    const ref = head.slice(4).trim();
    const loose = path.join(dir, ref);
    if (existsSync(loose)) return readFileSync(loose, "utf8").trim().slice(0, 7);
    const packed = readFileSync(path.join(dir, "packed-refs"), "utf8");
    const line = packed.split("\n").find((l) => l.endsWith(` ${ref}`));
    if (line) return line.slice(0, 7);
  } catch {
    // no git metadata mounted
  }
  return "nogit";
}

export function stamp() {
  return {
    tag: process.env.STUDENT_TAG || "hw-77a-x7du74",
    aiMode: process.env.AI_MODE || "mock",
    commit: readCommit(),
    utc: new Date().toISOString(),
    instanceId: process.env.AI_MODE === "gpu" ? process.env.GPU_INSTANCE_ID || process.env.VAST_INSTANCE_ID || "" : "",
  };
}
