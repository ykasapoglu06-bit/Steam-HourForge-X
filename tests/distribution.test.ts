import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error jsdom types are only used in tests.
import { JSDOM } from "jsdom";

const read = (name: string) =>
  readFileSync(new URL("../" + name, import.meta.url), "utf8").replaceAll("\r\n", "\n");

it("ships matching, versioned Windows launchers and a verified local runtime", () => {
  const version = JSON.parse(read("package.json")).version;
  expect(read("ui/labels.js")).toContain('Desktop Edition · '+version.split('.').slice(0,2).join('.'));
  expect(read("ui/index.html")).toContain('Steam HourForge X '+version);
  expect(read("ui/app.js")).toContain("const APP_VERSION='"+version+"'");
  const bootstrap = read("scripts/setup-node.bat");
  const distribution = /NODE_DIST=(node-v[\d.]+-win-x64)/.exec(bootstrap)?.[1];
  expect(distribution).toBeTruthy();
  expect(bootstrap).toMatch(/NODE_SHA=[a-f0-9]{64}"/);
  expect(bootstrap.indexOf("ComputeHash")).toBeGreaterThan(0);
  expect(bootstrap.indexOf("ComputeHash")).toBeLessThan(bootstrap.indexOf("tar.exe -xf"));
  expect(read("start-ui.vbs")).toContain("Start.exe");
  expect(read("Start.bat")).toContain("--check-webview");
  for (const name of ["Start.bat", "native/Start.cs"])
    expect(read(name)).toContain(distribution);
  expect(read("native/Start.cs")).toContain('AssemblyFileVersion("' + version + '.0")');
  expect(read("scripts/build-native.cjs")).toContain("/win32icon:");
  expect(read("scripts/package-source.cjs")).toContain("'Start.bat'");
  expect(read("scripts/package-windows.cjs")).toContain("'Start.exe'");
});

it("keeps separate, complete MIT notices in source and Docker distributions", () => {
  const license = read("LICENSE");
  const notices = read("THIRD_PARTY_NOTICES.md");
  const terms = license.slice(license.indexOf("Permission is hereby granted")).trim();
  expect(terms).toContain("copies or substantial portions of the Software.");
  expect(license).toContain("Joseph-06 (ykasapoglu06-bit)");
  expect(notices).toMatch(/MIT License\n\nCopyright \(c\) 2026 [^\n]+\n\nPermission is hereby granted/);
  expect(notices).toContain(terms);
  expect(notices).not.toContain(license.trim());
  const packager = read("scripts/package-source.cjs");
  for (const file of ["LICENSE", "THIRD_PARTY_NOTICES.md", "native/sam/LICENSE.txt"]) {
    expect(packager).toContain("'" + file + "'");
  }
  expect(read("Dockerfile").split(/^FROM /m).at(-1)).toContain("COPY LICENSE THIRD_PARTY_NOTICES.md ./");
});

it("shows completed goals at the right times in the standalone bilingual demo", () => {
  // Only our checked-in HTML is executed. No external resources are loaded.
  const { window } = new JSDOM(read("docs/demo.html"), { runScripts: "dangerously" });
  try {
    const doc = window.document;
    const slider = doc.getElementById("minutes");
    const move = (value: number) => {
      slider.value = String(value);
      slider.dispatchEvent(new window.Event("input"));
    };
    expect(doc.querySelectorAll("[src], [href], form")).toHaveLength(0);
    expect(doc.querySelectorAll("article.done")).toHaveLength(1);
    move(40);
    expect(doc.querySelectorAll("article.done")).toHaveLength(1);
    move(45);
    expect(doc.querySelectorAll("article.done")).toHaveLength(2);
    if (doc.documentElement.lang !== "tr") doc.getElementById("language").click();
    expect(doc.getElementById("games").textContent).toContain("45 dk kaldı");
    doc.getElementById("language").click();
    expect(doc.getElementById("games").textContent).toContain("45 min left");
    move(90);
    expect(doc.getElementById("summary").textContent).toContain("0 active");
    expect(doc.querySelectorAll("article.done")).toHaveLength(3);
    doc.getElementById("reset").click();
    expect(slider.value).toBe("0");
    expect(doc.querySelectorAll("article.done")).toHaveLength(1);
  } finally {
    window.close();
  }
});
