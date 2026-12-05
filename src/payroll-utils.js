import { getWeekdayLabel } from './date-utils.js'

function getMonthDates(month) {
  const match = /^(\d{4})-(\d{2})$/.exec(month)
  if (!match) throw new Error('Tháng tính lương không hợp lệ.')

  const year = Number(match[1])
  const monthNumber = Number(match[2])
  if (monthNumber < 1 || monthNumber > 12) {
    throw new Error('Tháng tính lương không hợp lệ.')
  }

  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  return Array.from({ length: daysInMonth }, (_, index) => {
    const day = String(index + 1).padStart(2, '0')
    return `${match[1]}-${match[2]}-${day}`
  })
}

function getWorkedDays(record) {
  if (!record) return 0

  const recordedDays = Number(record.workDays)
  if (Number.isFinite(recordedDays) && recordedDays > 0) {
    return Math.min(recordedDays, 1)
  }

  return record.checkOut ? 1 : 0
}

export function calculatePayroll(workers, attendanceByDate, month, asOfDate) {
  const dates = getMonthDates(month)
  const scheduledDates = dates.filter(
    (date) => getWeekdayLabel(date) !== 'Chủ nhật',
  )
  const scheduledDayIndexes = new Map(
    scheduledDates.map((date, index) => [date, index]),
  )

  const details = []
  const summaries = workers.map((worker) => {
    const salaryAmount = Number(worker.salaryAmount)
    const salary = Number.isFinite(salaryAmount) ? Math.max(0, Math.round(salaryAmount)) : 0
    const salaryType = worker.salaryType === 'daily' ? 'daily' : 'monthly'
    let attendanceDays = 0
    let baseSalary = 0
    let overtimeTotal = 0

    for (const date of dates) {
      const weekday = getWeekdayLabel(date)
      const record = attendanceByDate[date]?.[worker.id] ?? null
      const workDays = getWorkedDays(record)
      const overtime = Number.isFinite(Number(record?.overtimeAmount))
        ? Math.max(0, Math.round(Number(record.overtimeAmount)))
        : 0
      const isFutureDate = date > asOfDate
      const isLeave = record?.leaveStatus === 'leave'
      const dayIsWorked = !isFutureDate && !isLeave && workDays > 0
      const allocationIndex = scheduledDayIndexes.get(date)
      const monthlyDailyBase =
        salaryType === 'monthly'
          ? allocationIndex === undefined
            ? Math.floor(salary / scheduledDates.length)
            : Math.floor(salary / scheduledDates.length) +
              (allocationIndex < salary % scheduledDates.length ? 1 : 0)
          : salary
      const dailyBase = dayIsWorked
        ? Math.round(monthlyDailyBase * workDays)
        : 0

      attendanceDays += dayIsWorked ? workDays : 0
      baseSalary += dailyBase
      overtimeTotal += overtime

      details.push({
        workerId: worker.id,
        workerName: worker.name,
        workerCode: worker.code,
        date,
        weekday,
        isLeave,
        leaveNote: record?.leaveNote ?? '',
        status: isLeave
          ? record.leaveNote
            ? `Nghỉ - ${record.leaveNote}`
            : 'Nghỉ'
          : isFutureDate
            ? 'Chưa tới ngày'
          : weekday === 'Chủ nhật' && workDays === 0
            ? 'Chủ nhật nghỉ'
            : dayIsWorked
              ? 'Đủ công'
              : record?.checkIn
                ? 'Chưa đủ ca'
                : 'Không có ngày công',
        workDays: dayIsWorked ? workDays : 0,
        baseSalary: dailyBase,
        overtime,
        total: dailyBase + overtime,
      })
    }

    return {
      workerId: worker.id,
      workerName: worker.name,
      workerCode: worker.code,
      department: worker.department || '',
      salaryType,
      salaryAmount: salary,
      attendanceDays,
      baseSalary,
      overtime: overtimeTotal,
      total: baseSalary + overtimeTotal,
    }
  })

  return {
    scheduledDayCount: scheduledDates.length,
    summaries,
    details,
    totals: summaries.reduce(
      (totals, summary) => ({
        attendanceDays: totals.attendanceDays + summary.attendanceDays,
        baseSalary: totals.baseSalary + summary.baseSalary,
        overtime: totals.overtime + summary.overtime,
        total: totals.total + summary.total,
      }),
      { attendanceDays: 0, baseSalary: 0, overtime: 0, total: 0 },
    ),
  }
}
