import assert from 'node:assert/strict'
import test from 'node:test'
import { calculatePayroll } from './payroll-utils.js'

test('monthly salary is prorated across scheduled days and includes overtime', () => {
  const month = '2026-12'
  const scheduledDates = Array.from({ length: 31 }, (_, index) => {
    const date = `${month}-${String(index + 1).padStart(2, '0')}`
    return date
  }).filter((date) => new Date(`${date}T00:00:00Z`).getUTCDay() !== 0)
  const attendanceByDate = Object.fromEntries(
    scheduledDates.map((date) => [date, { worker1: { workDays: 1 } }]),
  )
  attendanceByDate['2026-12-05'].worker1.overtimeAmount = 125000

  const report = calculatePayroll(
    [{ id: 'worker1', name: 'An', code: 'A01', salaryAmount: 8000000 }],
    attendanceByDate,
    month,
    '2026-12-31',
  )

  assert.equal(report.summaries[0].attendanceDays, scheduledDates.length)
  assert.equal(report.summaries[0].baseSalary, 8000000)
  assert.equal(report.summaries[0].overtime, 125000)
  assert.equal(report.summaries[0].total, 8125000)
  assert.equal(report.details.length, 31)
})

test('daily salary is paid only for completed days and Sunday overtime is included', () => {
  const attendanceByDate = {
    '2026-12-05': { worker1: { workDays: 1, overtimeAmount: 50000 } },
    '2026-12-06': { worker1: { overtimeAmount: 100000 } },
    '2026-12-07': { worker1: { checkIn: '2026-12-07T01:00:00.000Z' } },
  }

  const report = calculatePayroll(
    [{
      id: 'worker1',
      name: 'Bình',
      code: 'B01',
      salaryAmount: 150000,
      salaryType: 'daily',
    }],
    attendanceByDate,
    '2026-12',
    '2026-12-31',
  )
  const sundayDetail = report.details.find((detail) => detail.date === '2026-12-06')

  assert.equal(report.summaries[0].attendanceDays, 1)
  assert.equal(report.summaries[0].baseSalary, 150000)
  assert.equal(report.summaries[0].overtime, 150000)
  assert.equal(sundayDetail.weekday, 'Chủ nhật')
  assert.equal(sundayDetail.baseSalary, 0)
  assert.equal(sundayDetail.overtime, 100000)
})

test('shows the configured salary rate even when the month has no attendance', () => {
  const report = calculatePayroll(
    [{
      id: 'worker1',
      name: 'Cường',
      code: 'C01',
      salaryAmount: 150000,
      salaryType: 'daily',
    }],
    {},
    '2026-12',
    '2026-12-05',
  )

  assert.equal(report.summaries[0].salaryAmount, 150000)
  assert.equal(report.summaries[0].attendanceDays, 0)
  assert.equal(report.summaries[0].total, 0)
})

test('marks leave clearly and excludes base pay while keeping overtime', () => {
  const report = calculatePayroll(
    [{
      id: 'worker1',
      name: 'Dũng',
      code: 'D01',
      salaryAmount: 150000,
      salaryType: 'daily',
    }],
    {
      '2026-12-08': {
        worker1: {
          workDays: 1,
          overtimeAmount: 75000,
          leaveStatus: 'leave',
          leaveNote: 'Khám bệnh',
        },
      },
    },
    '2026-12',
    '2026-12-31',
  )
  const leaveDetail = report.details.find((detail) => detail.date === '2026-12-08')

  assert.equal(leaveDetail.isLeave, true)
  assert.equal(leaveDetail.status, 'Nghỉ - Khám bệnh')
  assert.equal(leaveDetail.workDays, 0)
  assert.equal(leaveDetail.baseSalary, 0)
  assert.equal(leaveDetail.overtime, 75000)
  assert.equal(report.summaries[0].total, 75000)
})

test('rejects invalid payroll months', () => {
  assert.throws(
    () => calculatePayroll([], {}, '2026-13', '2026-12-31'),
    /không hợp lệ/,
  )
})
