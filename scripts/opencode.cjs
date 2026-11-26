const { mkdirSync, writeFileSync } = require("node:fs");
const { resolve, join } = require("node:path");
const { spawn } = require("node:child_process");

// Keep OpenCode's state inside this project; the user's global config is inaccessible here.
const configRoot = resolve(".opencode/runtime/config");
mkdirSync(join(configRoot, "opencode"), { recursive: true });
writeFileSync(join(configRoot, "opencode/.ponytail-active"), "full");
const env = {
  ...process.env,
  XDG_CONFIG_HOME: configRoot,
  PONYTAIL_DEFAULT_MODE: "full",
  XDG_DATA_HOME: resolve(".opencode/runtime/data"),
  XDG_CACHE_HOME: resolve(".opencode/runtime/cache"),
  XDG_STATE_HOME: resolve(".opencode/runtime/state"),
};
const child =
  process.platform === "win32"
    ? spawn(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", "opencode"], {
        stdio: "inherit",
        env,
      })
    : spawn("opencode", [], { stdio: "inherit", env });
child.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
