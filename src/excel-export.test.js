import assert from 'node:assert/strict'
import test from 'node:test'
import { strFromU8, unzipSync } from 'fflate'
import { createPayrollWorkbook } from './excel-export.js'

test('creates an Excel workbook with summary and daily detail sheets', () => {
  const workbook = createPayrollWorkbook(
    [
      [
        'Công nhân',
        'Mã',
        'Bộ phận',
        'Hình thức',
        'Mức lương',
        'Ngày công',
        'Lương cơ bản',
        'Tăng ca',
        'Tổng cộng',
      ],
      ['Nguyễn An', 'CN01', 'Tổ 1', 'Lương tháng', 8000000, 20, 8000000, 250000, 8250000],
    ],
    [
      ['Công nhân', 'Mã', 'Ngày', 'Thứ', 'Trạng thái', 'Ngày công', 'Lương cơ bản', 'Tăng ca', 'Tổng ngày'],
      ['Nguyễn An', 'CN01', '2026-12-05', 'Thứ 7', 'Đủ công', 1, 296296, 250000, 546296],
    ],
  )
  const files = unzipSync(workbook)
  const summary = strFromU8(files['xl/worksheets/sheet1.xml'])
  const detail = strFromU8(files['xl/worksheets/sheet2.xml'])
  const workbookXml = strFromU8(files['xl/workbook.xml'])

  assert.match(workbookXml, /name="Tổng hợp"/)
  assert.match(workbookXml, /name="Chi tiết ngày"/)
  assert.match(summary, /<v>8250000<\/v>/)
  assert.match(detail, /2026-12-05/)
  assert.match(detail, /<v>250000<\/v>/)
})

test('writes names as escaped text instead of spreadsheet formulas', () => {
  const workbook = createPayrollWorkbook(
    [['Công nhân'], ['=1+1 & <test>']],
    [['Công nhân'], ['=1+1 & <test>']],
  )
  const files = unzipSync(workbook)
  const summary = strFromU8(files['xl/worksheets/sheet1.xml'])

  assert.match(summary, /&lt;test&gt;/)
  assert.match(summary, /t="inlineStr"/)
  assert.doesNotMatch(summary, /<f>/)
})
