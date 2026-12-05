import assert from 'node:assert/strict'
import test from 'node:test'
import { formatDateDmy, getWeekdayLabel } from './date-utils.js'

test('formats December 5, 2026 as Saturday', () => {
  assert.equal(getWeekdayLabel('2026-12-05'), 'Thứ 7')
})

test('formats Sunday as the weekly rest day', () => {
  assert.equal(getWeekdayLabel('2026-12-06'), 'Chủ nhật')
})

test('formats dates as day-month-year', () => {
  assert.equal(formatDateDmy('2026-12-01'), '01-12-2026')
})
