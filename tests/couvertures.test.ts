import { readdirSync } from "node:fs";
import { expect, it } from "vitest";
import { HOSTED_COVERS } from "../src/lib/hosted-covers";

it("a un fichier pour chaque couverture hébergée, et l'inverse", () => {
  expect(readdirSync("public/couvertures").sort()).toEqual([...HOSTED_COVERS].map((isbn) => `${isbn}.webp`).sort());
});
