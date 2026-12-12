const pad = (n: number) => String(n).padStart(2, '0')
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const nowHM = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
/** "HH:MM" plus some hours, round the clock (22:00 + 8 = 06:00). */
export const addHours = (hm: string, hours: number) => {
  const [h, m] = hm.split(':').map(Number)
  const t = (((h * 60 + m + Math.round(hours * 60)) % 1440) + 1440) % 1440
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`
}
export const parseDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}
