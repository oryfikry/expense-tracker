const pad = (value) => String(value).padStart(2, '0')

export const localDateValue = (date = new Date()) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
export const today = () => localDateValue()
export const monthKey = (date) => date.slice(0, 7)
export const daysInMonth = (month) => {
  const [year, monthNumber] = month.split('-').map(Number)
  return new Date(year, monthNumber, 0).getDate()
}
export const formatDate = (date, options = { day: 'numeric', month: 'short', year: 'numeric' }) => new Intl.DateTimeFormat('id-ID', options).format(new Date(`${date}T12:00:00`))
export const formatDay = (date) => new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${date}T12:00:00`))
