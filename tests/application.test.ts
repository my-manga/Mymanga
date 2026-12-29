import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import manifest from "@/app/manifest";

const read = (path: string) => readFileSync(path, "utf8");
it("le site et l'application Android se reconnaissent", () => {
  const [link] = JSON.parse(read("public/.well-known/assetlinks.json"));
  expect(read("android/app/build.gradle")).toContain(`applicationId '${link.target.package_name}'`);
  expect(link.target.sha256_cert_fingerprints[0]).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  expect(readFileSync("public/mymanga.apk").subarray(0, 2).toString()).toBe("PK");
});
it("chaque icône annoncée existe à la bonne taille", () => {
  for (const { src, sizes } of manifest().icons!) {
    const png = readFileSync(`public${src}`);
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(sizes);
  }
});
it("l'application déclare l'écran sans lequel elle plante à l'ouverture", () => {
  expect(read("android/app/src/main/AndroidManifest.xml")).toContain("trusted.ManageDataLauncherActivity");
});
