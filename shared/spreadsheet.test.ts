import { describe, it, expect } from "vitest";
import { safeCell, sanitizeRows } from "./spreadsheet.js";

describe("safeCell — CSV/formula injection", () => {
  it("neutraliza fórmulas do Excel", () => {
    expect(safeCell("=cmd|'/c calc'!A1")).toBe("'=cmd|'/c calc'!A1");
    expect(safeCell("+1+1")).toBe("'+1+1");
    expect(safeCell("-2+3")).toBe("'-2+3");
    expect(safeCell("@SUM(A1:A9)")).toBe("'@SUM(A1:A9)");
  });

  it("preserva texto comum intacto", () => {
    expect(safeCell("Perícia Digital LTDA")).toBe("Perícia Digital LTDA");
    expect(safeCell("cliente@empresa.com")).toBe("cliente@empresa.com");
  });

  it("não mexe em números nem em null", () => {
    expect(safeCell(1234.56)).toBe(1234.56);
    expect(safeCell(null)).toBe(null);
  });

  it("sanitiza todas as células das linhas", () => {
    const rows = [{ Nome: "=HYPERLINK(\"http://mal\")", Valor: 10, Cidade: "Recife" }];
    expect(sanitizeRows(rows)).toEqual([
      { Nome: "'=HYPERLINK(\"http://mal\")", Valor: 10, Cidade: "Recife" },
    ]);
  });
});
