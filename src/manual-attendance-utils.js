import { getWeekdayLabel } from './date-utils.js'

const TIME_ZONE = 'Asia/Ho_Chi_Minh'

function getLocalDateTime(date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map(({ type, value }) => [type, value]),
  )

  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}:${parts.second}`,
  }
}

export function getManualPunchTimestamp(selectedDate, now = new Date()) {
  const parsedDate = new Date(`${selectedDate}T00:00:00Z`)
  if (
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== selectedDate
  ) {
    throw new Error('Ngày chấm công không hợp lệ.')
  }
  if (getWeekdayLabel(selectedDate) === 'Chủ nhật') {
    throw new Error('Không thể chấm công vào Chủ nhật.')
  }

  const { date: today, time } = getLocalDateTime(now)
  if (selectedDate > today) {
    throw new Error('Không thể chấm công cho ngày trong tương lai.')
  }

  return new Date(`${selectedDate}T${time}+07:00`).toISOString()
}

export function createManualPunchRecord(
  currentRecord,
  { workerId, date, weekday, action, timestamp, updatedAt },
) {
  const existing =
    currentRecord && typeof currentRecord === 'object' ? currentRecord : {}

  if (action === 'checkIn') {
    if (existing.checkIn) {
      return { error: 'Đã có giờ vào ca cho công nhân này trong ngày đã chọn.' }
    }
    if (existing.checkOut || existing.workDays === 1 || existing.status === 'completed') {
      return { error: 'Ngày công đã hoàn tất, không thể ghi giờ vào ca.' }
    }

    return {
      record: {
        ...existing,
        workerId,
        date,
        weekday,
        checkIn: timestamp,
        status: 'working',
        workDays: 0,
        updatedAt,
      },
    }
  }

  if (action === 'checkOut') {
    if (!existing.checkIn) {
      return { error: 'Cần ghi giờ vào ca trước khi ghi giờ ra ca.' }
    }
    if (existing.checkOut) {
      return { error: 'Đã có giờ ra ca cho công nhân này trong ngày đã chọn.' }
    }

    return {
      record: {
        ...existing,
        workerId,
        date,
        weekday,
        checkOut: timestamp,
        status: 'completed',
        workDays: 1,
        updatedAt,
      },
    }
  }

  throw new Error('Loại chấm công thủ công không hợp lệ.')
}
