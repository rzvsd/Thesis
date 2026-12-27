// CSV parsing for POST /v1/user/holdings/import. Pure, no database.
// Ported from apps/product-api/src/routes/holdings-import-routes.ts, plus the files that Excel writes in most of Europe:
// semicolons between the cells and a comma in the numbers (audit E-5).
import { normalizeTicker } from "./tickers.ts";

export const MAX_DATA_ROWS = 500;

const HEADER_ALIASES: Record<"ticker" | "shares" | "cost_basis", string[]> = {
  // English, then German, French, Spanish, Italian, Dutch and Romanian.
  ticker: ["ticker", "symbol", "kürzel", "symbole", "símbolo", "simbolo", "symbool", "simbol"],
  shares: [
    "shares",
    "quantity",
    "qty",
    "anzahl",
    "stück",
    "quantité",
    "cantidad",
    "quantità",
    "aantal",
    "cantitate",
  ],
  cost_basis: ["cost_basis", "cost basis", "costbasis", "cost", "kaufkurs", "einstandskurs"],
};

export interface CsvRow {
  line: number;
  cells: string[];
}

export interface CsvColumns {
  ticker: number;
  shares: number;
  cost_basis: number;
}

export function splitCsvLine(line: string, separator = ","): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        current += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === separator) {
      cells.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

type DecimalSign = "." | ",";

const digits = (value: string | undefined): string => value?.replace(/[$€£'’\s]/g, "") ?? "";

// The decimal sign a cell can only mean, or undefined: "1,234" is 1234 in New York and 1.234 in Berlin.
function decimalSignOf(value: string | undefined): DecimalSign | undefined {
  const text = digits(value);
  if (!/^\d*([.,]\d*)+$/.test(text)) return undefined;
  const last = text[Math.max(text.lastIndexOf(","), text.lastIndexOf("."))] as DecimalSign;
  const other = last === "," ? "." : ",";
  if (text.includes(other)) return last;
  if (text.split(last).length > 2) return other; // "1,234,567" can only be groups
  return /^[1-9]\d{0,2}[.,]\d{3}$/.test(text) ? undefined : last;
}

// Accepts "1,234.5", "1.234,5" and "$170.20" as broker exports often write them. `sign` is the decimal sign of the
// file, for a cell that can be read both ways.
// undefined = empty cell, null = not a non-negative number.
export function parseAmount(value: string | undefined, sign: DecimalSign = "."): number | undefined | null {
  const text = digits(value);
  if (text.length === 0) return undefined;
  const decimal = decimalSignOf(value) ?? sign;
  const group = decimal === "," ? "." : ",";
  // Groups end in three digits (1,234,567 or 12,34,567), so 1.5.5 is a slip and not 155.
  const whole = text.split(decimal)[0];
  if (text.includes(group) && !/^\d{1,3}([.,]\d{2,3})*[.,]\d{3}$/.test(whole)) return null;
  const plain = text.replaceAll(group, "").replace(decimal, ".");
  return /^(\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : null;
}

function findColumn(header: string[], field: keyof typeof HEADER_ALIASES): number {
  return header.findIndex((cell) => HEADER_ALIASES[field].includes(cell.toLowerCase()));
}

// What stands between the cells: the sign that leaves a symbol or a known column name in the first line. A comma counts
// last, because a file with semicolons can hold commas in its numbers.
function separatorOf(line: string): string {
  for (const separator of [";", "\t"]) {
    const cells = splitCsvLine(line, separator);
    if (cells.length > 1 && (findColumn(cells, "ticker") >= 0 || normalizeTicker(cells[0]))) return separator;
  }
  return ",";
}

export type ParsedCsv =
  | { ok: true; rows: CsvRow[]; columns: CsvColumns; decimal: DecimalSign }
  | { ok: false; errorMessage: string };

// Splits lines, drops blank ones, reads an optional header, and checks the row cap.
export function parseHoldingsCsv(csv: string): ParsedCsv {
  const texts = csv.replace(/^\uFEFF/, "").split(/\r?\n/);
  const separator = separatorOf(texts.find((text) => text.trim()) ?? "");
  const lines = texts
    .map((text, index) => ({ line: index + 1, cells: splitCsvLine(text, separator) }))
    .filter((row) => row.cells.some((cell) => cell.length > 0));

  let columns: CsvColumns = { ticker: 0, shares: 1, cost_basis: 2 };
  const first = lines[0]?.cells ?? [];
  const headed = findColumn(first, "ticker") >= 0;
  if (headed) {
    columns = {
      ticker: findColumn(first, "ticker"),
      shares: findColumn(first, "shares"),
      cost_basis: findColumn(first, "cost_basis"),
    };
    if (columns.shares < 0) {
      return { ok: false, errorMessage: "CSV header must include a shares (or quantity) column." };
    }
    lines.shift();
  }

  if (lines.length > MAX_DATA_ROWS) {
    return { ok: false, errorMessage: `CSV may contain at most ${MAX_DATA_ROWS} holdings.` };
  }
  const numbers = lines.flatMap(({ cells }) => [cells[columns.shares], cells[columns.cost_basis]]);
  const signs = new Set(numbers.map(decimalSignOf).filter((sign) => sign !== undefined));
  if (signs.size > 1) {
    return {
      ok: false,
      errorMessage: "Your file writes some numbers as 10.5 and others as 10,5. Use one way for all.",
    };
  }
  if (separator === ",") {
    // AAPL,10,5,170,20: the commas in the numbers have cut them in pieces. A day written as 20260105 is no such piece.
    const cut = lines.some(({ cells }) =>
      cells.length > (headed ? first.length : 3) &&
      cells.every((cell, i) =>
        i === columns.ticker || (/^\d*$/.test(cell) && !/^(19|20)\d{6}$/.test(cell))
      ) && cells.at(-1) !== ""
    );
    if (cut) {
      return {
        ok: false,
        errorMessage:
          "Your file uses commas both between the columns and inside the numbers. Save it with semicolons, or write 10.5.",
      };
    }
    return { ok: true, rows: lines, columns, decimal: signs.has(",") ? "," : "." };
  }
  const [decimal] = signs;
  const unsure = numbers.find((cell) => /^\d+[.,]\d+$/.test(digits(cell)) && !decimalSignOf(cell));
  if (!decimal && unsure) {
    const plain = digits(unsure).replace(/[.,]/, "");
    return {
      ok: false,
      errorMessage:
        `Your file uses ${unsure}, which can be ${plain} or ${digits(unsure).replace(",", ".")}. ` +
        `Write ${plain} if you mean that, or add a zero at the end.`,
    };
  }
  return { ok: true, rows: lines, columns, decimal: decimal ?? "." };
}
