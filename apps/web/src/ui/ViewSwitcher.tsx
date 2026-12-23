import type { ViewName } from '@ubac/map-engine'
import { Segmented } from './Segmented'

const options: { id: ViewName; label: string }[] = [
  { id: 'europe', label: 'Europe' },
  { id: 'pirineus', label: 'Pyrenees' },
  { id: 'chamonix', label: 'Chamonix' },
]

interface Props {
  /** Null while the camera is at none of the views. */
  value: ViewName | null
  onChange: (view: ViewName) => void
}

export function ViewSwitcher({ value, onChange }: Props) {
  return <Segmented legend="Area" name="view" options={options} value={value} onChange={onChange} />
}
