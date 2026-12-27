import { makeCard } from '../card/makeCard'
import type { VideoLine } from '../video/record'
import { makePoster } from './makePoster'
import { PictureMaker } from './PictureMaker'

// Typed here, and never filled in from the file: both can say where and when.
const POSTER_FIELDS = [
  { label: 'Name, optional', length: 60 },
  { label: 'Date, optional', length: 40 },
]

interface Props {
  line: VideoLine
  onBusy: (busy: boolean) => void
}

function Poster({ line, onBusy }: Props) {
  return (
    <PictureMaker
      noun="poster"
      alt="Poster"
      intro={
        <>
          <p>A 3:4 picture for printing. The line and the picture stay on this device.</p>
          <p>It shows where the line goes. Trim it first to leave out the start or the end.</p>
        </>
      }
      fields={POSTER_FIELDS}
      make={([name = '', date = ''], options) => makePoster(line, { name, date }, options)}
      onBusy={onBusy}
    />
  )
}

function Card({ line, onBusy }: Props) {
  return (
    <PictureMaker
      noun="card"
      alt="Pocket card"
      intro={
        <>
          <p>A picture to keep on the phone and read without coverage.</p>
          <p>The line and the picture stay on this device. It has coordinates of the line.</p>
        </>
      }
      // As the panel shows it, where it is read before it goes into the picture.
      fields={[{ label: 'Name, optional', initial: line.name ?? '', length: 80 }]}
      make={([name = ''], options) => makeCard(line, name, options)}
      onBusy={onBusy}
    />
  )
}

/** The poster and the pocket card of a line, in one part loaded when the first is chosen. */
export default function LineMaker({ kind, ...props }: Props & { kind: 'poster' | 'card' }) {
  return kind === 'poster' ? <Poster {...props} /> : <Card {...props} />
}
