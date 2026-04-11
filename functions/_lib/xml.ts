import { XMLParser } from "fast-xml-parser";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  parseTagValue: true,
  parseAttributeValue: false,
  trimValues: true,
  // Common KISTI/NTIS list-bearing tags. Forces an array even when only one element exists.
  isArray: (name) =>
    [
      "record",
      "Record",
      "item",
      "Item",
      "row",
      "Row",
      "result",
      "results",
      "Result",
      "rowList",
    ].includes(name),
});

/** Parse an XML string into a JS object. Throws on invalid XML. */
export function parseXml<T = unknown>(xml: string): T {
  return parser.parse(xml) as T;
}

/**
 * Walk a possibly-nested object by dotted path. Returns undefined if any segment is missing.
 * Useful because government APIs often nest results several layers deep.
 */
export function pluck<T = unknown>(obj: unknown, path: string): T | undefined {
  if (obj == null) return undefined;
  let cursor: any = obj;
  for (const seg of path.split(".")) {
    if (cursor == null || typeof cursor !== "object") return undefined;
    cursor = cursor[seg];
  }
  return cursor as T | undefined;
}

/** Coerce any value to a string ("" if null/undefined). Handles XML parser quirks. */
export function asString(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  // fast-xml-parser sometimes wraps text in { "#text": "..." }
  if (typeof v === "object" && v !== null && "#text" in (v as Record<string, unknown>)) {
    return String((v as Record<string, unknown>)["#text"] ?? "");
  }
  return "";
}

/** Coerce to number, returning undefined for unparseable input. */
export function asNumber(v: unknown): number | undefined {
  const s = asString(v).trim();
  if (s === "") return undefined;
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : undefined;
}

/** Always return an array, wrapping single values. Handles XML "array of one" oddities. */
export function asArray<T>(v: T | T[] | undefined | null): T[] {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}
