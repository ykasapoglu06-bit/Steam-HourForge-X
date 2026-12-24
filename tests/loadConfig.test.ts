import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

vi.mock("dotenv", () => ({
  default: {
    config: vi.fn(),
  },
}));

vi.mock("fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("fs")>();
  return {
    ...actual,
    existsSync: vi.fn((path) =>
      path === "config.json" ? false : actual.existsSync(path),
    ),
  };
});

import { loadConfig, type AccountConfig } from "../src/config.js";
import * as fs from "fs";

describe("loadConfig()", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
    delete process.env.ACCOUNT_NAME;
    delete process.env.PASSWORD;
    delete process.env.GAMES;
    delete process.env.SHARED_SECRET;
    delete process.env.PERSONA;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = originalEnv;
  });
  it('reloads environment credentials only for the matching saved record',()=>{
    process.env.ACCOUNT_NAME='demo';
    process.env.PASSWORD='secret';
    process.env.SHARED_SECRET='fixture';
    vi.mocked(fs.existsSync).mockReturnValueOnce(true);
    vi.spyOn(fs,'readFileSync').mockReturnValueOnce(JSON.stringify({accounts:[
      {name:'env-main',accountName:'demo',useEnvCredentials:true,games:[440]},
      {name:'other',accountName:'another',useEnvCredentials:true,games:[440]}
    ]}));
    const [main,other]=loadConfig().accounts;
    expect(main).toMatchObject({password:'secret',sharedSecret:'fixture'});
    expect(other?.password).toBeUndefined();
    expect(other?.sharedSecret).toBeUndefined();
  });

  it("starts a new installation with a full-library account and an interactive credential form", () => {
    const config=loadConfig();
    expect(config.accounts[0]!.games).toEqual(['ALL']);
    expect(config.accounts[0]!.loginMethod).toBe('credentials');
    expect(config.accounts[0]!.password).toBeUndefined();
  });

  it("loads config in QR mode when GAMES is set without credentials", () => {
    process.env.GAMES = "440,730";
    const config = loadConfig();

    expect(config.accounts).toHaveLength(1);
    const account = config.accounts[0] as AccountConfig;
    expect(account.name).toBe("default");
    expect(account.loginMethod).toBe("qr");
    expect(account.games).toEqual([440, 730]);
  });

  it("loads config in credentials mode when credentials and GAMES are set", () => {
    process.env.ACCOUNT_NAME = "testuser";
    process.env.PASSWORD = "testpass";
    process.env.GAMES = "440,CustomGame,730";
    process.env.PERSONA = "1";
    process.env.SHARED_SECRET = "secret123";

    const config = loadConfig();
    expect(config.accounts).toHaveLength(1);
    const account = config.accounts[0] as AccountConfig;
    expect(account.name).toMatch(/^env-[a-f0-9]{32}$/);
    expect(account.useEnvCredentials).toBe(true);
    expect(account.accountName).toBe("testuser");
    expect(account.password).toBe("testpass");
    expect(account.sharedSecret).toBe("secret123");
    expect(account.persona).toBe(1);
    expect(account.loginMethod).toBe("credentials");
    expect(account.games).toEqual([440, "CustomGame", 730]);
  });

  it("throws error when ACCOUNT_NAME is provided without PASSWORD", () => {
    process.env.ACCOUNT_NAME = "testuser";
    process.env.GAMES = "440";

    expect(() => loadConfig()).toThrow(
      "Both ACCOUNT_NAME and PASSWORD are required, or omit both for QR login."
    );
  });
  it('isolates saved tokens and caches when switching environment accounts on the same data directory',()=>{
    process.env.GAMES='440';
    process.env.PASSWORD='demo';
    process.env.ACCOUNT_NAME='first';
    const first=loadConfig().accounts[0]!;
    process.env.ACCOUNT_NAME='second';
    const second=loadConfig().accounts[0]!;
    expect(first.name).not.toBe(second.name);
    process.env.ACCOUNT_NAME='FIRST';
    expect(loadConfig().accounts[0]!.name).toBe(first.name);
  });
});
