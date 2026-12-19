export interface Part {
  text: string
  bold: boolean
}

/** One character without its accent, lower case, and always one UTF-16 unit long. */
function fold(char: string): string {
  const base = char.normalize('NFD')[0] ?? char
  const lower = base.toLowerCase()
  return lower.length === 1 ? lower : base
}

const folded = (text: string) => Array.from(text, fold).join('')

/**
 * Splits a result name into parts and marks the ones the typed words start: "Vall d'Ordino" for
 * "ordino" gives "Vall d'" and "Ordino" in bold. Case and accents do not count; the name keeps
 * the way it is written.
 */
export function highlightParts(name: string, query: string): Part[] {
  const haystack = folded(name)
  const bold = new Array<boolean>(name.length).fill(false)
  for (const word of folded(query).split(/\s+/)) {
    if (word === '') continue
    for (let at = haystack.indexOf(word); at !== -1; at = haystack.indexOf(word, at + 1)) {
      // A word must start where a word starts in the name.
      if (at > 0 && /[\p{L}\p{N}]/u.test(haystack[at - 1] ?? '')) continue
      for (let i = at; i < at + word.length; i++) bold[i] = true
    }
  }
  const parts: Part[] = []
  for (let i = 0; i < name.length; i++) {
    const last = parts.at(-1)
    const isBold = bold[i] === true
    if (last && last.bold === isBold) last.text += name[i]
    else parts.push({ text: name[i] ?? '', bold: isBold })
  }
  return parts
}
