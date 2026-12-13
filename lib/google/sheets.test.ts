import { describe, expect, it } from "vitest";

import { parseSpreadsheetId, spreadsheetHash, spreadsheetText, type Spreadsheet } from "./sheets";

const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcd";

describe("parseSpreadsheetId", () => {
  it("reads the id out of a Sheets link, whatever follows it", () => {
    expect(parseSpreadsheetId(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`)).toBe(ID);
    expect(parseSpreadsheetId(`https://docs.google.com/spreadsheets/u/1/d/${ID}/edit?usp=sharing`)).toBe(ID);
    expect(parseSpreadsheetId(`  ${ID}  `)).toBe(ID);
  });

  it("refuses anything that is not a Google spreadsheet", () => {
    expect(parseSpreadsheetId("https://evil.example/spreadsheets/d/" + ID)).toBeNull();
    expect(parseSpreadsheetId(`https://docs.google.com/document/d/${ID}/edit`)).toBeNull();
    expect(parseSpreadsheetId("my budget")).toBeNull();
  });
});

const sheet = (rows: string[][]): Spreadsheet => ({ title: "Budget", tabs: [{ title: "2026", rows }] });

describe("spreadsheetHash", () => {
  it("ignores the empty cells and rows Google pads a range with", () => {
    const tight = sheet([["Rent", "900"], ["Salary", "3000"]]);
    const padded = sheet([["Rent", "900", "", ""], ["Salary", "3000"], ["", ""], []]);
    expect(spreadsheetHash(padded)).toBe(spreadsheetHash(tight));
  });

  it("changes with a figure, and with a tab's name", () => {
    const base = spreadsheetHash(sheet([["Rent", "900"]]));
    expect(spreadsheetHash(sheet([["Rent", "950"]]))).not.toBe(base);
    expect(spreadsheetHash({ title: "Budget", tabs: [{ title: "2027", rows: [["Rent", "900"]] }] })).not.toBe(base);
  });

  it("does not change with the file's title", () => {
    expect(spreadsheetHash({ ...sheet([["Rent", "900"]]), title: "Renamed" })).toBe(
      spreadsheetHash(sheet([["Rent", "900"]]))
    );
  });
});

describe("spreadsheetText", () => {
  it("numbers each row as the sheet does and skips the empty ones", () => {
    const { text, truncated } = spreadsheetText(sheet([["Item", "Amount"], [], ["Rent", "900"]]));
    expect(text).toBe("## Tab: 2026\n1\tItem\tAmount\n3\tRent\t900");
    expect(truncated).toBe(false);
  });

  it("skips a row of nothing but unticked checkboxes", () => {
    const { text } = spreadsheetText(sheet([["Item", "Paid"], ["", "FALSE"], ["Rent", "FALSE"]]));
    expect(text).toBe("## Tab: 2026\n1\tItem\tPaid\n3\tRent\tFALSE");
  });

  it("cuts a sheet too long for one model call, and says so", () => {
    const rows = Array.from({ length: 5000 }, (_, i) => [`Item ${i}`, "1234.56", "monthly"]);
    const { text, truncated } = spreadsheetText(sheet(rows));
    expect(truncated).toBe(true);
    expect(text.length).toBe(60_000);
  });
});
