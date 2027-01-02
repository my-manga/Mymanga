import { expect, it } from "vitest";
import { parseAfter } from "@/lib/after-login";

it("reprend l'action du visiteur, sans jamais suivre une adresse étrangère", () => {
  expect(parseAfter("suivre:12")).toEqual({ path: "/edition/12", follow: 12 });
  expect(parseAfter("tome:7")).toEqual({ path: "/tome/7", follow: null });
  expect(parseAfter("scan")).toEqual({ path: "/scan", follow: null });
  for (const bad of [undefined, "", "//mal.example", "suivre:0", "suivre:1/../x", "tome:-3", "scan:1"]) expect(parseAfter(bad)).toEqual({ path: "/collection", follow: null });
});
