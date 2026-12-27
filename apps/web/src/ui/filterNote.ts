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
/** Said of any glacier (spec 002, FR-023; constitution I): there is no data on where crevasses are. */
export const GLACIER_NOTE = 'Glacier: crevasses possible anywhere.'
/** Said with it: ice moves, and the outline comes with no date. */
export const OUTLINE_NOTE = 'Outline from OpenStreetMap, may be out of date.'
