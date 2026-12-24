import { expect, it, vi } from "vitest";
import { parseProfile, resolveProfile } from "../src/profiles.js";
it("accepts a direct XML profile ID and rejects nested IDs", async()=>{
  vi.stubGlobal('fetch',vi.fn()
    .mockResolvedValueOnce(new Response('<?xml version="1.0"?><profile><steamID64>76561198000000000</steamID64></profile>'))
    .mockResolvedValueOnce(new Response('<profile><group><steamID64>76561198000000000</steamID64></group></profile>')));
  try {
    await expect(resolveProfile('demo')).resolves.toBe('76561198000000000');
    await expect(resolveProfile('demo')).rejects.toThrow('PROFILE_UNAVAILABLE');
  } finally {vi.unstubAllGlobals();}
});
it("accepts Steam IDs, vanity names and Steam profile links", () => {
  expect(parseProfile("76561198000000000")).toEqual({ steamId: "76561198000000000" });
  expect(parseProfile("https://steamcommunity.com/profiles/76561198000000000/")).toEqual({ steamId: "76561198000000000" });
  expect(parseProfile("https://steamcommunity.com/id/example/")).toEqual({ vanity: "example" });
  expect(parseProfile("example")).toEqual({ vanity: "example" });
});
it("rejects non-Steam hosts, credentials in URLs and arbitrary paths", () => {
  for (const input of ["https://example.com/id/test/", "https://steamcommunity.com.evil.com/id/x", "https://user:secret@steamcommunity.com/id/x", "https://steamcommunity.com/login", "../../data"]) expect(() => parseProfile(input)).toThrow();
});
