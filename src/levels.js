export const levelSelect = true

// In play order. The loader and simulation use one-based room numbers.
export const levels = [
  { id: '1-1', name: 'Turnstiles' },
  { id: '1-2', name: 'Lap Pool' },
  { id: '1-3', name: 'Kiddie Fountains' },
  { id: '1-4', name: 'Slide Tower' },
  { id: '2-1', name: 'Filter Gallery' },
  { id: '2-2', name: 'Pump Hall' },
  { id: '2-3', name: 'Changing Rooms' },
  { id: '2-4', name: 'Drain Shaft' },
]

export function startRoom(search, rooms = levels) {
  const value = new URLSearchParams(search).get('room')
  if (!value) return 1
  const id = value.includes('-') ? value : value + '-1'
  return rooms.findIndex((room) => room.id === id) + 1 || 1
}

export function roomShortcut(code, playing, current) {
  if (playing) {
    if (code === 'BracketRight') return (current % levels.length) + 1
    if (code === 'BracketLeft') return current === 1 ? levels.length : current - 1
  } else if (/^(Digit|Numpad)[1-9]$/.test(code)) {
    const n = Number(code.at(-1))
    if (n <= levels.length) return n
  }
}
