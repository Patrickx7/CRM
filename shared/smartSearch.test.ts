import { describe, it, expect } from "vitest";
import { matchesSearch, normalizeText, searchTerms } from "./smartSearch.js";

// Campos de um projeto real: título vira o nome da empresa quando há lead
// vinculado, então o produto é a única pista textual do que foi vendido.
const projeto = [
  "Perícia Digital LTDA",
  "1042",
  "Perícia Digital LTDA",
  "Joana",
  null,
  "Kayra",
  "Mobiledit Forensic Pro",
  "Extensão de Atualização Portable Pro Ultimate",
];

describe("normalizeText", () => {
  it("remove acentos e baixa a caixa", () => {
    expect(normalizeText("Licença Pró")).toBe("licenca pro");
  });
});

describe("searchTerms", () => {
  it("quebra em termos e ignora espaços extras", () => {
    expect(searchTerms("  mobiledit   PRO ")).toEqual(["mobiledit", "pro"]);
  });

  it("busca vazia não gera termos", () => {
    expect(searchTerms("   ")).toEqual([]);
  });
});

describe("matchesSearch", () => {
  it("sem termos, tudo passa", () => {
    expect(matchesSearch(projeto, [])).toBe(true);
  });

  it("acha pelo nome do produto (o caso que não funcionava)", () => {
    expect(matchesSearch(projeto, searchTerms("Mobiledit"))).toBe(true);
  });

  it("ignora acentuação nos dois sentidos", () => {
    expect(matchesSearch(projeto, searchTerms("pericia"))).toBe(true);
    expect(matchesSearch(projeto, searchTerms("extensao"))).toBe(true);
  });

  it("combina termos de campos diferentes", () => {
    // "joana" vem do lead, "mobiledit" do produto.
    expect(matchesSearch(projeto, searchTerms("joana mobiledit"))).toBe(true);
  });

  it("exige TODOS os termos", () => {
    expect(matchesSearch(projeto, searchTerms("mobiledit cellebrite"))).toBe(false);
  });

  it("tolera erro de digitação em termos longos", () => {
    expect(matchesSearch(projeto, searchTerms("mobledit"))).toBe(true); // faltou o "i"
    expect(matchesSearch(projeto, searchTerms("forensick"))).toBe(true);
  });

  it("não tolera erro em termos curtos (evita falso positivo)", () => {
    expect(matchesSearch(["Kit Smartwatch"], searchTerms("pro"))).toBe(false);
  });

  it("não acha palavra sem relação nenhuma", () => {
    expect(matchesSearch(projeto, searchTerms("notebook"))).toBe(false);
  });

  it("acha pelo número da proposta", () => {
    expect(matchesSearch(projeto, searchTerms("1042"))).toBe(true);
  });

  it("ignora campos nulos sem quebrar", () => {
    expect(matchesSearch([null, undefined, "Curso"], searchTerms("curso"))).toBe(true);
  });
});
