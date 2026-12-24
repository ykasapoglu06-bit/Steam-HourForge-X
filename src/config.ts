import { readFileSync, existsSync } from "fs";
import { createHash } from "node:crypto";
import { z } from "zod";
import dotenv from "dotenv";
import { log } from "./logger.js";
import { MAX_SIMULTANEOUS_GAMES } from "./all-games.js";

const MAX_SAVED_GAME_IDS = 5000;

const GameOrder=z.array(z.number().int().positive().max(2147483647)).max(50000);
const Profile=z.object({
  priorityGames:GameOrder.max(MAX_SIMULTANEOUS_GAMES), gameOrder:GameOrder, rotationMinutes:z.number().int().min(5).max(240),
  farmingMode:z.enum(['hours','cards','fixed']), balancedRotation:z.boolean()
}).strict();
export const AccountSchema = z.object({
  // This local ID is also used as a token filename and Steam cache folder.
  name: z.string().min(1).regex(/^[^<>:"/\\|?*\x00-\x1f]+$/)
    .regex(/^(?!(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)).*[^. ]$/i),
  label: z.string().trim().min(1).max(48).optional(),
  accountName: z.string().min(1).optional(),
  useEnvCredentials: z.boolean().optional(),
  password: z.string().min(1).optional(),
  sharedSecret: z.string().optional(),
  games: z
    .array(z.union([z.number().int().positive(), z.string().min(1)]))
    .min(1, "At least one game is required")
    .max(MAX_SAVED_GAME_IDS)
    .refine(games => games.length <= MAX_SIMULTANEOUS_GAMES ||
      games.every(id => typeof id === "number" && id <= 2147483647),
      "Large game lists require numeric Steam AppIDs"),
  persona: z.number().int().min(0).max(7).default(1),
  enabled: z.boolean().default(true),
  loginMethod: z.enum(["credentials", "qr"]).default("credentials"),
  manualPaused: z.boolean().default(false),
  hourGoals: z.record(z.string().regex(/^[1-9]\d{0,9}$/),z.number().int().min(1).max(60000000)).default({}),
  farmingMode: z.enum(["hours", "cards", "fixed"]).default("hours"),
  priorityGames: z.array(z.number().int().positive()).max(MAX_SIMULTANEOUS_GAMES).default([]),
  rotationMinutes: z.number().int().min(5).max(240).default(30),
  balancedRotation: z.boolean().default(false),
  gameOrder: GameOrder.default([]),
  customProfile: Profile.optional(),
  goalPace:z.record(z.string().regex(/^[1-9]\d{0,9}$/),z.number().int().min(1).max(1440)).default({}),
  manualGames: z.array(z.object({ appid: z.number().int().positive().max(2147483647), name: z.string().min(1).max(200) })).max(500).default([]),
});

export const ConfigSchema = z.object({
  accounts: z.array(AccountSchema).max(20),
  settings: z
    .object({
      logOnIntervalMs: z.number().positive().default(600_000),
      refreshGamesIntervalMs: z.number().positive().default(300_000),
      minRequestGapMs: z.number().positive().default(60_000),
      qrLoginTimeoutMs: z.number().positive().default(120_000),
      dataDirectory: z.string().default("data"),
    })
    .prefault({}),
}).superRefine((config, ctx) => {
  const accountNames = new Set<string>();
  const steamAccountNames = new Set<string>();

  config.accounts.forEach((account, index) => {
    const localKey=account.name.toLowerCase();
    if (accountNames.has(localKey)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["accounts", index, "name"],
        message: "Account names must be unique",
      });
    }
    accountNames.add(localKey);

    if (account.accountName) {
      const normalized = account.accountName.toLowerCase();
      if (steamAccountNames.has(normalized)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["accounts", index, "accountName"],
          message: `Steam account "${account.accountName}" is configured more than once`,
        });
      }
      steamAccountNames.add(normalized);
    }
  });
});

export type AccountConfig = z.infer<typeof AccountSchema>;
export type AppConfig = z.infer<typeof ConfigSchema>;

export function environmentId(accountName: string): string {
  const key=accountName.trim().toLowerCase();
  return 'env-'+createHash('sha256').update(key).digest('hex').slice(0,32);
}

export const AccountPreferencesSchema = z.object({
  label: z.string().trim().min(1).max(48),
  priorityGames: z.array(z.number().int().positive()).max(MAX_SIMULTANEOUS_GAMES),
  rotationMinutes: z.number().int().min(5).max(240),
  balancedRotation: z.boolean().optional(),
  gameOrder: GameOrder.optional(),
}).strict();
export type AccountPreferences = z.infer<typeof AccountPreferencesSchema>;

export function loadConfig(): AppConfig {
  dotenv.config();
  const { ACCOUNT_NAME, PASSWORD, GAMES, SHARED_SECRET, PERSONA } = process.env;

  if (existsSync("config.json")) {
    log.debug("Loading config from config.json");
    const raw = JSON.parse(readFileSync("config.json", "utf-8"));
    const config = ConfigSchema.parse(raw);
    for (const account of config.accounts) {
      if (!account.useEnvCredentials) continue;
      const matches = ACCOUNT_NAME && account.accountName === ACCOUNT_NAME;
      account.password = matches && PASSWORD || undefined;
      account.sharedSecret = matches && SHARED_SECRET || undefined;
    }
    return config;
  }

  if (!GAMES) {
    if(ACCOUNT_NAME||PASSWORD)throw new Error("GAMES is required when using environment credentials.");
    return ConfigSchema.parse({accounts:[{name:'main',label:'Main',games:['ALL'],loginMethod:'credentials'}]});
  }

  const rawPersona = PERSONA !== undefined ? parseInt(PERSONA, 10) : 1;
  const persona = Number.isNaN(rawPersona) ? 1 : rawPersona;

  if (!ACCOUNT_NAME && !PASSWORD) {
    log.info("No credentials found - will use QR code login");
    return ConfigSchema.parse({
      accounts: [
        {
          name: "default",
          games: parseGamesList(GAMES),
          persona,
          loginMethod: "qr",
        },
      ],
    });
  }

  if (!ACCOUNT_NAME || !PASSWORD) {
    throw new Error("Both ACCOUNT_NAME and PASSWORD are required, or omit both for QR login.");
  }

  return ConfigSchema.parse({
    accounts: [
      {
        name: environmentId(ACCOUNT_NAME),
        label: "Main",
        useEnvCredentials: true,
        accountName: ACCOUNT_NAME,
        password: PASSWORD,
        sharedSecret: SHARED_SECRET || undefined,
        games: parseGamesList(GAMES),
        persona,
        loginMethod: "credentials",
      },
    ],
  });
}

function parseGamesList(raw: string): (number | string)[] {
  return raw
    .split(",")
    .map((entry) => {
      const trimmed = entry.trim();
      if (!trimmed) return null;
      return /^\d+$/.test(trimmed) ? Number(trimmed) : trimmed;
    })
    .filter((g): g is number | string => g !== null);
}
