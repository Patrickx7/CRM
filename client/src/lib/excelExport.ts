// ─────────────────────────────────────────────────────────────────────────────
// Geração de planilhas .xlsx no formato oficial da Legacy (ExcelJS).
//
// O layout reproduz a planilha de vendas usada pela diretoria:
//
//   linha 1   logo + aviso de confidencialidade
//   linha 3   título do relatório
//   linha 4   linha de contexto (data-base, nº de registros, moeda)
//   ...       quadro-resumo opcional (contagem, valor e % da carteira)
//   ...       cabeçalho preto da tabela
//   ...       faixas coloridas por etapa, com subtotal ao fim de cada uma
//   fim       TOTAL GERAL e rodapé
//
// Por que ExcelJS e não a lib `xlsx`: a versão community do SheetJS não aplica
// estilo de célula (negrito, cor, fundo) nem insere imagens — isso é recurso da
// versão paga. O import é dinâmico porque a biblioteca é pesada e só precisa
// ser baixada quando o usuário realmente clica em exportar.
// ─────────────────────────────────────────────────────────────────────────────

import type {
  ReportColumn,
  ReportColumnType,
  ReportGroupDef,
  ReportSummary,
} from "@shared/spreadsheet";
import { META_KEYS, sanitizeRows } from "@shared/spreadsheet";
import { DOC_COLORS, DOC_CONFIDENTIAL, DOC_FOOTER } from "@shared/reportTheme";
import { LOGO_MARK, LOGO_WORDMARK } from "./reportLogo";

export type ExportSheet = {
  name: string;
  /** Lista completa, na ordem final. Também é o que alimenta os grupos. */
  rows: Record<string, unknown>[];
  /** Quando ausente, as colunas são deduzidas das chaves das linhas. */
  columns?: ReportColumn[];
  /** Quebra a lista em faixas coloridas, na ordem informada. */
  groupBy?: { key: string; groups: ReportGroupDef[] };
  /** Quadro exibido acima da tabela. */
  summary?: ReportSummary;
};

/** Formato numérico do Excel para cada tipo de coluna. */
const NUM_FMT: Partial<Record<ReportColumnType, string>> = {
  // Sem separador de milhar: as colunas inteiras aqui sao ID e contagem, e um
  // ID escrito como "1.234" e lido como valor, nao como identificador.
  integer: "0",
  number: "#,##0.00",
  currency: 'R$ #,##0.00;[Red]-R$ #,##0.00;"R$ "0.00',
  percent: "0.0%",
  date: "dd/mm/yyyy",
};

const FONT = "Calibri";

/** Hex sem "#", no formato ARGB que o ExcelJS espera. */
const rgb = (hex: string) => `FF${hex.replace("#", "").toUpperCase()}`;

const solid = (hex: string) =>
  ({ type: "pattern", pattern: "solid", fgColor: { argb: rgb(hex) } }) as const;

/** Pixels → EMU, a unidade que o Excel usa para ancorar imagens. */
const px = (value: number) => Math.round(value * 9525);

/** Converte índice de coluna (1) em letra ("A"). */
function colLetter(n: number): string {
  let out = "";
  let v = n;
  while (v > 0) {
    const m = (v - 1) % 26;
    out = String.fromCharCode(65 + m) + out;
    v = Math.floor((v - 1) / 26);
  }
  return out;
}

/** Deduz colunas quando o servidor não mandou metadados (módulos legados). */
function inferColumns(rows: Record<string, unknown>[]): ReportColumn[] {
  const keys = new Set<string>();
  for (const r of rows) {
    for (const k of Object.keys(r)) {
      if (!k.startsWith("__")) keys.add(k);
    }
  }
  return Array.from(keys).map((key) => {
    const values = rows.map((r) => r[key]).filter((v) => v !== null && v !== undefined);
    let type: ReportColumnType = "text";
    if (values.some((v) => v instanceof Date)) type = "date";
    else if (values.some((v) => typeof v === "number")) {
      // Coluna so de inteiros (ID, contagem) sai sem casa decimal: um ID
      // formatado como "1.234,00" parece dinheiro e confunde quem le.
      const allInt = values.every((v) => typeof v === "number" && Number.isInteger(v));
      type = allInt ? "integer" : "number";
    }
    return { key, label: key, type };
  });
}

/** Largura pelo conteúdo, limitada para não gerar colunas gigantes. */
function autoWidth(col: ReportColumn, rows: Record<string, unknown>[]): number {
  let max = col.label.length;
  for (const r of rows) {
    const v = r[col.key];
    if (v == null) continue;
    const len = v instanceof Date ? 10 : String(v).length;
    if (len > max) max = len;
  }
  return Math.min(Math.max(max + 3, 10), 50);
}

/** Texto à esquerda; números, datas e percentuais à direita. */
const alignFor = (col: ReportColumn) =>
  !col.type || col.type === "text" ? "left" : "right";

export type ExcelOptions = {
  /** Nome do arquivo, sem extensão. */
  filename: string;
  /** Título exibido no topo da planilha. */
  title: string;
  /** Linha de contexto abaixo do título (período, filtros aplicados...). */
  subtitle?: string;
  sheets: ExportSheet[];
};

/**
 * Monta a pasta de trabalho já formatada. Separado do download porque não
 * depende de nada do navegador — dá para gerar o mesmo arquivo em script.
 */
export async function buildWorkbook(opts: ExcelOptions) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Legacy CRM";
  wb.created = new Date();

  // As duas peças do logo entram uma vez só na pasta e são reusadas nas abas.
  const markId = wb.addImage({ base64: LOGO_MARK.base64, extension: "png" });
  const wordId = wb.addImage({ base64: LOGO_WORDMARK.base64, extension: "png" });

  for (const sheet of opts.sheets) {
    // Protege contra fórmulas injetadas via cadastro (=cmd|'/c calc'!A1).
    const rows = sanitizeRows(sheet.rows);
    const columns = sheet.columns?.length ? sheet.columns : inferColumns(rows);
    const lastCol = Math.max(columns.length, 1);
    const lastRef = colLetter(lastCol);

    const ws = wb.addWorksheet(sheet.name.slice(0, 31), {
      properties: { tabColor: { argb: rgb(DOC_COLORS.ink) } },
      pageSetup: {
        orientation: "landscape",
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
      },
    });

    columns.forEach((col, i) => {
      ws.getColumn(i + 1).width = col.width ?? autoWidth(col, rows);
    });

    // ── Linha 1: logo à esquerda, confidencialidade à direita ─────────────
    //
    // As duas peças do logo são posicionadas em PIXELS (via nativeColOff, em
    // EMU), e não em fração de coluna: a largura da coluna A muda de relatório
    // para relatório, e com âncora fracionária a tipografia "LEGACY" acabava
    // caindo por cima do cadeado nas planilhas de coluna estreita.
    ws.getRow(1).height = 46;

    const markH = 38;
    const markW = (markH * LOGO_MARK.width) / LOGO_MARK.height;
    const markX = 6;
    ws.addImage(markId, {
      tl: { nativeCol: 0, nativeColOff: px(markX), nativeRow: 0, nativeRowOff: px(4) } as never,
      ext: { width: markW, height: markH },
      editAs: "oneCell",
    });

    const wordH = 13;
    ws.addImage(wordId, {
      tl: {
        nativeCol: 0,
        // Começa depois do cadeado, com um respiro de 7px.
        nativeColOff: px(markX + markW + 7),
        nativeRow: 0,
        // Alinhado pela base do cadeado.
        nativeRowOff: px(4 + markH - wordH - 4),
      } as never,
      ext: { width: (wordH * LOGO_WORDMARK.width) / LOGO_WORDMARK.height, height: wordH },
      editAs: "oneCell",
    });

    // O aviso ocupa a metade direita do cabeçalho — em planilhas estreitas
    // recua até a coluna 2 para não colidir com o logo.
    const noteFrom = Math.max(2, Math.ceil(lastCol / 2) + 1);
    if (noteFrom <= lastCol) {
      ws.mergeCells(`${colLetter(noteFrom)}1:${lastRef}1`);
    }
    const note = ws.getCell(`${colLetter(Math.min(noteFrom, lastCol))}1`);
    note.value = DOC_CONFIDENTIAL;
    note.font = { name: FONT, size: 8, color: { argb: rgb(DOC_COLORS.muted) } };
    note.alignment = { vertical: "middle", horizontal: "right", wrapText: true };

    ws.getRow(2).height = 6;

    // ── Linhas 3 e 4: título e contexto ───────────────────────────────────
    ws.mergeCells(`A3:${lastRef}3`);
    const titleCell = ws.getCell("A3");
    titleCell.value = opts.title;
    titleCell.font = {
      name: FONT,
      size: 17,
      bold: true,
      color: { argb: rgb(DOC_COLORS.ink) },
    };
    titleCell.alignment = { vertical: "middle", horizontal: "left" };
    ws.getRow(3).height = 28;

    ws.mergeCells(`A4:${lastRef}4`);
    const subCell = ws.getCell("A4");
    subCell.value =
      opts.subtitle ??
      `Gerado em ${new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`;
    subCell.font = { name: FONT, size: 9, color: { argb: rgb(DOC_COLORS.muted) } };
    subCell.alignment = { vertical: "middle", horizontal: "left" };
    ws.getRow(4).height = 15;

    ws.getRow(5).height = 4;
    let cursor = 6;

    // ── Quadro-resumo (opcional) ──────────────────────────────────────────
    if (sheet.summary && sheet.summary.rows.length > 0) {
      cursor = writeSummary(ws, sheet.summary, cursor, lastRef, lastCol);
      ws.getRow(cursor).height = 8;
      cursor += 1;
    }

    // ── Cabeçalho da tabela ───────────────────────────────────────────────
    const headerRowIdx = cursor;
    const header = ws.getRow(headerRowIdx);
    columns.forEach((col, i) => {
      const cell = header.getCell(i + 1);
      cell.value = col.label;
      cell.font = { name: FONT, size: 9, bold: true, color: { argb: rgb(DOC_COLORS.white) } };
      cell.fill = solid(DOC_COLORS.ink);
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    });
    header.height = 26;
    cursor += 1;

    // Congela tudo até o cabeçalho: cabeçalho e logo ficam fixos ao rolar.
    ws.views = [{ state: "frozen", ySplit: headerRowIdx, showGridLines: false }];

    // ── Corpo ─────────────────────────────────────────────────────────────
    const moneyCols = columns
      .map((col, idx) => ({ col, idx }))
      .filter(({ col }) => col.type === "currency");

    if (sheet.groupBy) {
      const subtotalRefs: string[] = [];
      let zebra = 0;

      for (const group of sheet.groupBy.groups) {
        const groupRows = rows.filter((r) => r[sheet.groupBy!.key] === group.label);
        if (groupRows.length === 0) continue;

        // Faixa colorida com o nome da etapa, a contagem e a descrição.
        ws.mergeCells(`A${cursor}:${lastRef}${cursor}`);
        const band = ws.getCell(`A${cursor}`);
        band.value = [
          `   ${group.label.toUpperCase()}`,
          `${groupRows.length} ${groupRows.length === 1 ? "projeto" : "projetos"}`,
          group.description ?? "",
        ]
          .filter(Boolean)
          .join("      ");
        band.font = { name: FONT, size: 10, bold: true, color: { argb: rgb(DOC_COLORS.white) } };
        band.fill = solid(group.color ?? DOC_COLORS.label);
        band.alignment = { vertical: "middle", horizontal: "left" };
        ws.getRow(cursor).height = 20;
        cursor += 1;

        const firstDataRow = cursor;
        for (const row of groupRows) {
          writeDataRow(ws, cursor, columns, row, zebra % 2 === 1, group.color);
          zebra += 1;
          cursor += 1;
        }
        const lastDataRow = cursor - 1;

        // Subtotal da faixa — fórmula, para continuar certo se alguém filtrar.
        const sub = ws.getRow(cursor);
        for (let i = 1; i <= lastCol; i++) {
          sub.getCell(i).fill = solid(DOC_COLORS.subtotal);
          sub.getCell(i).font = { name: FONT, size: 9, bold: true, color: { argb: rgb(DOC_COLORS.ink) } };
        }
        sub.getCell(1).value = `${groupRows.length} ${groupRows.length === 1 ? "projeto" : "projetos"}`;
        if (lastCol >= 2) sub.getCell(2).value = `Subtotal — ${group.label}`;
        for (const { idx } of moneyCols) {
          const letter = colLetter(idx + 1);
          const cell = sub.getCell(idx + 1);
          cell.value = { formula: `SUM(${letter}${firstDataRow}:${letter}${lastDataRow})`, date1904: false };
          cell.numFmt = NUM_FMT.currency as string;
          cell.alignment = { horizontal: "right" };
          if (idx === moneyCols[0].idx) subtotalRefs.push(`${letter}${cursor}`);
        }
        sub.height = 18;
        cursor += 1;

        ws.getRow(cursor).height = 6;
        cursor += 1;
      }

      // ── TOTAL GERAL ─────────────────────────────────────────────────────
      const total = ws.getRow(cursor);
      for (let i = 1; i <= lastCol; i++) {
        total.getCell(i).fill = solid(DOC_COLORS.ink);
        total.getCell(i).font = { name: FONT, size: 11, bold: true, color: { argb: rgb(DOC_COLORS.white) } };
      }
      total.getCell(1).value = `${rows.length} ${rows.length === 1 ? "projeto" : "projetos"}`;
      if (lastCol >= 2) total.getCell(2).value = "TOTAL GERAL DA CARTEIRA";
      if (moneyCols.length > 0 && subtotalRefs.length > 0) {
        const { idx } = moneyCols[0];
        const cell = total.getCell(idx + 1);
        cell.value = { formula: `SUM(${subtotalRefs.join(",")})`, date1904: false };
        cell.numFmt = NUM_FMT.currency as string;
        cell.alignment = { horizontal: "right" };
      }
      total.height = 22;
      cursor += 1;
    } else {
      // Lista simples (demais relatórios): zebra + filtro + linha de total.
      const firstDataRow = cursor;
      rows.forEach((row, i) => {
        writeDataRow(ws, cursor, columns, row, i % 2 === 1);
        cursor += 1;
      });

      if (rows.length > 0) {
        ws.autoFilter = {
          from: { row: headerRowIdx, column: 1 },
          to: { row: headerRowIdx, column: lastCol },
        };
        if (moneyCols.length > 0) {
          const total = ws.getRow(cursor);
          for (let i = 1; i <= lastCol; i++) {
            total.getCell(i).fill = solid(DOC_COLORS.ink);
            total.getCell(i).font = { name: FONT, size: 10, bold: true, color: { argb: rgb(DOC_COLORS.white) } };
          }
          total.getCell(1).value = `${rows.length} registro(s)`;
          if (lastCol >= 2) total.getCell(2).value = "TOTAL";
          for (const { idx } of moneyCols) {
            const letter = colLetter(idx + 1);
            const cell = total.getCell(idx + 1);
            // SUBTOTAL ignora as linhas escondidas pelo filtro automático.
            cell.value = {
              formula: `SUBTOTAL(109,${letter}${firstDataRow}:${letter}${cursor - 1})`,
              date1904: false,
            };
            cell.numFmt = NUM_FMT.currency as string;
            cell.alignment = { horizontal: "right" };
          }
          total.height = 20;
          cursor += 1;
        }
      }
    }

    // ── Rodapé ────────────────────────────────────────────────────────────
    cursor += 2;
    ws.mergeCells(`A${cursor}:${lastRef}${cursor}`);
    const footer = ws.getCell(`A${cursor}`);
    footer.value = `${DOC_FOOTER}  ·  Gerado pelo Legacy CRM em ${new Date().toLocaleString(
      "pt-BR",
      { dateStyle: "short", timeStyle: "short" },
    )}`;
    footer.font = { name: FONT, size: 8, color: { argb: rgb(DOC_COLORS.muted) } };
    footer.alignment = { vertical: "middle", horizontal: "left" };
  }

  return wb;
}

/** Escreve uma linha de dados já formatada. */
function writeDataRow(
  ws: import("exceljs").Worksheet,
  rowIdx: number,
  columns: ReportColumn[],
  row: Record<string, unknown>,
  zebra: boolean,
  accent?: string,
): void {
  const r = ws.getRow(rowIdx);
  columns.forEach((col, i) => {
    const cell = r.getCell(i + 1);
    cell.value = (row[col.key] ?? null) as never;
    const fmt = col.type ? NUM_FMT[col.type] : undefined;
    if (fmt) cell.numFmt = fmt;
    // A primeira coluna (cliente) vem em negrito e a coluna de etapa herda a
    // cor da faixa — é o que dá a leitura rápida da planilha impressa.
    const isEtapa = accent != null && col.label.toLowerCase() === "etapa";
    cell.font = {
      name: FONT,
      size: 9,
      bold: i === 0,
      color: { argb: rgb(isEtapa ? accent : DOC_COLORS.ink) },
    };
    if (zebra) cell.fill = solid(DOC_COLORS.zebra);
    cell.border = { bottom: { style: "hair", color: { argb: rgb(DOC_COLORS.border) } } };
    cell.alignment = {
      vertical: "middle",
      horizontal: isEtapa ? "center" : alignFor(col),
      wrapText: false,
    };
  });
  r.height = 17;
}

/** Escreve o quadro-resumo e devolve a próxima linha livre. */
function writeSummary(
  ws: import("exceljs").Worksheet,
  summary: ReportSummary,
  startRow: number,
  lastRef: string,
  lastCol: number,
): number {
  let cursor = startRow;

  ws.mergeCells(`A${cursor}:${lastRef}${cursor}`);
  const label = ws.getCell(`A${cursor}`);
  label.value = summary.title;
  label.font = { name: FONT, size: 9, bold: true, color: { argb: rgb(DOC_COLORS.label) } };
  label.alignment = { vertical: "middle", horizontal: "left" };
  ws.getRow(cursor).height = 18;
  cursor += 1;

  const head = ws.getRow(cursor);
  summary.columns.forEach((col, i) => {
    const cell = head.getCell(i + 1);
    cell.value = col.label;
    cell.font = { name: FONT, size: 9, bold: true, color: { argb: rgb(DOC_COLORS.white) } };
    cell.fill = solid(DOC_COLORS.label);
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  });
  head.height = 24;
  cursor += 1;

  summary.rows.forEach((row, i) => {
    const isTotal = row[META_KEYS.total] === true;
    const accent = row[META_KEYS.color];
    const r = ws.getRow(cursor);
    summary.columns.forEach((col, c) => {
      const cell = r.getCell(c + 1);
      cell.value = (row[col.key] ?? null) as never;
      const fmt = col.type ? NUM_FMT[col.type] : undefined;
      if (fmt) cell.numFmt = fmt;
      const color =
        isTotal
          ? DOC_COLORS.white
          : c === 0 && typeof accent === "string"
            ? accent
            : DOC_COLORS.ink;
      cell.font = { name: FONT, size: 9, bold: isTotal || c === 0, color: { argb: rgb(color) } };
      if (isTotal) cell.fill = solid(DOC_COLORS.ink);
      else if (i % 2 === 1) cell.fill = solid(DOC_COLORS.zebra);
      cell.alignment = { vertical: "middle", horizontal: alignFor(col) };
    });
    // Preenche o resto da largura da planilha para o bloco não ficar cortado.
    for (let c = summary.columns.length; c < lastCol; c++) {
      const cell = r.getCell(c + 1);
      if (isTotal) cell.fill = solid(DOC_COLORS.ink);
      else if (i % 2 === 1) cell.fill = solid(DOC_COLORS.zebra);
    }
    r.height = isTotal ? 19 : 17;
    cursor += 1;
  });

  return cursor;
}

/** Gera a planilha e dispara o download no navegador. */
export async function downloadExcel(opts: ExcelOptions): Promise<void> {
  const wb = await buildWorkbook(opts);
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${opts.filename}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
