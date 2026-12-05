const { cert, initializeApp } = require('firebase-admin/app')
const { getDatabase } = require('firebase-admin/database')
const {
  createAttendanceUpdates,
  getScheduleInfo,
} = require('./attendance-scheduler')

async function runAutoAttendance() {
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT
  const databaseURL = process.env.FIREBASE_DATABASE_URL

  if (!serviceAccountJson || !databaseURL) {
    throw new Error(
      'Set the FIREBASE_SERVICE_ACCOUNT and FIREBASE_DATABASE_URL GitHub secrets.',
    )
  }

  const serviceAccount = JSON.parse(serviceAccountJson)
  const app = initializeApp({
    credential: cert(serviceAccount),
    databaseURL,
  })

  try {
    const database = getDatabase(app)
    const schedule = getScheduleInfo(new Date())

    if (schedule.phase === 'off') {
      console.log(`No attendance scheduled for ${schedule.weekday}.`)
      return
    }

    const [workersSnapshot, attendanceSnapshot] = await Promise.all([
      database.ref('workers').get(),
      database.ref(`attendance/${schedule.date}`).get(),
    ])
    const workers = workersSnapshot.val() ?? {}
    const result = createAttendanceUpdates(
      workers,
      attendanceSnapshot.val() ?? {},
      schedule.scheduledAt,
    )

    if (Object.keys(result.updates).length > 0) {
      await database.ref().update(result.updates)
    }

    console.log(JSON.stringify({
      date: result.date,
      weekday: result.weekday,
      phase: result.phase,
      workerCount: Object.keys(workers).length,
      updatedPathCount: Object.keys(result.updates).length,
    }))
  } finally {
    await app.delete()
  }
}

runAutoAttendance().catch((error) => {
  console.error('Automatic attendance failed.', error)
  process.exitCode = 1
})
