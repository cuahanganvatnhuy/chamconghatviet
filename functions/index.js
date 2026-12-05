const { initializeApp } = require('firebase-admin/app')
const { getDatabase } = require('firebase-admin/database')
const { logger } = require('firebase-functions')
const { onSchedule } = require('firebase-functions/v2/scheduler')
const {
  TIME_ZONE,
  createAttendanceUpdates,
  getScheduleInfo,
} = require('./attendance-scheduler')

initializeApp()

const database = getDatabase()

exports.autoAttendance = onSchedule(
  {
    schedule: '0 7,17 * * 1-6',
    timeZone: TIME_ZONE,
    region: 'asia-southeast1',
  },
  async (event) => {
    const scheduledAt = new Date(event.scheduleTime)
    const schedule = getScheduleInfo(scheduledAt)

    if (schedule.phase === 'off') return

    const [workersSnapshot, attendanceSnapshot] = await Promise.all([
      database.ref('workers').get(),
      database.ref(`attendance/${schedule.date}`).get(),
    ])
    const result = createAttendanceUpdates(
      workersSnapshot.val() ?? {},
      attendanceSnapshot.val() ?? {},
      scheduledAt,
    )

    if (Object.keys(result.updates).length > 0) {
      await database.ref().update(result.updates)
    }

    logger.info('Automatic attendance schedule completed.', {
      date: result.date,
      weekday: result.weekday,
      phase: result.phase,
      workerCount: Object.keys(workersSnapshot.val() ?? {}).length,
      updatedPathCount: Object.keys(result.updates).length,
    })
  },
)
