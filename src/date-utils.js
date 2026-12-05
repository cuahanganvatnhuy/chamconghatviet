const WEEKDAY_LABELS = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7']

export function getWeekdayLabel(dateValue) {
  const date = new Date(`${dateValue}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return ''

  return WEEKDAY_LABELS[date.getUTCDay()]
}

export function formatDateDmy(dateValue) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue)
  if (!match) return dateValue

  return `${match[3]}-${match[2]}-${match[1]}`
}
