import type { ViewName } from '@ubac/map-engine'

const options: { id: ViewName; label: string }[] = [
  { id: 'europe', label: 'Europe' },
  { id: 'pirineus', label: 'Pyrenees' },
  { id: 'chamonix', label: 'Chamonix' },
]

interface Props {
  value: ViewName
  onChange: (view: ViewName) => void
}

export function ViewSwitcher({ value, onChange }: Props) {
  return (
    <fieldset className="segmented">
      <legend className="visually-hidden">Area</legend>
      {options.map((option) => (
        <label key={option.id} className="segmented__item">
          <input
            type="radio"
            name="view"
            value={option.id}
            checked={value === option.id}
            onChange={() => onChange(option.id)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  )
}
