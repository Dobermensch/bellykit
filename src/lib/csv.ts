export function parseCsv(text: string, delimiter = ','): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let i = 0
  let quoted = false
  const src = text.replace(/^\uFEFF/, '')
  while (i < src.length) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"'
          i += 2
          continue
        }
        quoted = false
        i++
        continue
      }
      cell += ch
      i++
      continue
    }
    if (ch === '"') {
      quoted = true
      i++
      continue
    }
    if (ch === delimiter) {
      row.push(cell)
      cell = ''
      i++
      continue
    }
    if (ch === '\n' || ch === '\r') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
      if (ch === '\r' && src[i + 1] === '\n') i++
      i++
      continue
    }
    cell += ch
    i++
  }
  if (cell.length || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.length))
}

export function toCsv(rows: string[][], delimiter = ','): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          if (/["\n\r,]/.test(cell) || cell.includes(delimiter)) return `"${cell.replace(/"/g, '""')}"`
          return cell
        })
        .join(delimiter),
    )
    .join('\n')
}

export function csvToObjects(text: string, delimiter = ','): Record<string, string>[] {
  const rows = parseCsv(text, delimiter)
  if (!rows.length) return []
  const headers = rows[0].map((h, i) => h || `column_${i + 1}`)
  return rows.slice(1).map((row) => {
    const obj: Record<string, string> = {}
    headers.forEach((h, i) => {
      obj[h] = row[i] ?? ''
    })
    return obj
  })
}

export function objectsToCsv(items: Record<string, unknown>[]): string {
  if (!items.length) return ''
  const headers = Array.from(new Set(items.flatMap((item) => Object.keys(item))))
  const rows = [headers, ...items.map((item) => headers.map((h) => stringifyCell(item[h])))]
  return toCsv(rows)
}

function stringifyCell(value: unknown) {
  if (value == null) return ''
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}
