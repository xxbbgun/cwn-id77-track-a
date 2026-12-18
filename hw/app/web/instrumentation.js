// Runs once when the Next.js server starts: create the schema, seed users, start the Dispatcher.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { initDb } = await import("./lib/db.js");
  const { startDispatcher } = await import("./lib/dispatcher.js");
  const start = async () => {
    try {
      await initDb();
      startDispatcher();
      globalThis.__rcReady = true;
      console.log("[roadcount] ready");
    } catch (e) {
      console.error("[roadcount] init failed, retrying in 3s:", e.message);
      setTimeout(start, 3000);
    }
  };
  start();
}
