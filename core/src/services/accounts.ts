import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, delimiter } from "node:path";
import { createInterface } from "node:readline";
import { z } from "zod";

export const provider = z.enum(["Codex", "Claude"]);
export const reasoningEffort = z.enum([
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
  "ultra",
  "persistent",
]);
export type Provider = z.infer<typeof provider>;
export type Identity = { model: Provider; email: string };
export type Availability = {
  model: Provider;
  email?: string;
  status: "missing" | "signed-out" | "ready" | "unavailable";
};
const windows = process.platform === "win32";
function executable(model: Provider) {
  const filename = model.toLowerCase() + (windows ? ".exe" : "");
  const folders = [
    ...(process.env.PATH ?? "").split(delimiter),
    join(homedir(), ".local", "bin"),
  ];
  if (windows && model === "Codex") {
    const triple =
      process.arch === "arm64"
        ? "aarch64-pc-windows-msvc"
        : "x86_64-pc-windows-msvc";
    const npmBin = join(
      process.env.APPDATA ?? homedir(),
      "npm",
      "node_modules",
      "@openai",
      "codex",
      "node_modules",
      "@openai",
      "codex-win32-" + process.arch,
      "vendor",
      triple,
      "bin",
    );
    // Prefer the active editor's model catalog over a stale global npm copy.
    const extensions = join(
      homedir(),
      ".vscode",
      "extensions",
      "openai.chatgpt-",
    );
    const editorBin = folders.find(
      (dir) =>
        dir.toLowerCase().startsWith(extensions.toLowerCase()) &&
        existsSync(join(dir, filename)),
    );
    const npmIndex = folders.findIndex(
      (dir) => dir.toLowerCase() === npmBin.toLowerCase(),
    );
    if (editorBin && npmIndex >= 0) folders[npmIndex] = editorBin;
    folders.push(npmBin);
  }
  return folders
    .filter(Boolean)
    .map((dir) => join(dir, filename))
    .find((path) => existsSync(path));
}
export function launch(
  model: Provider,
  args: string[],
  timeout: number,
  signal?: AbortSignal,
  cwd = tmpdir(),
) {
  const binary = executable(model);
  if (!binary) throw Error(model + " is not installed.");
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) =>
      /^(path|pathext|home|userprofile|appdata|localappdata|systemroot|windir|comspec|tmp|temp|username|lang|shell|codex_home|claude_config_dir|xdg_config_home|xdg_runtime_dir|dbus_session_bus_address|ssl_cert_file|node_extra_ca_certs|https_proxy|no_proxy)$/i.test(
        name,
      ),
    ),
  );
  return spawn(binary, args, {
    cwd,
    env,
    windowsHide: true,
    timeout,
    signal,
    stdio: ["pipe", "pipe", "ignore"],
  });
}

const email = z.email().transform((value) => value.toLowerCase());
export function verifyIdentity(model: Provider, result: unknown): Availability {
  const account =
    model === "Codex"
      ? z.object({ type: z.literal("chatgpt"), email }).safeParse(result)
      : z
          .object({
            loggedIn: z.literal(true),
            authMethod: z.literal("claude.ai"),
            email,
          })
          .safeParse(result);
  return account.success
    ? { model, email: account.data.email, status: "ready" }
    : { model, status: "signed-out" };
}

async function readCodex(method: "account/read" | "model/list") {
  const cli = launch(
    "Codex",
    ["app-server", "-c", 'forced_login_method="chatgpt"'],
    method === "model/list" ? 4000 : 12000,
  );
  const lines = createInterface({ input: cli.stdout });
  cli.on("error", () => lines.close());
  cli.stdin.on("error", () => lines.close());
  function send(message: object) {
    cli.stdin.write(JSON.stringify(message) + "\n");
  }
  try {
    send({
      method: "initialize",
      id: 1,
      params: {
        clientInfo: { name: "filmrail", title: "Filmrail", version: "1.0.0" },
      },
    });
    for await (const line of lines) {
      const message = JSON.parse(line);
      if (message.error) break;
      if (message.id === 1) {
        send({ method: "initialized", params: {} });
        send({
          method,
          id: 2,
          params:
            method === "account/read"
              ? { refreshToken: false }
              : { limit: 100 },
        });
      }
      if (message.id === 2) return message.result;
    }
    throw Error("Codex did not respond.");
  } finally {
    lines.close();
    cli.stdin.end();
    cli.kill();
  }
}

export async function codexReasoning() {
  try {
    const { data } = await readCodex("model/list");
    const model = data.find((entry: { isDefault: boolean }) => entry.isDefault);
    if (!model) return;
    const levels = reasoningEffort.options.filter((level) =>
      model.supportedReasoningEfforts.some(
        (item: { reasoningEffort: string }) => item.reasoningEffort === level,
      ),
    );
    return {
      model: model.model as string,
      defaultLevel: model.defaultReasoningEffort as string,
      levels,
    };
  } catch {
    // Model discovery is optional. A failed lookup must never block sign-in.
    return;
  }
}

async function readClaude() {
  const cli = launch("Claude", ["auth", "status"], 12000);
  const output = await new Promise<string>((resolve, reject) => {
    let text = "";
    cli.stdout.on("data", (chunk) => (text += chunk));
    cli.on("error", reject);
    cli.on("close", () => resolve(text));
    cli.stdin.end();
  });
  return JSON.parse(output);
}
async function probeAccount(model: Provider): Promise<Availability> {
  if (!executable(model)) return { model, status: "missing" };
  try {
    return verifyIdentity(
      model,
      model === "Codex"
        ? (await readCodex("account/read"))?.account
        : await readClaude(),
    );
  } catch {
    return { model, status: "unavailable" };
  }
}
export async function retryProbe(
  read: () => Promise<Availability>,
  delay = 300,
) {
  for (let attempt = 0; ; attempt++) {
    const result = await read();
    if (result.status !== "unavailable" || attempt === 2) return result;
    await new Promise((resolve) => setTimeout(resolve, delay * (attempt + 1)));
  }
}
const checks = new Map<Provider, Promise<Availability>>();
export function inspectAccount(model: Provider) {
  const active = checks.get(model);
  if (active) return active;
  const check = retryProbe(() => probeAccount(model)).finally(() =>
    checks.delete(model),
  );
  checks.set(model, check);
  return check;
}
export function accountIssue(result: Availability, email: string) {
  if (result.status === "unavailable")
    return (
      "Could not verify " +
      result.model +
      " after three attempts. Retry when the CLI responds."
    );
  if (result.status !== "ready" || !result.email)
    return "Sign in to " + result.model + " and reconnect to continue.";
  if (result.email !== email)
    return "The signed-in account changed. Reconnect before editing.";
}
export async function connectedAccounts() {
  return Promise.all(provider.options.map(inspectAccount));
}
