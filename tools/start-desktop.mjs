// Both native launchers own the input pipe. EOF also covers a launcher crash.
process.stdin.once("end", () => process.exit(0));
process.stdin.resume();
await import("./studio.js");
