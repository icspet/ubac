import { CC_BY_4_URL } from '../licence'

/** The source and layer of the drawn winter map, for its layer and for its legend. */
export const WINTER_SOURCE = 'ubac-winter'
/** Zooms the winter map is painted at. Under the first it is not, over the last it is enlarged. */
export const WINTER_MIN_ZOOM = 9
export const WINTER_MAX_ZOOM = 15
/** The credit of the forest, in the words ESA WorldCover asks for, with its licence. */
export const FOREST_ATTRIBUTION = `Adapted from © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, <a href="${CC_BY_4_URL}">CC BY 4.0</a>`
