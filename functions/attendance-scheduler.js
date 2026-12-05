const TIME_ZONE = 'Asia/Ho_Chi_Minh'

const WEEKDAY_LABELS = {
  Mon: 'Thứ 2',
  Tue: 'Thứ 3',
  Wed: 'Thứ 4',
  Thu: 'Thứ 5',
  Fri: 'Thứ 6',
  Sat: 'Thứ 7',
  Sun: 'Chủ nhật',
}

function getScheduleInfo(scheduledAt) {
  const date = scheduledAt instanceof Date
    ? new Date(scheduledAt.getTime())
    : new Date(scheduledAt)

  if (Number.isNaN(date.getTime())) {
    throw new Error('Thời điểm chạy lịch chấm công không hợp lệ.')
  }

  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map(({ type, value }) => [type, value]),
  )
  const localDate = `${parts.year}-${parts.month}-${parts.day}`
  const hour = Number(parts.hour)
  const weekday = WEEKDAY_LABELS[parts.weekday]
  const phase =
    weekday === 'Chủ nhật' || hour < 7
      ? 'off'
      : hour >= 17
        ? 'close'
        : 'start'

  return {
    date: localDate,
    weekday,
    phase,
    scheduledAt: date,
  }
}

function createAttendanceUpdates(workers, existingRecords, scheduledAt) {
  const schedule = getScheduleInfo(scheduledAt)
  const updates = {}

  if (schedule.phase === 'off') {
    return { ...schedule, updates }
  }

  const checkIn = new Date(`${schedule.date}T07:00:00+07:00`).toISOString()
  const checkOut = new Date(`${schedule.date}T17:00:00+07:00`).toISOString()

  for (const [workerId, worker] of Object.entries(workers ?? {})) {
    if (!worker || typeof worker !== 'object') continue

    const record = existingRecords?.[workerId] ?? {}
    const completed = schedule.phase === 'close' || Boolean(record.checkOut)
    const values = {
      workerId,
      date: schedule.date,
      weekday: schedule.weekday,
      status: completed ? 'completed' : 'working',
      workDays: completed ? 1 : 0,
    }

    if (!record.checkIn) values.checkIn = checkIn
    if (schedule.phase === 'close' && !record.checkOut) {
      values.checkOut = checkOut
    }

    const changedValues = Object.fromEntries(
      Object.entries(values).filter(([key, value]) => record[key] !== value),
    )

    if (Object.keys(changedValues).length === 0) continue

    changedValues.updatedAt = schedule.scheduledAt.toISOString()
    for (const [key, value] of Object.entries(changedValues)) {
      updates[`attendance/${schedule.date}/${workerId}/${key}`] = value
    }
  }

  return { ...schedule, updates }
}

module.exports = {
  TIME_ZONE,
  createAttendanceUpdates,
  getScheduleInfo,
}
