export const SHEET_COLUMNS = 3;
export const SHEET_ROWS = 2;
export const PANELS_PER_SHEET = SHEET_COLUMNS * SHEET_ROWS;
export const SHEET_PANEL_SIZE = 416;
export const SHEET_WIDTH = SHEET_COLUMNS * SHEET_PANEL_SIZE;
export const SHEET_HEIGHT = SHEET_ROWS * SHEET_PANEL_SIZE;
export const MAX_SHEET_PANEL_BYTES = 512 * 1024;

export function getSheetPanelRects(width: number, height: number) {
  const expectedRatio = SHEET_COLUMNS / SHEET_ROWS;
  if (width < SHEET_COLUMNS || height < SHEET_ROWS || Math.abs(width / height / expectedRatio - 1) > 0.01) {
    throw new Error('Use a 3:2 landscape sheet with 3 columns and 2 rows, such as 1248 × 832.');
  }

  return Array.from({ length: PANELS_PER_SHEET }, (_, index) => {
    const column = index % SHEET_COLUMNS;
    const row = Math.floor(index / SHEET_COLUMNS);
    const x = Math.round(column * width / SHEET_COLUMNS);
    const y = Math.round(row * height / SHEET_ROWS);
    return {
      x,
      y,
      width: Math.round((column + 1) * width / SHEET_COLUMNS) - x,
      height: Math.round((row + 1) * height / SHEET_ROWS) - y,
    };
  });
}
