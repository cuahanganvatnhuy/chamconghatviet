import { useEffect, useMemo, useState } from 'react'
import {
  get,
  onValue,
  push,
  ref,
  runTransaction,
  set,
  update,
} from '@firebase/database'
import {
  ArrowDownToLine,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronDown,
  CircleHelp,
  Clock3,
  Factory,
  FileSpreadsheet,
  LayoutDashboard,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { formatDateDmy, getWeekdayLabel } from './date-utils'
import { createPayrollWorkbook } from './excel-export'
import { database, firebaseSetupError } from './firebase'
import {
  createManualPunchRecord,
  getManualPunchTimestamp,
} from './manual-attendance-utils'
import { calculatePayroll } from './payroll-utils'
import './App.css'

const TIME_ZONE = 'Asia/Ho_Chi_Minh'

function getLocalDate() {
  const dateParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const parts = Object.fromEntries(dateParts.map(({ type, value }) => [type, value]))

  return `${parts.year}-${parts.month}-${parts.day}`
}

function getLocalMonth() {
  return getLocalDate().slice(0, 7)
}

function formatTime(value) {
  if (!value) return '--:--'

  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function formatSalary(value) {
  if (value === undefined || value === null || value === '') return '—'

  const amount = Number(value)
  if (!Number.isFinite(amount)) return '—'

  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(amount)
}

function formatSalaryInput(value) {
  return value.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

function getInitials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

function getViewFromHash() {
  const view = window.location.hash.slice(1)
  return ['attendance', 'workers', 'payroll'].includes(view) ? view : 'dashboard'
}

function App() {
  const [workers, setWorkers] = useState([])
  const [attendanceByDate, setAttendanceByDate] = useState({})
  const [activeView, setActiveView] = useState(getViewFromHash)
  const [selectedDate, setSelectedDate] = useState(getLocalDate)
  const [payrollMonth, setPayrollMonth] = useState(getLocalMonth)
  const [detailWorkerFilter, setDetailWorkerFilter] = useState('')
  const [search, setSearch] = useState('')
  const [isAddOpen, setIsAddOpen] = useState(false)
  const [editingWorker, setEditingWorker] = useState(null)
  const [workerToDelete, setWorkerToDelete] = useState(null)
  const [isOvertimeOpen, setIsOvertimeOpen] = useState(false)
  const [isManualAttendanceOpen, setIsManualAttendanceOpen] = useState(false)
  const [editingLeaveDetail, setEditingLeaveDetail] = useState(null)
  const [leaveNote, setLeaveNote] = useState('')
  const [overtimeWorkerId, setOvertimeWorkerId] = useState('')
  const [manualWorkerIds, setManualWorkerIds] = useState([])
  const [overtimeAmount, setOvertimeAmount] = useState('')
  const [workerName, setWorkerName] = useState('')
  const [workerCode, setWorkerCode] = useState('')
  const [department, setDepartment] = useState('')
  const [salaryAmount, setSalaryAmount] = useState('')
  const [salaryType, setSalaryType] = useState('monthly')
  const [loading, setLoading] = useState(Boolean(database))
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [savingOvertime, setSavingOvertime] = useState(false)
  const [savingManualAttendance, setSavingManualAttendance] = useState(false)
  const [savingLeave, setSavingLeave] = useState(false)
  const [connectionState, setConnectionState] = useState(
    database ? 'connecting' : 'error',
  )
  const [firebaseError, setFirebaseError] = useState(firebaseSetupError)
  const [operationError, setOperationError] = useState('')
  const [manualAttendanceMessage, setManualAttendanceMessage] = useState('')

  useEffect(() => {
    const syncViewWithHash = () => setActiveView(getViewFromHash())
    window.addEventListener('hashchange', syncViewWithHash)

    return () => window.removeEventListener('hashchange', syncViewWithHash)
  }, [])

  useEffect(() => {
    if (!database) return undefined

    let workersLoaded = false
    let attendanceLoaded = false
    const markConnected = () => {
      if (workersLoaded && attendanceLoaded) {
        setConnectionState('connected')
        setFirebaseError('')
        setLoading(false)
      }
    }

    const unsubscribeWorkers = onValue(
      ref(database, 'workers'),
      (snapshot) => {
        const workerData = snapshot.val() ?? {}
        setWorkers(
          Object.entries(workerData).map(([id, worker]) => ({ id, ...worker })),
        )
        workersLoaded = true
        markConnected()
      },
      (error) => {
        setConnectionState('error')
        setFirebaseError(error.message)
        setLoading(false)
      },
    )

    const unsubscribeAttendance = onValue(
      ref(database, 'attendance'),
      (snapshot) => {
        setAttendanceByDate(snapshot.val() ?? {})
        attendanceLoaded = true
        markConnected()
      },
      (error) => {
        setConnectionState('error')
        setFirebaseError(error.message)
        setLoading(false)
      },
    )

    return () => {
      unsubscribeWorkers()
      unsubscribeAttendance()
    }
  }, [])

  const attendance = attendanceByDate[selectedDate] ?? {}
  const sortedWorkers = useMemo(
    () => [...workers].sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    [workers],
  )
  const filteredWorkers = sortedWorkers.filter((worker) => {
    const searchText = `${worker.name} ${worker.code} ${worker.department}`.toLowerCase()
    return searchText.includes(search.trim().toLowerCase())
  })

  const presentCount = workers.filter(
    (worker) => attendance[worker.id]?.checkIn,
  ).length
  const checkedOutCount = workers.filter(
    (worker) =>
      attendance[worker.id]?.workDays === 1 || attendance[worker.id]?.checkOut,
  ).length
  const dailyOvertimeTotal = workers.reduce(
    (total, worker) => total + (Number(attendance[worker.id]?.overtimeAmount) || 0),
    0,
  )
  const selectedOvertimeWorker = workers.find(
    (worker) => worker.id === overtimeWorkerId,
  )
  const selectedOvertimeAmount =
    Number(attendance[overtimeWorkerId]?.overtimeAmount) || 0
  const isToday = selectedDate === getLocalDate()
  const selectedWeekday = getWeekdayLabel(selectedDate)
  const isWorkersPage = activeView === 'workers'
  const isPayrollPage = activeView === 'payroll'
  const isDashboardPage = activeView === 'dashboard'
  const payrollReport = useMemo(
    () => calculatePayroll(sortedWorkers, attendanceByDate, payrollMonth, getLocalDate()),
    [sortedWorkers, attendanceByDate, payrollMonth],
  )
  const visiblePayrollSummaries = payrollReport.summaries.filter((summary) =>
    filteredWorkers.some((worker) => worker.id === summary.workerId),
  )
  const visiblePayrollDetails = detailWorkerFilter
    ? payrollReport.details.filter(
        (detail) =>
          detailWorkerFilter === 'all' || detail.workerId === detailWorkerFilter,
      )
    : []
  const pageTitle = isWorkersPage
    ? 'Danh sách công nhân'
    : isPayrollPage
      ? 'Tính lương'
      : activeView === 'attendance'
      ? 'Bảng chấm công'
      : 'Tổng quan chấm công'

  function handleDateChange(event) {
    setSelectedDate(event.target.value)
    setManualAttendanceMessage('')
    setOperationError('')
  }

  function openLeaveEditor(detail) {
    setOperationError('')
    setLeaveNote(detail.leaveNote)
    setEditingLeaveDetail(detail)
  }

  function closeLeaveEditor() {
    if (savingLeave) return
    setEditingLeaveDetail(null)
    setOperationError('')
  }

  async function handleSaveLeave(event) {
    event.preventDefault()
    setOperationError('')
    if (!database || !editingLeaveDetail) {
      setOperationError(firebaseSetupError || 'Firebase chưa được cấu hình.')
      return
    }

    setSavingLeave(true)
    try {
      await update(
        ref(
          database,
          `attendance/${editingLeaveDetail.date}/${editingLeaveDetail.workerId}`,
        ),
        {
          leaveStatus: 'leave',
          leaveNote: leaveNote.trim() || null,
          updatedAt: new Date().toISOString(),
        },
      )
      setEditingLeaveDetail(null)
      setLeaveNote('')
    } catch (error) {
      setOperationError(`Không thể lưu ngày nghỉ: ${error.message}`)
    } finally {
      setSavingLeave(false)
    }
  }

  async function handleClearLeave(detail) {
    if (!database) {
      setOperationError(firebaseSetupError || 'Firebase chưa được cấu hình.')
      return
    }

    setOperationError('')
    setSavingLeave(true)
    try {
      const attendanceRef = ref(
        database,
        `attendance/${detail.date}/${detail.workerId}`,
      )

      await update(attendanceRef, {
        leaveStatus: null,
        leaveNote: null,
        updatedAt: new Date().toISOString(),
      })

      setEditingLeaveDetail(null)
      setLeaveNote('')
    } catch (error) {
      setOperationError(`Không thể bỏ đánh dấu nghỉ: ${error.message}`)
    } finally {
      setSavingLeave(false)
    }
  }

  function handleExportPayroll() {
    setOperationError('')
    try {
      const summaryRows = [
        [
          'Công nhân',
          'Mã công nhân',
          'Bộ phận',
          'Hình thức lương',
          'Mức lương theo hồ sơ (VNĐ)',
          'Ngày công',
          'Lương cơ bản (VNĐ)',
          'Tăng ca (VNĐ)',
          'Tổng lương (VNĐ)',
        ],
        ...payrollReport.summaries.map((summary) => [
          summary.workerName,
          summary.workerCode,
          summary.department,
          summary.salaryType === 'daily' ? 'Lương ngày' : 'Lương tháng',
          summary.salaryAmount,
          summary.attendanceDays,
          summary.baseSalary,
          summary.overtime,
          summary.total,
        ]),
        [
          'TỔNG CỘNG',
          '',
          '',
          '',
          '',
          payrollReport.totals.attendanceDays,
          payrollReport.totals.baseSalary,
          payrollReport.totals.overtime,
          payrollReport.totals.total,
        ],
      ]
      const detailRows = [
        [
          'Công nhân',
          'Mã công nhân',
          'Ngày',
          'Thứ',
          'Trạng thái',
          'Ngày công',
          'Lương cơ bản (VNĐ)',
          'Tăng ca (VNĐ)',
          'Tổng ngày (VNĐ)',
        ],
        ...payrollReport.details.map((detail) => [
          detail.workerName,
          detail.workerCode,
          formatDateDmy(detail.date),
          detail.weekday,
          detail.status,
          detail.workDays,
          detail.baseSalary,
          detail.overtime,
          detail.total,
        ]),
        [
          'TỔNG CỘNG',
          '',
          '',
          '',
          '',
          payrollReport.totals.attendanceDays,
          payrollReport.totals.baseSalary,
          payrollReport.totals.overtime,
          payrollReport.totals.total,
        ],
      ]
      const workbook = createPayrollWorkbook(summaryRows, detailRows)
      const file = new Blob([workbook], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      const url = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = url
      link.download = `Bang_luong_${payrollMonth}.xlsx`
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      setOperationError(`Không thể xuất bảng lương: ${error.message}`)
    }
  }

  function openOvertimeDialog() {
    setOvertimeWorkerId(sortedWorkers[0]?.id ?? '')
    setOvertimeAmount('')
    setOperationError('')
    setIsOvertimeOpen(true)
  }

  function closeOvertimeDialog() {
    if (savingOvertime) return
    setIsOvertimeOpen(false)
    setOperationError('')
  }

  async function handleAddOvertime(event) {
    event.preventDefault()
    setOperationError('')

    const amount = Number(overtimeAmount)
    if (!database) {
      setOperationError(firebaseSetupError || 'Firebase chưa được cấu hình.')
      return
    }
    if (!overtimeWorkerId || !workers.some((worker) => worker.id === overtimeWorkerId)) {
      setOperationError('Vui lòng chọn công nhân.')
      return
    }
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setOperationError('Vui lòng nhập số tiền tăng ca lớn hơn 0.')
      return
    }

    setSavingOvertime(true)
    try {
      const result = await runTransaction(
        ref(
          database,
          `attendance/${selectedDate}/${overtimeWorkerId}/overtimeAmount`,
        ),
        (currentAmount) => (Number(currentAmount) || 0) + amount,
      )

      if (!result.committed) {
        throw new Error('Không thể cộng tiền tăng ca vào dữ liệu.')
      }

      setIsOvertimeOpen(false)
      setOvertimeAmount('')
    } catch (error) {
      setOperationError(`Không thể cộng tiền tăng ca: ${error.message}`)
    } finally {
      setSavingOvertime(false)
    }
  }

  function openManualAttendanceDialog() {
    setOperationError('')
    setManualAttendanceMessage('')
    setManualWorkerIds([])
    setIsManualAttendanceOpen(true)
  }

  function closeManualAttendanceDialog() {
    if (savingManualAttendance) return
    setIsManualAttendanceOpen(false)
    setOperationError('')
  }

  async function handleManualAttendance(action) {
    setOperationError('')

    if (!database) {
      setOperationError(firebaseSetupError || 'Firebase chưa được cấu hình.')
      return
    }
    const selectedManualWorkers = workers.filter((worker) =>
      manualWorkerIds.includes(worker.id),
    )
    if (selectedManualWorkers.length === 0) {
      setOperationError('Vui lòng chọn ít nhất một công nhân.')
      return
    }

    let timestamp
    try {
      timestamp = getManualPunchTimestamp(selectedDate)
    } catch (error) {
      setOperationError(error.message)
      return
    }

    const updatedAt = new Date().toISOString()
    setSavingManualAttendance(true)

    try {
      const results = await Promise.allSettled(
        selectedManualWorkers.map(async (worker) => {
          let transactionError = ''
          const result = await runTransaction(
            ref(database, `attendance/${selectedDate}/${worker.id}`),
            (currentRecord) => {
              const outcome = createManualPunchRecord(currentRecord, {
                workerId: worker.id,
                date: selectedDate,
                weekday: selectedWeekday,
                action,
                timestamp,
                updatedAt,
              })
              if (outcome.error) {
                transactionError = outcome.error
                return undefined
              }

              return outcome.record
            },
          )

          return {
            worker,
            committed: result.committed,
            error: transactionError,
          }
        }),
      )
      const outcomes = results.map((result, index) => {
        const worker = selectedManualWorkers[index]
        if (result.status === 'rejected') {
          const reason = result.reason
          return {
            worker,
            committed: false,
            error: reason instanceof Error ? reason.message : String(reason),
          }
        }

        return result.value
      })
      const succeeded = outcomes.filter((outcome) => outcome.committed)
      const failed = outcomes.filter((outcome) => !outcome.committed)

      if (failed.length > 0) {
        setManualWorkerIds(failed.map(({ worker }) => worker.id))
        setOperationError(
          `${succeeded.length > 0 ? `Đã ghi cho ${succeeded.length} công nhân. ` : ''}` +
            `Chưa ghi được: ${failed.map(({ worker, error }) => `${worker.name}: ${error || 'không thể cập nhật'}`).join('; ')}`,
        )
        return
      }

      setManualAttendanceMessage(
        `Đã ghi giờ ${action === 'checkIn' ? 'vào ca' : 'ra ca'} lúc ${formatTime(timestamp)} cho ${succeeded.length} công nhân ngày ${formatDateDmy(selectedDate)}.`,
      )
      setManualWorkerIds([])
      setIsManualAttendanceOpen(false)
    } catch (error) {
      setOperationError(`Không thể chấm công thủ công: ${error.message}`)
    } finally {
      setSavingManualAttendance(false)
    }
  }

  function resetWorkerForm() {
    setWorkerName('')
    setWorkerCode('')
    setDepartment('')
    setSalaryAmount('')
    setSalaryType('monthly')
  }

  function openAddWorker() {
    resetWorkerForm()
    setEditingWorker(null)
    setOperationError('')
    setIsAddOpen(true)
  }

  function openEditWorker(worker) {
    setWorkerName(worker.name ?? '')
    setWorkerCode(worker.code ?? '')
    setDepartment(worker.department ?? '')
    setSalaryAmount(
      worker.salaryAmount === undefined || worker.salaryAmount === null
        ? ''
        : String(worker.salaryAmount),
    )
    setSalaryType(worker.salaryType === 'daily' ? 'daily' : 'monthly')
    setEditingWorker(worker)
    setOperationError('')
    setIsAddOpen(true)
  }

  function closeWorkerModal() {
    setIsAddOpen(false)
    setEditingWorker(null)
    setOperationError('')
  }

  async function handleSaveWorker(event) {
    event.preventDefault()
    setOperationError('')

    const name = workerName.trim()
    const code = workerCode.trim()
    const team = department.trim()
    const salary = Number(salaryAmount)

    if (!database) {
      setOperationError(firebaseSetupError || 'Firebase chưa được cấu hình.')
      return
    }

    if (!Number.isFinite(salary) || salary <= 0) {
      setOperationError('Vui lòng nhập mức lương lớn hơn 0.')
      return
    }

    if (
      workers.some(
        (worker) =>
          worker.id !== editingWorker?.id &&
          worker.code?.toLowerCase() === code.toLowerCase(),
      )
    ) {
      setOperationError('Mã công nhân này đã tồn tại.')
      return
    }

    setSaving(true)
    try {
      const workerData = {
        name,
        code,
        department: team,
        salaryAmount: salary,
        salaryType,
        updatedAt: new Date().toISOString(),
      }

      if (editingWorker) {
        await update(ref(database, `workers/${editingWorker.id}`), workerData)
      } else {
        const newWorkerRef = push(ref(database, 'workers'))
        await set(newWorkerRef, {
          ...workerData,
          createdAt: new Date().toISOString(),
        })
      }

      resetWorkerForm()
      closeWorkerModal()
    } catch (error) {
      setOperationError(
        `Không thể ${editingWorker ? 'cập nhật' : 'thêm'} công nhân: ${error.message}`,
      )
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteWorker() {
    if (!database || !workerToDelete) return

    setDeleting(true)
    setOperationError('')
    try {
      const attendanceSnapshot = await get(ref(database, 'attendance'))
      const attendanceByDate = attendanceSnapshot.val() ?? {}
      const updates = {
        [`workers/${workerToDelete.id}`]: null,
      }

      for (const [date, dayRecords] of Object.entries(attendanceByDate)) {
        if (
          dayRecords &&
          Object.prototype.hasOwnProperty.call(dayRecords, workerToDelete.id) &&
          dayRecords[workerToDelete.id] !== null
        ) {
          updates[`attendance/${date}/${workerToDelete.id}`] = null
        }
      }

      await update(ref(database), updates)
      setWorkerToDelete(null)
    } catch (error) {
      setOperationError(`Không thể xóa công nhân: ${error.message}`)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#dashboard" aria-label="Hạt Việt Food">
          <span className="brand-mark"><Factory size={21} /></span>
          <span className="brand-copy">
            <strong>Hạt Việt Food</strong>
            <small>QUẢN LÝ NHÂN SỰ</small>
          </span>
        </a>

        <div className="workspace-label">MENU CHÍNH</div>
        <nav className="side-nav" aria-label="Điều hướng chính">
          <a
            className={`nav-link ${activeView === 'dashboard' ? 'active' : ''}`}
            href="#dashboard"
            aria-current={activeView === 'dashboard' ? 'page' : undefined}
            onClick={() => setActiveView('dashboard')}
          >
            <LayoutDashboard size={18} />
            <span>Tổng quan</span>
          </a>
          <a
            className={`nav-link ${activeView === 'attendance' ? 'active' : ''}`}
            href="#attendance"
            aria-current={activeView === 'attendance' ? 'page' : undefined}
            onClick={() => setActiveView('attendance')}
          >
            <Clock3 size={18} />
            <span>Chấm công</span>
          </a>
          <a
            className={`nav-link ${activeView === 'workers' ? 'active' : ''}`}
            href="#workers"
            aria-current={activeView === 'workers' ? 'page' : undefined}
            onClick={() => setActiveView('workers')}
          >
            <Users size={18} />
            <span>Công nhân</span>
            <span className="nav-count">{workers.length}</span>
          </a>
          <a
            className={`nav-link ${isPayrollPage ? 'active' : ''}`}
            href="#payroll"
            aria-current={isPayrollPage ? 'page' : undefined}
            onClick={() => setActiveView('payroll')}
          >
            <Wallet size={18} />
            <span>Tính lương</span>
          </a>
        </nav>

        <div className="sidebar-bottom">
          <div className="help-card">
            <span className="help-icon"><CircleHelp size={17} /></span>
            <strong>Cần hỗ trợ?</strong>
            <p>Liên hệ quản trị viên nếu bạn gặp vấn đề với dữ liệu.</p>
          </div>
          <div className="profile">
            <div className="profile-avatar">QT</div>
            <div className="profile-copy">
              <strong>Quản trị viên</strong>
              <span>Quản lý hệ thống</span>
            </div>
            <button type="button" className="icon-button profile-menu" aria-label="Tùy chọn tài khoản">
              <ChevronDown size={16} />
            </button>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>Trang chủ</span>
            <span className="breadcrumb-divider">/</span>
            <strong>{pageTitle}</strong>
          </div>
          <div className="topbar-actions">
            <span className={`connection-pill ${connectionState}`}>
              <span className="connection-dot" />
              {connectionState === 'connected'
                ? 'Đã kết nối Firebase'
                : connectionState === 'connecting'
                  ? 'Đang kết nối'
                  : 'Chưa kết nối'}
            </span>
            <button type="button" className="icon-button settings-button" aria-label="Cài đặt">
              <Settings size={18} />
            </button>
          </div>
        </header>

        <div className="page-content">
          <section className="page-heading">
            <div>
              <p className="eyebrow">
                {isWorkersPage
                  ? 'QUẢN LÝ NHÂN SỰ'
                  : isPayrollPage
                    ? 'BẢNG LƯƠNG'
                  : activeView === 'attendance'
                    ? 'THEO DÕI CA LÀM'
                    : 'BẢNG ĐIỀU KHIỂN'}
              </p>
              <h1>{pageTitle}</h1>
              <p className="page-subtitle">
                {isWorkersPage
                  ? 'Quản lý hồ sơ, thông tin và mức lương công nhân.'
                  : isPayrollPage
                    ? 'Tổng hợp lương theo ngày công, chi tiết tăng ca và xuất Excel.'
                  : activeView === 'attendance'
                    ? 'Theo dõi và cập nhật giờ vào ca, tan ca.'
                    : 'Theo dõi tình hình làm việc của công nhân trong ngày.'}
              </p>
            </div>
            {isPayrollPage ? (
              <button
                type="button"
                className="primary-button"
                onClick={handleExportPayroll}
                disabled={loading || !database || Boolean(firebaseError) || workers.length === 0}
              >
                <FileSpreadsheet size={17} />
                Xuất Excel
              </button>
            ) : activeView !== 'attendance' ? (
              <button type="button" className="primary-button" onClick={openAddWorker}>
                <Plus size={18} />
                Thêm công nhân
              </button>
            ) : null}
          </section>

          {firebaseError && (
            <div className="notice error-notice" role="alert">
              <ShieldAlert size={19} />
              <div>
                <strong>Không thể tải dữ liệu từ Firebase</strong>
                <p>{firebaseError}</p>
                {database && (
                  <p className="notice-help">
                    Kiểm tra cấu hình Realtime Database và quyền truy cập trong Firebase Console.
                  </p>
                )}
              </div>
            </div>
          )}

          {operationError &&
            !isAddOpen &&
            !workerToDelete &&
            !isOvertimeOpen &&
            !isManualAttendanceOpen &&
            !editingLeaveDetail && (
            <div className="notice error-notice operation-notice" role="alert">
              <ShieldAlert size={19} />
              <p>{operationError}</p>
              <button
                type="button"
                className="icon-button"
                onClick={() => setOperationError('')}
                aria-label="Đóng thông báo"
              >
                <X size={16} />
              </button>
            </div>
          )}

          {isDashboardPage && (
            <section className="stats-grid" aria-label="Thống kê chấm công">
            <article className="stat-card">
              <div className="stat-topline">
                <span className="stat-icon slate"><Users size={19} /></span>
                <span className="stat-caption">Tổng nhân sự</span>
              </div>
              <div className="stat-value">{loading ? '—' : workers.length}</div>
              <div className="stat-footnote">Công nhân đang quản lý</div>
            </article>
            <article className="stat-card">
              <div className="stat-topline">
                <span className="stat-icon green"><CheckCheck size={19} /></span>
                <span className="stat-caption">Đã vào ca</span>
              </div>
              <div className="stat-value">{loading ? '—' : presentCount}</div>
              <div className="stat-footnote">Có ghi nhận giờ vào</div>
            </article>
            <article className="stat-card">
              <div className="stat-topline">
                <span className="stat-icon blue"><ArrowDownToLine size={19} /></span>
                <span className="stat-caption">Đủ ngày công</span>
              </div>
              <div className="stat-value">{loading ? '—' : checkedOutCount}</div>
              <div className="stat-footnote">Hoàn thành ca đến 17:00</div>
            </article>
            <article className="stat-card">
              <div className="stat-topline">
                <span className="stat-icon amber"><Clock3 size={19} /></span>
                <span className="stat-caption">Chưa vào ca</span>
              </div>
              <div className="stat-value">{loading ? '—' : workers.length - presentCount}</div>
              <div className="stat-footnote">Chưa có giờ vào trong ngày đã chọn</div>
            </article>
            </section>
          )}

          {!isPayrollPage && <section className="attendance-panel">
            <div className="panel-heading">
              <div>
                <h2>{isWorkersPage ? 'Danh sách công nhân' : 'Bảng chấm công'}</h2>
                <p>
                  {isWorkersPage
                    ? 'Thông tin nhân viên, bộ phận và mức lương.'
                    : 'Danh sách giờ vào ca và tan ca của từng công nhân.'}
                </p>
              </div>
              {!isWorkersPage && (
                <div className="panel-tools">
                    <button
                      type="button"
                      className="secondary-button overtime-button"
                      onClick={openOvertimeDialog}
                      disabled={!database || workers.length === 0}
                    >
                      <Plus size={16} />
                      Thêm tăng ca
                    </button>
                    <button
                      type="button"
                      className="secondary-button manual-attendance-button"
                      onClick={openManualAttendanceDialog}
                      disabled={
                        loading ||
                        !database ||
                        Boolean(firebaseError) ||
                        workers.length === 0 ||
                        selectedWeekday === 'Chủ nhật' ||
                        selectedDate > getLocalDate() ||
                        savingManualAttendance
                      }
                    >
                      <Clock3 size={16} />
                      Chấm công thủ công
                    </button>
                    <label className="date-picker">
                      <CalendarDays size={17} />
                      <input
                        type="date"
                        value={selectedDate}
                        onChange={handleDateChange}
                        aria-label="Chọn ngày chấm công"
                      />
                    </label>
                </div>
              )}
            </div>

            {!isWorkersPage && (
              <div className="schedule-note">
                <Clock3 size={15} />
                Lịch Thứ 2–Thứ 7: vào ca 07:00, kết ca 17:00; Chủ nhật nghỉ. Lịch tự chạy qua
                GitHub Actions (có thể trễ vài phút), không phụ thuộc trang web đang mở.
              </div>
            )}

            {!isWorkersPage && !isToday && (
              <div className="history-note">
                Bạn đang xem dữ liệu lịch sử. Nút chấm công thủ công có thể dùng để bổ sung ngày công bị thiếu.
              </div>
            )}

            {manualAttendanceMessage && !isWorkersPage && (
              <div className="notice success-notice" role="status">
                <Check size={18} />
                <p>{manualAttendanceMessage}</p>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setManualAttendanceMessage('')}
                  aria-label="Đóng thông báo"
                >
                  <X size={16} />
                </button>
              </div>
            )}

            <div className="table-toolbar">
              <div className="table-title">
                <strong>{isWorkersPage ? 'Hồ sơ công nhân' : 'Danh sách công nhân'}</strong>
                <span>{filteredWorkers.length} người</span>
              </div>
              <label className="search-field">
                <Search size={16} />
                <input
                  type="search"
                  placeholder="Tìm tên, mã, tổ..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  aria-label="Tìm công nhân"
                />
              </label>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>CÔNG NHÂN</th>
                    <th>MÃ NHÂN VIÊN</th>
                    <th>BỘ PHẬN</th>
                    <th>MỨC LƯƠNG</th>
                    {!isWorkersPage && <th>THỨ</th>}
                    {!isWorkersPage && <th>GIỜ VÀO</th>}
                    {!isWorkersPage && <th>GIỜ RA</th>}
                    {!isWorkersPage && <th>TĂNG CA</th>}
                    {!isWorkersPage && <th>TRẠNG THÁI</th>}
                    <th className="actions-heading">THAO TÁC</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={isWorkersPage ? 5 : 10} className="empty-state">
                        Đang tải dữ liệu...
                      </td>
                    </tr>
                  ) : filteredWorkers.length === 0 ? (
                    <tr>
                      <td colSpan={isWorkersPage ? 5 : 10} className="empty-state">
                        {search
                          ? 'Không tìm thấy công nhân phù hợp.'
                          : 'Chưa có công nhân. Hãy thêm công nhân để bắt đầu chấm công.'}
                      </td>
                    </tr>
                  ) : (
                    filteredWorkers.map((worker) => {
                      const record = attendance[worker.id] ?? {}
                      const status =
                        selectedWeekday === 'Chủ nhật'
                          ? 'day-off'
                          : record.workDays === 1 || record.checkOut
                            ? 'checked-out'
                            : record.checkIn
                              ? 'working'
                              : 'not-started'

                      return (
                        <tr key={worker.id}>
                          <td>
                            <div className="worker-cell">
                              <span className="worker-avatar">{getInitials(worker.name)}</span>
                              <span className="worker-name">{worker.name}</span>
                            </div>
                          </td>
                          <td><span className="worker-code">{worker.code}</span></td>
                          <td>{worker.department || '—'}</td>
                          <td>
                            <div className="salary-cell">
                              <span className="salary-amount">
                                {formatSalary(worker.salaryAmount)}
                              </span>
                              <span className="salary-unit">
                                {worker.salaryAmount === undefined ||
                                worker.salaryAmount === null
                                  ? 'Chưa thiết lập'
                                  : worker.salaryType === 'daily'
                                    ? 'ngày công'
                                    : 'tháng'}
                              </span>
                            </div>
                          </td>
                          {!isWorkersPage && (
                            <>
                              <td>{record.weekday || selectedWeekday}</td>
                              <td className={record.checkIn ? 'time-value' : 'time-empty'}>
                                {formatTime(record.checkIn)}
                              </td>
                              <td className={record.checkOut ? 'time-value' : 'time-empty'}>
                                {formatTime(record.checkOut)}
                              </td>
                              <td className={record.overtimeAmount ? 'time-value' : 'time-empty'}>
                                {Number(record.overtimeAmount) > 0
                                  ? formatSalary(record.overtimeAmount)
                                  : '—'}
                              </td>
                              <td>
                                <span className={`status-badge ${status}`}>
                                  <span />
                                  {status === 'checked-out'
                                    ? 'Đủ 1 ngày công'
                                    : status === 'working'
                                      ? 'Đang làm việc'
                                      : status === 'day-off'
                                        ? 'Nghỉ Chủ nhật'
                                        : 'Chưa vào ca'}
                                </span>
                              </td>
                            </>
                          )}
                          <td>
                            <div className="row-actions">
                              <button
                                type="button"
                                className="icon-action edit-worker-button"
                                disabled={!database}
                                onClick={() => openEditWorker(worker)}
                                aria-label={`Sửa ${worker.name}`}
                                title="Sửa thông tin công nhân"
                              >
                                <Pencil size={15} />
                              </button>
                              <button
                                type="button"
                                className="icon-action delete-worker-button"
                                disabled={!database}
                                onClick={() => {
                                  setOperationError('')
                                  setWorkerToDelete(worker)
                                }}
                                aria-label={`Xóa ${worker.name}`}
                                title="Xóa công nhân và lịch sử chấm công"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span>Dữ liệu được đồng bộ trực tiếp từ Firebase Realtime Database.</span>
              {!isWorkersPage && (
                <span>Tổng tăng ca ngày đã chọn: {formatSalary(dailyOvertimeTotal)}</span>
              )}
              <span><Check size={14} /> Cập nhật theo thời gian thực</span>
            </div>
          </section>}

          {isPayrollPage && (
            <section className="payroll-view" aria-label="Bảng tính lương">
              <div className="payroll-controls attendance-panel">
                <div>
                  <h2>Bảng lương tháng</h2>
                  <p>Chọn tháng để xem lương cơ bản, tiền tăng ca và tổng thanh toán.</p>
                </div>
                <label className="date-picker">
                  <CalendarDays size={17} />
                  <input
                    type="month"
                    value={payrollMonth}
                    onChange={(event) => {
                      if (/^\d{4}-\d{2}$/.test(event.target.value)) {
                        setPayrollMonth(event.target.value)
                      }
                    }}
                    aria-label="Chọn tháng tính lương"
                  />
                </label>
              </div>

              <div className="payroll-rule schedule-note">
                <Wallet size={15} />
                Lương tháng tính theo ngày công: lương tháng chia cho số ngày làm Thứ 2–Thứ 7
                trong tháng, nhân ngày công đã chấm. Lương ngày nhân ngày công; tăng ca được cộng
                thêm riêng.
              </div>

              {!loading &&
                workers.length > 0 &&
                payrollReport.totals.attendanceDays === 0 &&
                payrollReport.totals.overtime === 0 && (
                  <div className="payroll-empty-notice">
                    <div>
                      <strong>Tháng này chưa có ngày công hoặc tiền tăng ca.</strong>
                      <span>
                        Đơn giá lương lấy từ hồ sơ công nhân; tổng lương chỉ phát sinh khi có
                        chấm công hoặc tăng ca được ghi nhận. Chấm công tự động cần cấu hình
                        GitHub Actions theo hướng dẫn trong README.
                      </span>
                    </div>
                    <a className="secondary-button" href="#attendance">Mở chấm công</a>
                  </div>
                )}

              <section className="stats-grid payroll-stats" aria-label="Tổng tiền lương">
                <article className="stat-card">
                  <div className="stat-topline">
                    <span className="stat-icon slate"><Users size={19} /></span>
                    <span className="stat-caption">Số công nhân</span>
                  </div>
                  <div className="stat-value">{loading ? '—' : payrollReport.summaries.length}</div>
                  <div className="stat-footnote">Trong tháng đã chọn</div>
                </article>
                <article className="stat-card">
                  <div className="stat-topline">
                    <span className="stat-icon blue"><CheckCheck size={19} /></span>
                    <span className="stat-caption">Lương cơ bản</span>
                  </div>
                  <div className="stat-value payroll-stat-amount">
                    {loading ? '—' : formatSalary(payrollReport.totals.baseSalary)}
                  </div>
                  <div className="stat-footnote">Theo ngày công đã chấm</div>
                </article>
                <article className="stat-card">
                  <div className="stat-topline">
                    <span className="stat-icon amber"><Clock3 size={19} /></span>
                    <span className="stat-caption">Tổng tăng ca</span>
                  </div>
                  <div className="stat-value payroll-stat-amount">
                    {loading ? '—' : formatSalary(payrollReport.totals.overtime)}
                  </div>
                  <div className="stat-footnote">Cộng từ các ngày trong tháng</div>
                </article>
                <article className="stat-card payroll-total-card">
                  <div className="stat-topline">
                    <span className="stat-icon green"><Wallet size={19} /></span>
                    <span className="stat-caption">Tổng lương phải trả</span>
                  </div>
                  <div className="stat-value payroll-stat-amount">
                    {loading ? '—' : formatSalary(payrollReport.totals.total)}
                  </div>
                  <div className="stat-footnote">Lương cơ bản + tăng ca</div>
                </article>
              </section>

              <section className="attendance-panel payroll-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Tổng hợp theo công nhân</h2>
                    <p>
                      Tháng {payrollMonth.slice(5, 7)}/{payrollMonth.slice(0, 4)} ·{' '}
                      {payrollReport.scheduledDayCount} ngày làm theo lịch Thứ 2–Thứ 7
                    </p>
                  </div>
                  <label className="search-field">
                    <Search size={16} />
                    <input
                      type="search"
                      placeholder="Tìm công nhân..."
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      aria-label="Tìm công nhân trong bảng lương"
                    />
                  </label>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>CÔNG NHÂN</th>
                        <th>MÃ CÔNG NHÂN</th>
                        <th>BỘ PHẬN</th>
                        <th>HÌNH THỨC</th>
                        <th>MỨC LƯƠNG</th>
                        <th>NGÀY CÔNG</th>
                        <th>LƯƠNG CƠ BẢN</th>
                        <th>TĂNG CA</th>
                        <th>TỔNG LƯƠNG</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading ? (
                        <tr><td colSpan="9" className="empty-state">Đang tải dữ liệu...</td></tr>
                      ) : visiblePayrollSummaries.length === 0 ? (
                        <tr>
                          <td colSpan="9" className="empty-state">
                            {workers.length === 0
                              ? 'Chưa có công nhân để tính lương.'
                              : 'Không tìm thấy công nhân phù hợp.'}
                          </td>
                        </tr>
                      ) : (
                        visiblePayrollSummaries.map((summary) => (
                          <tr key={summary.workerId}>
                            <td><span className="worker-name">{summary.workerName}</span></td>
                            <td><span className="worker-code">{summary.workerCode}</span></td>
                            <td>{summary.department || '—'}</td>
                            <td>{summary.salaryType === 'daily' ? 'Lương ngày' : 'Lương tháng'}</td>
                            <td className="payroll-money">
                              {formatSalary(summary.salaryAmount)}
                              <span className="payroll-rate-unit">
                                / {summary.salaryType === 'daily' ? 'ngày công' : 'tháng'}
                              </span>
                            </td>
                            <td>{summary.attendanceDays}</td>
                            <td className="payroll-money">{formatSalary(summary.baseSalary)}</td>
                            <td className="payroll-money">{formatSalary(summary.overtime)}</td>
                            <td className="payroll-money payroll-final">
                              {formatSalary(summary.total)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {!loading && (
                      <tfoot>
                        <tr>
                          <th colSpan="5">TỔNG CỘNG</th>
                          <th>
                            {visiblePayrollSummaries.reduce(
                              (total, summary) => total + summary.attendanceDays,
                              0,
                            )}
                          </th>
                          <th>{formatSalary(visiblePayrollSummaries.reduce(
                            (total, summary) => total + summary.baseSalary,
                            0,
                          ))}</th>
                          <th>{formatSalary(visiblePayrollSummaries.reduce(
                            (total, summary) => total + summary.overtime,
                            0,
                          ))}</th>
                          <th>{formatSalary(visiblePayrollSummaries.reduce(
                            (total, summary) => total + summary.total,
                            0,
                          ))}</th>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </section>

              <section className="attendance-panel payroll-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Chi tiết lương từng ngày</h2>
                    <p>Tiền công và tăng ca của từng ngày trong tháng đã chọn.</p>
                  </div>
                  <div className="payroll-detail-tools">
                    <label className="payroll-worker-filter">
                      <span>Lọc công nhân</span>
                      <select
                        value={detailWorkerFilter}
                        onChange={(event) => setDetailWorkerFilter(event.target.value)}
                        aria-label="Lọc chi tiết lương theo công nhân"
                      >
                        <option value="">Chọn công nhân...</option>
                        <option value="all">Tất cả công nhân</option>
                        {sortedWorkers.map((worker) => (
                          <option key={worker.id} value={worker.id}>
                            {worker.name} ({worker.code})
                          </option>
                        ))}
                      </select>
                    </label>
                    <span className="payroll-detail-count">
                      {detailWorkerFilter
                        ? `${visiblePayrollDetails.length} dòng chi tiết`
                        : 'Chọn tên để xem'}
                    </span>
                  </div>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>CÔNG NHÂN</th>
                        <th>NGÀY</th>
                        <th>THỨ</th>
                        <th>TRẠNG THÁI</th>
                        <th>NGÀY CÔNG</th>
                        <th>LƯƠNG CƠ BẢN</th>
                        <th>TĂNG CA</th>
                        <th>TỔNG NGÀY</th>
                        <th className="actions-heading">THAO TÁC</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading ? (
                        <tr><td colSpan="9" className="empty-state">Đang tải dữ liệu...</td></tr>
                      ) : visiblePayrollDetails.length === 0 ? (
                        <tr>
                          <td colSpan="9" className="empty-state">
                            {detailWorkerFilter
                              ? 'Chưa có chi tiết lương.'
                              : 'Chọn tên công nhân ở trên để xem chi tiết từng ngày.'}
                          </td>
                        </tr>
                      ) : (
                        visiblePayrollDetails.map((detail) => (
                          <tr
                            key={`${detail.workerId}-${detail.date}`}
                            className={detail.isLeave ? 'payroll-leave-row' : ''}
                          >
                            <td>
                              <div className="payroll-worker-cell">
                                <span className="worker-name">{detail.workerName}</span>
                                <span className="worker-code">{detail.workerCode}</span>
                              </div>
                            </td>
                            <td>{formatDateDmy(detail.date)}</td>
                            <td>{detail.weekday}</td>
                            <td>
                              <span className={detail.isLeave ? 'payroll-leave-label' : ''}>
                                {detail.status}
                              </span>
                            </td>
                            <td>{detail.workDays || '—'}</td>
                            <td className="payroll-money">{formatSalary(detail.baseSalary)}</td>
                            <td className="payroll-money">{formatSalary(detail.overtime)}</td>
                            <td className="payroll-money">{formatSalary(detail.total)}</td>
                            <td className="payroll-action-cell">
                              <button
                                type="button"
                                className="icon-action payroll-row-action"
                                aria-label={`${detail.isLeave ? 'Sửa ngày nghỉ' : 'Chỉnh sửa ngày công'} ${detail.workerName} ngày ${formatDateDmy(detail.date)}`}
                                title={detail.isLeave ? 'Sửa ghi chú nghỉ' : 'Đánh dấu nghỉ'}
                                disabled={!database || savingLeave}
                                onClick={() => openLeaveEditor(detail)}
                              >
                                <MoreVertical size={16} />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {!loading && detailWorkerFilter && (
                      <tfoot>
                        <tr>
                          <th colSpan="4">TỔNG CỘNG</th>
                          <th>{visiblePayrollDetails.reduce(
                            (total, detail) => total + detail.workDays,
                            0,
                          )}</th>
                          <th>{formatSalary(visiblePayrollDetails.reduce(
                            (total, detail) => total + detail.baseSalary,
                            0,
                          ))}</th>
                          <th>{formatSalary(visiblePayrollDetails.reduce(
                            (total, detail) => total + detail.overtime,
                            0,
                          ))}</th>
                          <th>{formatSalary(visiblePayrollDetails.reduce(
                            (total, detail) => total + detail.total,
                            0,
                          ))}</th>
                          <th />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </section>
            </section>
          )}

          <footer className="page-footer">
            <span>© 2026 Hạt Việt Food</span>
            <span>Hệ thống quản lý chấm công</span>
          </footer>
        </div>
      </main>

      {isAddOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeWorkerModal()
          }}
        >
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">HỒ SƠ NHÂN SỰ</p>
                <h2 id="modal-title">
                  {editingWorker ? 'Sửa thông tin công nhân' : 'Thêm công nhân'}
                </h2>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={closeWorkerModal}
                aria-label="Đóng"
              >
                <X size={19} />
              </button>
            </div>
            <form onSubmit={handleSaveWorker}>
              <label className="form-field">
                <span>Họ và tên <b>*</b></span>
                <input
                  value={workerName}
                  onChange={(event) => setWorkerName(event.target.value)}
                  placeholder="Ví dụ: Nguyễn Văn An"
                  required
                  autoFocus
                />
              </label>
              <label className="form-field">
                <span>Mã công nhân <b>*</b></span>
                <input
                  value={workerCode}
                  onChange={(event) => setWorkerCode(event.target.value)}
                  placeholder="Ví dụ: CN001"
                  required
                />
              </label>
              <label className="form-field">
                <span>Bộ phận / tổ</span>
                <input
                  value={department}
                  onChange={(event) => setDepartment(event.target.value)}
                  placeholder="Ví dụ: Tổ may 1"
                />
              </label>
              <label className="form-field">
                <span>Hình thức tính lương <b>*</b></span>
                <select
                  value={salaryType}
                  onChange={(event) => setSalaryType(event.target.value)}
                >
                  <option value="monthly">Lương theo tháng</option>
                  <option value="daily">Lương theo ngày công</option>
                </select>
              </label>
              <label className="form-field">
                <span>
                  {salaryType === 'monthly' ? 'Lương tháng (VNĐ)' : 'Lương mỗi ngày công (VNĐ)'}{' '}
                  <b>*</b>
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatSalaryInput(salaryAmount)}
                  onChange={(event) =>
                    setSalaryAmount(event.target.value.replace(/\D/g, ''))
                  }
                  placeholder="Ví dụ: 8.000.000"
                  required
                />
              </label>
              {!database && (
                <p className="form-error">
                  Cần cấu hình Firebase trước khi lưu công nhân.
                </p>
              )}
              {operationError && (
                <p className="form-error" role="alert">{operationError}</p>
              )}
              <div className="modal-actions">
                <button type="button" className="secondary-button" onClick={closeWorkerModal}>
                  Hủy
                </button>
                <button type="submit" className="primary-button" disabled={saving || !database}>
                  {editingWorker ? <Check size={17} /> : <Plus size={17} />}
                  {saving ? 'Đang lưu...' : editingWorker ? 'Lưu thay đổi' : 'Thêm công nhân'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {isOvertimeOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeOvertimeDialog()
          }}
        >
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="overtime-modal-title"
          >
            <div className="modal-heading">
              <div>
                <p className="eyebrow">CHẤM CÔNG</p>
                <h2 id="overtime-modal-title">Cộng tiền tăng ca</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={closeOvertimeDialog}
                aria-label="Đóng"
                disabled={savingOvertime}
              >
                <X size={19} />
              </button>
            </div>
            <form onSubmit={handleAddOvertime}>
              <label className="form-field">
                <span>Ngày tăng ca <b>*</b></span>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={handleDateChange}
                  required
                />
              </label>
              <label className="form-field">
                <span>Công nhân <b>*</b></span>
                <select
                  value={overtimeWorkerId}
                  onChange={(event) => setOvertimeWorkerId(event.target.value)}
                  required
                >
                  <option value="" disabled>Chọn công nhân</option>
                  {sortedWorkers.map((worker) => (
                    <option key={worker.id} value={worker.id}>
                      {worker.name} ({worker.code})
                    </option>
                  ))}
                </select>
              </label>
              {selectedOvertimeWorker && (
                <p className="current-overtime">
                  Đã cộng ngày này: {formatSalary(selectedOvertimeAmount)}. Số tiền mới sẽ được
                  cộng thêm.
                </p>
              )}
              <label className="form-field">
                <span>Số tiền tăng ca (VNĐ) <b>*</b></span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatSalaryInput(overtimeAmount)}
                  onChange={(event) =>
                    setOvertimeAmount(event.target.value.replace(/\D/g, ''))
                  }
                  placeholder="Ví dụ: 100.000"
                  required
                />
              </label>
              {operationError && (
                <p className="form-error" role="alert">{operationError}</p>
              )}
              <div className="modal-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={closeOvertimeDialog}
                  disabled={savingOvertime}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="primary-button"
                  disabled={savingOvertime || !database}
                >
                  <Plus size={17} />
                  {savingOvertime ? 'Đang cộng...' : 'Cộng tiền tăng ca'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {isManualAttendanceOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeManualAttendanceDialog()
          }}
        >
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="manual-attendance-title"
          >
            <div className="modal-heading">
              <div>
                <p className="eyebrow">CHẤM CÔNG DỰ PHÒNG</p>
                <h2 id="manual-attendance-title">Bổ sung chấm công?</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={closeManualAttendanceDialog}
                aria-label="Đóng"
                disabled={savingManualAttendance}
              >
                <X size={19} />
              </button>
            </div>
            <p className="manual-attendance-description">
              Chọn một hoặc nhiều công nhân rồi bấm vào hoặc ra ca. Giờ lưu là thời điểm bấm
              theo ngày <strong>{formatDateDmy(selectedDate)}</strong>. Giờ đã có không bị ghi
              đè; ra ca chỉ thực hiện được sau khi đã có giờ vào.
            </p>
            <div className="manual-worker-toolbar">
              <span>Đã chọn {manualWorkerIds.length} công nhân</span>
              <div>
                <button
                  type="button"
                  onClick={() => setManualWorkerIds(sortedWorkers.map((worker) => worker.id))}
                  disabled={savingManualAttendance}
                >
                  Chọn tất cả
                </button>
                <button
                  type="button"
                  onClick={() => setManualWorkerIds([])}
                  disabled={savingManualAttendance || manualWorkerIds.length === 0}
                >
                  Bỏ chọn
                </button>
              </div>
            </div>
            <div className="manual-worker-list" role="group" aria-label="Danh sách công nhân">
              {sortedWorkers.map((worker) => {
                const record = attendance[worker.id] ?? {}

                return (
                  <label className="manual-worker-option" key={worker.id}>
                    <input
                      type="checkbox"
                      checked={manualWorkerIds.includes(worker.id)}
                      onChange={(event) => {
                        setManualWorkerIds((currentIds) =>
                          event.target.checked
                            ? [...currentIds, worker.id]
                            : currentIds.filter((id) => id !== worker.id),
                        )
                        setOperationError('')
                      }}
                      disabled={savingManualAttendance}
                    />
                    <span className="manual-worker-copy">
                      <strong>{worker.name} ({worker.code})</strong>
                      <small>
                        Vào ca: {formatTime(record.checkIn)} · Ra ca:{' '}
                        {formatTime(record.checkOut)}
                      </small>
                    </span>
                  </label>
                )
              })}
            </div>
            {operationError && (
              <p className="form-error" role="alert">{operationError}</p>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={closeManualAttendanceDialog}
                disabled={savingManualAttendance}
              >
                Hủy
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={() => handleManualAttendance('checkIn')}
                disabled={savingManualAttendance || manualWorkerIds.length === 0}
              >
                {savingManualAttendance ? 'Đang ghi...' : 'Vào ca'}
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => handleManualAttendance('checkOut')}
                disabled={savingManualAttendance || manualWorkerIds.length === 0}
              >
                {savingManualAttendance ? 'Đang ghi...' : 'Ra ca'}
              </button>
            </div>
          </section>
        </div>
      )}

      {editingLeaveDetail && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeLeaveEditor()
          }}
        >
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-modal-title"
          >
            <div className="modal-heading">
              <div>
                <p className="eyebrow">CHỈNH SỬA NGÀY CÔNG</p>
                <h2 id="leave-modal-title">
                  {editingLeaveDetail.isLeave ? 'Sửa ghi chú nghỉ' : 'Đánh dấu ngày nghỉ'}
                </h2>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={closeLeaveEditor}
                aria-label="Đóng"
                disabled={savingLeave}
              >
                <X size={19} />
              </button>
            </div>
            <p className="payroll-leave-description">
              <strong>{editingLeaveDetail.workerName}</strong> · ngày{' '}
              <strong>{formatDateDmy(editingLeaveDetail.date)}</strong>. Ngày nghỉ không tính
              lương cơ bản; khoản tăng ca đã nhập vẫn được giữ.
            </p>
            <form onSubmit={handleSaveLeave}>
              <label className="form-field">
                <span>Ghi chú nghỉ (không bắt buộc)</span>
                <input
                  type="text"
                  value={leaveNote}
                  onChange={(event) => setLeaveNote(event.target.value)}
                  placeholder="Ví dụ: khám bệnh, việc gia đình"
                  maxLength={100}
                  autoFocus
                />
              </label>
              {operationError && (
                <p className="form-error" role="alert">{operationError}</p>
              )}
              <div className="modal-actions">
                {editingLeaveDetail.isLeave && (
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => handleClearLeave(editingLeaveDetail)}
                    disabled={savingLeave || !database}
                  >
                    Bỏ đánh dấu nghỉ
                  </button>
                )}
                <button
                  type="button"
                  className="secondary-button"
                  onClick={closeLeaveEditor}
                  disabled={savingLeave}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="primary-button"
                  disabled={savingLeave || !database}
                >
                  <Check size={17} />
                  {savingLeave ? 'Đang lưu...' : 'Lưu ngày nghỉ'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {workerToDelete && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deleting) {
              setWorkerToDelete(null)
              setOperationError('')
            }
          }}
        >
          <section
            className="modal delete-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-modal-title"
          >
            <div className="modal-heading">
              <div>
                <p className="eyebrow">XÓA HỒ SƠ</p>
                <h2 id="delete-modal-title">Xóa công nhân?</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => {
                  setWorkerToDelete(null)
                  setOperationError('')
                }}
                aria-label="Đóng"
                disabled={deleting}
              >
                <X size={19} />
              </button>
            </div>
            <p className="delete-warning">
              Bạn sắp xóa hồ sơ <strong>{workerToDelete.name}</strong> cùng toàn bộ lịch sử
              chấm công của người này. Thao tác này không thể hoàn tác.
            </p>
            {operationError && (
              <p className="form-error" role="alert">{operationError}</p>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  setWorkerToDelete(null)
                  setOperationError('')
                }}
                disabled={deleting}
              >
                Hủy
              </button>
              <button
                type="button"
                className="danger-button"
                onClick={handleDeleteWorker}
                disabled={deleting || !database}
              >
                <Trash2 size={16} />
                {deleting ? 'Đang xóa...' : 'Xóa vĩnh viễn'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

export default App
