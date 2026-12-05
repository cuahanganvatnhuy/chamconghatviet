const assert = require('node:assert/strict')
const test = require('node:test')
const { createAttendanceUpdates } = require('./attendance-scheduler')

test('records a Monday check-in at 07:00 Vietnam time', () => {
  const result = createAttendanceUpdates(
    { worker1: { name: 'Worker' } },
    {},
    '2026-12-07T00:00:00.000Z',
  )

  assert.equal(result.date, '2026-12-07')
  assert.equal(result.weekday, 'Thứ 2')
  assert.equal(result.phase, 'start')
  assert.equal(
    result.updates['attendance/2026-12-07/worker1/checkIn'],
    '2026-12-07T00:00:00.000Z',
  )
  assert.equal(result.updates['attendance/2026-12-07/worker1/workDays'], 0)
})

test('closes the shift at 17:00 and records one workday', () => {
  const result = createAttendanceUpdates(
    { worker1: { name: 'Worker' } },
    { worker1: { checkIn: '2026-12-07T00:00:00.000Z' } },
    '2026-12-07T10:00:00.000Z',
  )

  assert.equal(result.phase, 'close')
  assert.equal(
    result.updates['attendance/2026-12-07/worker1/checkOut'],
    '2026-12-07T10:00:00.000Z',
  )
  assert.equal(result.updates['attendance/2026-12-07/worker1/workDays'], 1)
  assert.equal(result.updates['attendance/2026-12-07/worker1/status'], 'completed')
})

test('does not create attendance on Sunday', () => {
  const result = createAttendanceUpdates(
    { worker1: { name: 'Worker' } },
    {},
    '2026-12-06T00:00:00.000Z',
  )

  assert.equal(result.weekday, 'Chủ nhật')
  assert.equal(result.phase, 'off')
  assert.deepEqual(result.updates, {})
})
