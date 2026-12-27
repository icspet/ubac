/** Said wherever a terrain filter is set (spec 003, US1; constitution I). */
export const FILTER_NOTE = 'This filter describes the shape of the ground, not the conditions.'
/** Said wherever a slope is (constitution I). */
export const SLOPE_NOTE = 'Slope is not avalanche danger.'
/** Said where a slope is given away from the map: the data is coarser than the ground. */
export const STEEP_FACES_NOTE = 'Short steep faces can read flatter than they are.'
/** Said of a line whose terrain comes in part from the planet archive. */
export const COARSE_NOTE = 'Coarser elevation data in part: slopes can read flatter there.'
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
  'Glacier in or near this view, not marked here: crevasses possible anywhere on it and around it. Relief shows its outline, from OpenStreetMap, may be out of date.'
/** The card of a point, when whether it is on a glacier could not be read. */
export const GLACIER_FAILED = 'Glacier data did not load.'
/** Said of a line opened from a link (spec 018; constitution I). */
export const SHARED_NOTE = 'A shared line is not advice, and not checked for today.'
/** Said of a line that lost points to fit a link, before it is copied and once opened. */
export const SIMPLIFIED_NOTE = 'Simplified for the link: short steep parts can be missing.'
/** Said while following is on and wherever a stretch was made with it (spec 015, FR-007). */
export const PATHS_NOTE =
  'Paths from OpenStreetMap. A path can need scrambling or climbing. In winter it can be buried or cross avalanche terrain.'
/** Said of a line from a file (spec 004, FR-008; constitution I). */
export const RECORDED_NOTE =
  'A recorded track says where someone went, not that it can be skied today.'
/** Said on the video and the poster, which cannot link to a bulletin. */
export const BULLETINS_NOTE = 'Avalanche bulletins: avalanches.org'
