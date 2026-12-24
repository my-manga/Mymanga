import { parse } from "csv-parse/sync";

export type Row = Record<string, string>;

/** Accepte la virgule et le point-virgule : Excel en français exporte avec « ; ». */
export function readCsv(text: string, required: string[]): Row[] {
  const header = text.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = header.split(";").length > header.split(",").length ? ";" : ",";
  const rows: Row[] = parse(text, { columns: (h: string[]) => h.map((c) => c.trim()), delimiter, bom: true, trim: true, skip_empty_lines: true });
  for (const col of required) if (rows[0] && !(col in rows[0])) throw new Error(`Colonne « ${col} » absente du CSV.`);
  return rows;
}

const cell = (v: string) => (/[",;\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** Avec BOM, pour qu'Excel lise bien les accents. */
export const writeCsv = (rows: string[][]) => "\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
