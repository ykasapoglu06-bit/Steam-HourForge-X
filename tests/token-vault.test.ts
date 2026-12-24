import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TokenVault } from "../src/token-vault.js";

const folders: string[] = [];
afterEach(() => {
  for (const path of folders.splice(0)) rmSync(path, { recursive: true, force: true });
});

// Tests can simulate a second Windows identity and failed readback on all OSes.
function fixture() {
  const folder = mkdtempSync(join(tmpdir(), "hourforge-vault-"));
  folders.push(folder);
  const path = join(folder, "profile.txt");
  const values = new Map<string, string>();
  const provider = {
    protect: vi.fn((text: string) => {
      const id = "opaque-" + values.size;
      values.set(id, text);
      return id;
    }),
    unprotect: vi.fn((id: string) => {
      const text = values.get(id);
      if (!text) throw new Error("private Windows details");
      return text;
    }),
  };
  return { folder, path, provider, vault: new TokenVault(provider) };
}

const login = { refreshToken: "synthetic-session", accountName: "test-user" };

describe("saved login protection", () => {
  it("requires confirmation both ways and round-trips a legacy bare token", () => {
    const { path, folder, provider, vault } = fixture();
    writeFileSync(path, "legacy.token.parts\r\n");
    expect(() => vault.migrate(path, true, false)).toThrow("TOKEN_CONFIRM_REQUIRED");
    expect(provider.protect).not.toHaveBeenCalled();
    expect(readFileSync(path, "utf8")).toBe("legacy.token.parts\r\n");
    expect(vault.migrate(path, true, true)).toBe("protected");
    expect(readFileSync(path, "utf8")).not.toContain("legacy.token.parts");
    expect(vault.status(path)).toBe("protected");
    expect(vault.status(path)).toBe("protected");
    expect(provider.unprotect).toHaveBeenCalledOnce();
    expect(vault.read(path)).toEqual({ refreshToken: "legacy.token.parts" });
    expect(() => vault.migrate(path, false, false)).toThrow("TOKEN_CONFIRM_REQUIRED");
    expect(vault.migrate(path, false, true)).toBe("available");
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ refreshToken: "legacy.token.parts" });
    expect(readdirSync(folder)).toEqual(["profile.txt"]);
  });

  it("protects future logins, renewals and the next login after logout", () => {
    const { path, folder, provider, vault } = fixture();
    vault.migrate(path, true, true);
    expect(vault.read(path)).toBeNull();
    vault.save(path, login);
    const restarted = new TokenVault(provider);
    expect(restarted.read(path)).toEqual(login);
    restarted.save(path, { ...login, refreshToken: "renewed" });
    expect(readFileSync(path, "utf8")).not.toMatch(/renewed|test-user|synthetic-session/);
    expect(vault.read(path)?.refreshToken).toBe("renewed");
    vault.clear(path);
    expect(vault.status(path)).toBe("protected");
    expect(vault.read(path)).toBeNull();
    expect(readFileSync(path, "utf8")).not.toContain("opaque");
    vault.save(path, login);
    expect(readFileSync(path, "utf8")).not.toMatch(/test-user|synthetic-session/);
    expect(readdirSync(folder)).toEqual(["profile.txt"]);
  });

  it("leaves the original byte-for-byte intact if verifying the staged data fails", () => {
    const { path, folder, provider, vault } = fixture();
    const original = JSON.stringify(login, null, 2);
    writeFileSync(path, original);
    provider.unprotect.mockReturnValueOnce(JSON.stringify({ slot: "profile.txt", saved: { ...login, refreshToken: "wrong" } }));
    expect(() => vault.migrate(path, true, true)).toThrow("TOKEN_UNAVAILABLE");
    expect(readFileSync(path, "utf8")).toBe(original);
    expect(readdirSync(folder)).toEqual(["profile.txt"]);
    expect(vault.migrate(path, true, true)).toBe("protected");
    const protectedSource = readFileSync(path, "utf8");
    provider.protect.mockImplementationOnce(() => { throw new Error("private details"); });
    expect(() => vault.save(path, { refreshToken: "replacement" })).toThrow("TOKEN_UNAVAILABLE");
    expect(readFileSync(path, "utf8")).toBe(protectedSource);
    expect(vault.read(path)).toEqual(login);
  });

  it("does not overwrite an unrelated file or a concurrently renewed login", () => {
    const { path, provider, vault } = fixture();
    vault.save(path, login);
    writeFileSync(path + ".tmp", "unrelated");
    expect(() => vault.migrate(path, true, true)).toThrow("TOKEN_UNAVAILABLE");
    expect(readFileSync(path + ".tmp", "utf8")).toBe("unrelated");
    expect(vault.read(path)).toEqual(login);
    rmSync(path + ".tmp");
    const unprotect = provider.unprotect.getMockImplementation()!;
    provider.unprotect.mockImplementationOnce((id) => {
      writeFileSync(path, "concurrent-session");
      return unprotect(id);
    });
    expect(() => vault.migrate(path, true, true)).toThrow("TOKEN_UNAVAILABLE");
    expect(readFileSync(path, "utf8")).toBe("concurrent-session");
    expect(existsSync(path + ".tmp")).toBe(false);
  });

  it("rejects a different Windows user, a copied slot and unsupported OS without fallback", () => {
    const { path, folder, vault } = fixture();
    const foreign = fixture().vault;
    const other = join(folder, "other.txt");
    const unsupported = new TokenVault(null);
    expect(unsupported.status(path)).toBe("unsupported");
    expect(() => unsupported.migrate(path, true, true)).toThrow("TOKEN_UNSUPPORTED");
    vault.save(path, login);
    vault.migrate(path, true, true);
    const protectedSource = readFileSync(path, "utf8");
    writeFileSync(other, protectedSource);
    expect(() => vault.read(other)).toThrow("TOKEN_UNAVAILABLE");
    expect(() => foreign.migrate(path, false, true)).toThrow("TOKEN_UNAVAILABLE");
    for (const instance of [foreign, unsupported]) {
      expect(instance.status(path)).toBe("unavailable");
      expect(() => instance.read(path)).toThrow("TOKEN_UNAVAILABLE");
      expect(() => instance.save(path, login)).toThrow("TOKEN_UNAVAILABLE");
      expect(readFileSync(path, "utf8")).toBe(protectedSource);
    }
    foreign.clear(path);
    expect(foreign.read(path)).toBeNull();
    expect(foreign.status(path)).toBe("protected");
  });

  it.each(['{"format":', '{"format":"unknown","refreshToken":"private"}', '{"refreshToken":42}'])(
    "rejects damaged or unknown JSON records without disclosing input",
    source => {
      const { path, vault } = fixture();
      writeFileSync(path, source);
      expect(vault.status(path)).toBe("unavailable");
      expect(() => vault.read(path)).toThrow(/^TOKEN_UNAVAILABLE$/);
      expect(() => vault.save(path, login)).toThrow(/^TOKEN_UNAVAILABLE$/);
      expect(() => vault.migrate(path, true, true)).toThrow(/^TOKEN_UNAVAILABLE$/);
      expect(readFileSync(path, "utf8")).toBe(source);
    },
  );
});
