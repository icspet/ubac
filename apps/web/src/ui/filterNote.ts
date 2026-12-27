/** Said wherever a terrain filter is set (spec 003, US1; constitution I). */
export const FILTER_NOTE = 'This filter describes the shape of the ground, not the conditions.'
/** Said wherever a slope is (constitution I). */
export const SLOPE_NOTE = 'Slope is not avalanche danger.'
/** Said where a slope is given away from the map: the data is coarser than the ground. */
export const STEEP_FACES_NOTE = 'Short steep faces can read flatter than they are.'
/** Said of a line whose terrain comes in part from the planet archive. */
export const COARSE_NOTE =
  'Coarser elevation data for part of the line: slopes can read flatter there.'
/** Said of a line so long that its points are read further apart than usual. */
export const longLineNote = (step: number) =>
  `Long line: the terrain is read every ${Math.ceil(step)} m.`
/** Said wherever a line is on the map (constitution I). */
export const LINE_WARNING = 'Terrain above and beside the line can avalanche too.'
/** Said wherever the filter marks flat ground alone (spec 003, FR-010; constitution I). */
export const FLAT_WARNING = 'Flat ground can lie below slopes that avalanche.'
/** Behind the "i" of the filter while it marks flat ground: the data cannot tell a lake apart. */
export const LAKES_NOTE = 'Lakes show as flat ground, frozen or not.'
/** Said of a line drawn by hand, on screen and in the file it is exported to (constitution I). */
export const SKETCH_NOTE = 'A sketch, not checked on the ground.'
/*
 * Glaciers (spec 002, FR-023; constitution I). There is no data on where crevasses are, nor a date
 * of the outline, so nothing here says where there are none.
 */
/** The card of a point on a glacier, with `OUTLINE_NOTE`. */
export const GLACIER_NOTE = 'Glacier: crevasses possible anywhere.'
export const OUTLINE_NOTE = 'Outline from OpenStreetMap, may be out of date.'
/** While a glacier is in view and the view draws the hatch. */
export const GLACIER_HATCHED_NOTE = `Glacier: crevasses possible anywhere on it, and outside the hatch too. ${OUTLINE_NOTE}`
/** While a glacier is in view and the view draws no hatch. */
export const GLACIER_UNMARKED_NOTE =
  'Glacier in view, not marked here: crevasses possible anywhere on it and around it. Relief shows its outline, from OpenStreetMap, may be out of date.'
/** The card of a point, when whether it is on a glacier could not be read. */
export const GLACIER_FAILED = 'Glacier data did not load.'
