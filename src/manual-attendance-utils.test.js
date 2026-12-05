import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createManualPunchRecord,
  getManualPunchTimestamp,
} from './manual-attendance-utils.js'

test('manual punch stores the current Vietnam time on the selected date', () => {
  assert.equal(
    getManualPunchTimestamp('2026-12-05', new Date('2026-12-05T03:04:05.000Z')),
    '2026-12-05T03:04:05.000Z',
  )
})

test('manual punch can enter the current clock time for a selected past day', () => {
  assert.equal(
    getManualPunchTimestamp('2026-12-04', new Date('2026-12-05T03:04:05.000Z')),
    '2026-12-04T03:04:05.000Z',
  )
})

test('manual punch rejects Sundays, future dates, and invalid dates', () => {
  assert.throws(
    () => getManualPunchTimestamp('2026-12-06', new Date('2026-12-05T03:04:05.000Z')),
    /Chủ nhật/,
  )
  assert.throws(
    () => getManualPunchTimestamp('2026-12-07', new Date('2026-12-05T03:04:05.000Z')),
    /ngày trong tương lai/,
  )
  assert.throws(
    () => getManualPunchTimestamp('not-a-date', new Date('2026-12-05T03:04:05.000Z')),
    /Ngày chấm công không hợp lệ/,
  )
})

test('manual check-in preserves overtime, leave data, and existing record fields', () => {
  const record = createManualPunchRecord(
    { overtimeAmount: 50000, leaveStatus: 'leave', leaveNote: 'Nghỉ phép' },
    {
      workerId: 'worker1',
      date: '2026-12-05',
      weekday: 'Thứ 7',
      action: 'checkIn',
      timestamp: '2026-12-05T03:04:05.000Z',
      updatedAt: 'updated-at',
    },
  ).record

  assert.equal(record.checkIn, '2026-12-05T03:04:05.000Z')
  assert.equal(record.checkOut, undefined)
  assert.equal(record.status, 'working')
  assert.equal(record.workDays, 0)
  assert.equal(record.overtimeAmount, 50000)
  assert.equal(record.leaveStatus, 'leave')
  assert.equal(record.leaveNote, 'Nghỉ phép')
})

test('manual checkout requires a check-in and only marks a day once', () => {
  const checkout = {
    workerId: 'worker1',
    date: '2026-12-05',
    weekday: 'Thứ 7',
    action: 'checkOut',
    timestamp: '2026-12-05T10:00:00.000Z',
    updatedAt: 'updated-at',
  }

  assert.match(
    createManualPunchRecord(null, checkout).error,
    /ghi giờ vào ca trước/,
  )

  const result = createManualPunchRecord({ checkIn: 'check-in' }, checkout)
  assert.equal(result.record.checkOut, checkout.timestamp)
  assert.equal(result.record.status, 'completed')
  assert.equal(result.record.workDays, 1)
  assert.match(
    createManualPunchRecord(
      { checkIn: 'check-in', checkOut: 'already-set' },
      checkout,
    ).error,
    /Đã có giờ ra ca/,
  )
})

test('manual check-in never overwrites an existing time', () => {
  const result = createManualPunchRecord(
    { checkIn: 'original-check-in' },
    {
      workerId: 'worker1',
      date: '2026-12-05',
      weekday: 'Thứ 7',
      action: 'checkIn',
      timestamp: 'new-check-in',
      updatedAt: 'updated-at',
    },
  )

  assert.match(result.error, /Đã có giờ vào ca/)
})
