import { describe, it, expect } from "vitest";
import { matchesDeclaredType } from "./storage.js";

const buf = (...bytes: number[]) => Buffer.from(bytes);

describe("matchesDeclaredType — MIME declarado x conteúdo real", () => {
  it("aceita arquivo cujo conteúdo bate com o tipo", () => {
    expect(matchesDeclaredType(buf(0x25, 0x50, 0x44, 0x46, 0x2d), "application/pdf")).toBe(true);
    expect(
      matchesDeclaredType(buf(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), "image/png"),
    ).toBe(true);
    expect(matchesDeclaredType(buf(0xff, 0xd8, 0xff, 0xe0), "image/jpeg")).toBe(true);
  });

  it("rejeita conteúdo disfarçado de outro tipo", () => {
    // "<html>..." declarado como PDF — o caso que passava antes.
    const html = Buffer.from("<html><script>alert(1)</script>", "ascii");
    expect(matchesDeclaredType(html, "application/pdf")).toBe(false);
    expect(matchesDeclaredType(html, "image/png")).toBe(false);
  });

  it("valida WEBP pelo par RIFF/WEBP", () => {
    const webp = Buffer.concat([
      Buffer.from("RIFF", "ascii"),
      buf(0, 0, 0, 0),
      Buffer.from("WEBP", "ascii"),
    ]);
    expect(matchesDeclaredType(webp, "image/webp")).toBe(true);
    expect(matchesDeclaredType(Buffer.from("RIFFxxxxAVI ", "ascii"), "image/webp")).toBe(false);
  });

  it("rejeita buffer curto demais para conter a assinatura", () => {
    expect(matchesDeclaredType(buf(0x25), "application/pdf")).toBe(false);
  });
});
