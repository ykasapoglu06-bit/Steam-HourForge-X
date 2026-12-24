import { spawnSync } from "node:child_process";
import {
  closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import type { AuthResult } from "./auth.js";

export type TokenStorage = "available" | "protected" | "unsupported" | "unavailable";
type Protection = { protect(text: string): string; unprotect(data: string): string };
const FORMAT = "hourforge.dpapi.current-user.v1";
type Sealed = { format: typeof FORMAT; data: string | null };
type Entry = AuthResult | Sealed | null;

// The command is fixed. Neither the account name nor the token is put on
// the command line. Use ASCII on both pipes regardless of Windows code page.
function dpapi(operation: "Protect" | "Unprotect", input: string): string {
  const root = process.env.SystemRoot || "C:\\Windows";
  const exe = join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const command = [
    "$ErrorActionPreference = 'Stop'",
    "Add-Type -AssemblyName System.Security",
    "$bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())",
    "$scope = [System.Security.Cryptography.DataProtectionScope]::CurrentUser",
    "$result = [System.Security.Cryptography.ProtectedData]::" + operation + "($bytes, $null, $scope)",
    "[Console]::Out.Write([Convert]::ToBase64String($result))",
  ].join("\n");
  const result = spawnSync(exe, ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", command], {
    input, encoding: "utf8", windowsHide: true, maxBuffer: 128 * 1024, timeout: 10_000,
    env: { SystemRoot: root, WINDIR: root, TEMP: process.env.TEMP, TMP: process.env.TMP },
    stdio: ["pipe", "pipe", "ignore"],
  });
  if (result.error || result.status !== 0 || !result.stdout ||
      Buffer.from(result.stdout, "base64").toString("base64") !== result.stdout) throw new Error();
  return result.stdout;
}

const windows: Protection | null = process.platform === "win32" ? {
  protect: text => dpapi("Protect", Buffer.from(text, "utf8").toString("base64")),
  unprotect: data => Buffer.from(dpapi("Unprotect", data), "base64").toString("utf8"),
} : null;

function readSource(path: string): string {
  try { return readFileSync(path, "utf8"); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw error;
  }
}

function login(value: unknown): AuthResult {
  const item = value as AuthResult;
  if (typeof item?.refreshToken !== "string" || !item.refreshToken ||
      (item.accountName !== undefined && typeof item.accountName !== "string")) throw new Error();
  return { refreshToken: item.refreshToken, accountName: item.accountName };
}

function parse(source: string): Entry {
  const text = source.trim();
  if (!text) return null;
  // Only the legacy bare token can bypass JSON decoding. A damaged or newer
  // envelope must never be sent to Steam or replaced with a plaintext token.
  if (/^[A-Za-z0-9._~+\/=-]+$/.test(text)) return { refreshToken: text };
  const item = JSON.parse(text);
  if (item?.format === FORMAT && (item.data === null || (typeof item.data === "string" && item.data))) {
    return { format: FORMAT, data: item.data };
  }
  if (Object.keys(item).some(key => key !== "refreshToken" && key !== "accountName")) throw new Error();
  return login(item);
}

function sealed(entry: Entry): entry is Sealed {
  return entry !== null && "format" in entry;
}

// Never propagate JSON excerpts, filesystem paths or bridge diagnostics.
function safely<T>(work: () => T): T {
  try { return work(); }
  catch { throw new Error("TOKEN_UNAVAILABLE"); }
}

export class TokenVault {
  // Status polling must not start a PowerShell process or retain plaintext.
  private checked = new Map<string, { data: string; ok: boolean }>();
  constructor(private readonly protection: Protection | null = windows) {}

  private open(path: string, entry: Entry): AuthResult | null {
    if (!sealed(entry)) return entry;
    if (!this.protection) throw new Error();
    if (entry.data === null) return null;
    const check = { data: entry.data, ok: false };
    this.checked.set(path, check);
    const value = JSON.parse(this.protection.unprotect(entry.data));
    if (value.slot !== basename(path).toLowerCase()) throw new Error();
    const result = value.saved === null ? null : login(value.saved);
    check.ok = true;
    return result;
  }

  status(path: string): TokenStorage {
    try {
      const entry = parse(readSource(path));
      if (!sealed(entry)) return this.protection ? "available" : "unsupported";
      if (!this.protection) return "unavailable";
      if (entry.data !== null) {
        const check = this.checked.get(path);
        if (check?.data !== entry.data) this.open(path, entry);
        else if (!check.ok) return "unavailable";
      }
      return "protected";
    } catch { return "unavailable"; }
  }

  read(path: string): AuthResult | null {
    return safely(() => this.open(path, parse(readSource(path))));
  }

  save(path: string, saved: AuthResult): void {
    safely(() => {
      const source = readSource(path);
      const entry = parse(source);
      // Do not overwrite a session belonging to another Windows profile.
      if (sealed(entry)) this.open(path, entry);
      this.commit(path, source, login(saved), sealed(entry));
    });
  }

  migrate(path: string, enabled: boolean, confirmed: boolean): TokenStorage {
    if (typeof enabled !== "boolean") throw new Error("INVALID_SETTINGS");
    if (confirmed !== true) throw new Error("TOKEN_CONFIRM_REQUIRED");
    if (!this.protection) throw new Error("TOKEN_UNSUPPORTED");
    return safely(() => {
      const source = readSource(path);
      const entry = parse(source);
      const saved = this.open(path, entry);
      if (enabled !== sealed(entry)) this.commit(path, source, saved, enabled);
      return enabled ? "protected" : "available";
    });
  }

  clear(path: string): void {
    safely(() => {
      rmSync(path + ".tmp", { force: true });
      const source = readSource(path);
      if (!source) return;
      // Logout must be possible even if the original Windows key is gone.
      // Preserve the opt-in for the next sign-in without retaining any token.
      let protectedSlot = true;
      try { protectedSlot = sealed(parse(source)); } catch { /* fail closed */ }
      this.commit(path, source, null, protectedSlot, true);
    });
  }

  private commit(path: string, source: string, saved: AuthResult | null, protect: boolean, clear = false) {
    const entry: Entry = protect ? {
      format: FORMAT,
      data: clear ? null : this.protection!.protect(JSON.stringify({ slot: basename(path).toLowerCase(), saved })),
    } : saved;
    const serialized = entry ? JSON.stringify(entry) : "";
    mkdirSync(dirname(path), { recursive: true });
    const temp = path + ".tmp";
    const fd = openSync(temp, "wx", 0o600);
    try {
      try {
        writeFileSync(fd, serialized, "utf8");
        fsyncSync(fd);
      } finally { closeSync(fd); }
      // Verify the staged file through the actual reader before replacing
      // the original. Nothing is copied to a backup during either direction.
      const staged = readFileSync(temp, "utf8");
      if (staged !== serialized) throw new Error();
      if (!clear) {
        const checked = this.open(path, parse(staged));
        if (checked?.refreshToken !== saved?.refreshToken || checked?.accountName !== saved?.accountName) {
          throw new Error();
        }
      }
      if (readSource(path) !== source) throw new Error();
      renameSync(temp, path);
      if (!protect || clear) this.checked.delete(path);
    } catch (error) {
      rmSync(temp, { force: true });
      throw error;
    }
  }
}

export const tokenVault = new TokenVault();
