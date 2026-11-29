/** Label stock the label sheet can print on. Sizes are in millimetres. */
export type LabelFormat = {
  id: string;
  name: string;
  w: number;
  h: number;
  /** A4 sheets only: layout of the labels on the page. */
  sheet?: { cols: number; rows: number; top: number; left: number; gapX: number; gapY: number };
};

export const LABEL_FORMATS: LabelFormat[] = [
  { id: "thermal-50x25", name: "Thermal roll 50 × 25 mm (Zebra, Dymo, Brother)", w: 50, h: 25 },
  { id: "thermal-58x40", name: "Thermal roll 58 × 40 mm", w: 58, h: 40 },
  { id: "thermal-100x50", name: "Thermal roll 100 × 50 mm (shelf edge)", w: 100, h: 50 },
  { id: "a4-21", name: "A4 sheet, 21 per page (63.5 × 38.1 mm)", w: 63.5, h: 38.1, sheet: { cols: 3, rows: 7, top: 15.15, left: 7.2, gapX: 2.5, gapY: 0 } },
  { id: "a4-65", name: "A4 sheet, 65 per page (38.1 × 21.2 mm)", w: 38.1, h: 21.2, sheet: { cols: 5, rows: 13, top: 10.7, left: 4.65, gapX: 2.5, gapY: 0 } },
];

export const formatById = (id: string | undefined, fallback = "thermal-50x25") =>
  LABEL_FORMATS.find((f) => f.id === id) ?? LABEL_FORMATS.find((f) => f.id === fallback)!;

/** Splits labels into A4 pages, leaving the first `skip` spaces empty for a part-used sheet. */
export function paginate<T>(labels: T[], perPage: number, skip = 0): (T | null)[][] {
  const cells: (T | null)[] = [...Array(Math.max(0, Math.min(skip, perPage - 1))).fill(null), ...labels];
  const pages: (T | null)[][] = [];
  for (let i = 0; i < cells.length; i += perPage) pages.push(cells.slice(i, i + perPage));
  return pages;
}
