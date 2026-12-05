import { getApp, getApps, initializeApp } from '@firebase/app'
import { getDatabase } from '@firebase/database'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyCFgjjjgTcwQ3CszXEF6nvP6MN5U8tvF6o',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'chamcongtud.firebaseapp.com',
  databaseURL:
    import.meta.env.VITE_FIREBASE_DATABASE_URL ||
    'https://chamcongtud-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'chamcongtud',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'chamcongtud.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '137527608964',
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID ||
    '1:137527608964:web:369b5a195c262ec24064d1',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-DCHK3K1H2Z',
}

const missingSettings = Object.entries(firebaseConfig)
  .filter(([key, value]) => key !== 'measurementId' && !value)
  .map(([key]) => key)

export const firebaseSetupError = missingSettings.length
  ? `Thiếu cấu hình Firebase: ${missingSettings.join(', ')}.`
  : ''

const app = firebaseSetupError
  ? null
  : getApps().length
    ? getApp()
    : initializeApp(firebaseConfig)

export const database = app ? getDatabase(app) : null
