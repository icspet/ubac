interface Props {
  pressed: boolean
  onChange: (pressed: boolean) => void
}

export function LayerToggle({ pressed, onChange }: Props) {
  return (
    <button
      type="button"
      className="layer-toggle surface"
      aria-pressed={pressed}
      aria-controls={pressed ? 'slope-legend' : undefined}
      onClick={() => onChange(!pressed)}
    >
      <span className="layer-toggle__mark" aria-hidden="true" />
      Slope
    </button>
  )
}
