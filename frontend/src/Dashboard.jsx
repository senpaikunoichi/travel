import { useState, useEffect, useCallback, useRef } from 'react'
import { request } from './api'
import { money, date, dateTime, roles } from './format'
import Modal from './components/Modal'
import RecordForm from './components/RecordForm'
import TaskDetail from './components/TaskDetail'
import TruckProfile from './components/TruckProfile'
import DamageInspections from './components/DamageInspections'
import Inventory from './components/Inventory'
import InventoryPurchases from './components/InventoryPurchases'
import InventoryReports from './components/InventoryReports'
import { Button, Empty, Field, Logo, Section, Status, Table } from './components/UI'
import mechanicTaskDemo from './mechanicTaskDemo'

const mechanicDemoMode = import.meta.env.DEV && new URLSearchParams(window.location.search).get('mechanicDemo') === '1'

function NavigationIcon({ name }) {
  const paths = {
    home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v12h14V9M9 21v-7h6v7" /></>,
    tasks: <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4.5h6M8 11h8M8 15h8" /></>,
    wrench: <><path d="M14.7 6.3a5 5 0 0 0-6.4 6.4l-5 5a2.1 2.1 0 0 0 3 3l5-5a5 5 0 0 0 6.4-6.4l-3 3-3-3 3-3Z" /></>,
    history: <><path d="M3 12a9 9 0 1 0 2.6-6.4L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></>,
    fleet: <><path d="M3 7h12v11H3zM15 11h4l3 3v4h-7" /><circle cx="7.5" cy="19" r="2" /><circle cx="18.5" cy="19" r="2" /></>,
    mechanics: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1M17 8l2 2 3-3M17 14h4v6h-4z" /></>,
    stock: <><path d="m12 3 9 4.5v9L12 21l-9-4.5v-9L12 3Z" /><path d="m3.5 7.7 8.5 4.5 8.5-4.5M12 12.2V21M8 5l9 4.8" /></>,
    more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /><circle cx="12" cy="12" r="9" /></>,
  }
  return <svg className="mobile-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function signalNewMechanicOrder() {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate([200, 100, 200])
  const AudioContext = window.AudioContext || window.webkitAudioContext
  if (!AudioContext || !navigator.userActivation?.hasBeenActive) return
  const context = new AudioContext()
  const oscillator = context.createOscillator()
  const volume = context.createGain()
  oscillator.type = 'sine'
  oscillator.frequency.value = 660
  volume.gain.setValueAtTime(0.0001, context.currentTime)
  volume.gain.exponentialRampToValueAtTime(0.07, context.currentTime + 0.02)
  volume.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.18)
  oscillator.connect(volume)
  volume.connect(context.destination)
  oscillator.onended = () => context.close()
  oscillator.start()
  oscillator.stop(context.currentTime + 0.18)
}

function sortMechanicOrders(tasks) {
  const priorityRank = task => ({ urgente: 0, alta: 0, media: 1, baja: 2 }[String(task.prioridad || 'media').toLocaleLowerCase('es')] ?? 1)
  const bucket = task => task.estado === 'En_Trabajo' ? 0
    : task.estado === 'Esperando_Repuesto' ? 1
      : task.estado === 'Pendiente' && task.vistaPorMecanico === false ? 2
        : task.estado === 'Pendiente' ? 3
          : task.estado === 'Completada' ? 4
            : task.estado === 'Aprobada' ? 5 : 6
  const createdAt = task => String(task.fecha_creacion || '')
  return tasks.slice().sort((left, right) => {
    const priorityOrder = priorityRank(left) - priorityRank(right)
    if (priorityOrder) return priorityOrder
    const rank = bucket(left) - bucket(right)
    if (rank) return rank
    const dateOrder = createdAt(left).localeCompare(createdAt(right))
    if (bucket(left) === 1) return -dateOrder || right.id - left.id
    if (bucket(left) === 2) {
      return dateOrder || left.id - right.id
    }
    return bucket(left) < 3 ? dateOrder || left.id - right.id : -dateOrder || right.id - left.id
  })
}

function elapsedSince(value) {
  if (!value) return ''
  const timestamp = new Date(value).getTime()
  if (!Number.isFinite(timestamp)) return ''
  const days = Math.max(0, Math.floor((Date.now() - timestamp) / 86400000))
  if (days === 0) return 'Hoy'
  return `Hace ${days} día${days === 1 ? '' : 's'}`
}

function sentenceCase(value) {
  const text = String(value || '').trim().toLocaleLowerCase('es')
  return text ? text[0].toLocaleUpperCase('es') + text.slice(1) : 'Trabajo de mantenimiento'
}

function MechanicOrderCard({ task, busy, onOpen, onStart, onManage, readOnly = false, openable = true }) {
  const isOverdue = Boolean(task.vencida)
  const inProgress = task.estado === 'En_Trabajo'
  const isWaiting = task.estado === 'Esperando_Repuesto'
  const isPaused = Boolean(task.motivo_pausa) || isWaiting
  const isNew = task.vistaPorMecanico === false
  const stateLabel = isNew ? 'NUEVA' : isWaiting ? 'Esperando repuesto' : task.estado === 'Completada' ? 'En revisión' : task.estado === 'Aprobada' ? 'Aprobada' : task.estado === 'En_Trabajo' ? 'En Trabajo' : 'Pendiente'
  const badgeState = isOverdue ? 'overdue' : isWaiting ? 'Esperando_Repuesto' : isPaused ? 'paused' : task.estado
  const unit = task.numero ? `Unidad ${task.numero}` : ''
  const priority = String(task.prioridad || '').toLocaleLowerCase('es')
  const priorityLabel = priority === 'urgente' ? 'Urgente' : priority === 'alta' ? 'Alta' : priority === 'media' ? 'Media' : 'Baja'
  const priorityClass = priority === 'urgente' || priority === 'alta' ? ' is-priority-high' : priority === 'media' ? ' is-priority-medium' : ' is-priority-low'
  const taskTitle = sentenceCase(task.tipo_tarea)
  const taskDescription = String(task.descripcion || '').trim()
  const showDescription = taskDescription && taskDescription.toLocaleLowerCase('es') !== taskTitle.toLocaleLowerCase('es')
  const cardMode = isWaiting ? 'waiting' : inProgress ? 'course' : 'new'
  const createdAt = task.ot_created_at || task.fecha_creacion
  const approved = task.estado === 'Aprobada'
  return <article id={`mechanic-order-${task.id}`} className={`mechanic-task-card mechanic-task-card-simple mechanic-task-card-${cardMode}${isOverdue ? ' is-overdue' : ''}${inProgress ? ' is-in-progress' : ''}${isPaused ? ' is-paused' : ''}${isNew ? ' is-new' : ''}${priorityClass}${approved ? ' is-approved' : ''}`}>
    {task.nota_rechazo && task.estado === 'En_Trabajo' && <div className="mechanic-return-banner" role="alert"><strong>Observación encargado:</strong> {task.nota_rechazo}</div>}
    <button type="button" className="mechanic-task-info mechanic-task-info-simple" disabled={!openable} onClick={onOpen} aria-label={`Ver detalle de OT ${task.id}: ${task.patente_camion}`}>
      <span className="mechanic-task-card-heading">
        <span className="mechanic-task-card-identity"><span className="mechanic-task-vehicle-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7h11v10H3z" /><path d="M14 10h4l3 3v4h-7z" /><circle cx="7.5" cy="18" r="1.5" /><circle cx="18" cy="18" r="1.5" /></svg></span><strong>{task.patente_camion}</strong>{unit && <span className="mechanic-task-unit">{unit}</span>}</span>
        <span className="mechanic-task-badges"><span className={`mechanic-task-priority-badge mechanic-task-priority-${priorityLabel.toLocaleLowerCase('es')}`}>{priorityLabel}</span><span className={`mechanic-task-badge mechanic-task-badge-simple status-${badgeState}`}>{stateLabel}</span></span>
      </span>
      <span className="mechanic-task-title-row"><strong>{taskTitle}</strong></span>
      {showDescription && <span className="mechanic-task-description mechanic-task-description-simple">{taskDescription}</span>}
      {createdAt && <span className="mechanic-task-created"><span>{`Creada ${dateTime(createdAt)}`}</span><span>{elapsedSince(createdAt)}</span></span>}
    </button>
    {!readOnly && task.estado === 'Pendiente' && <Button className={`mechanic-task-action mechanic-task-action-simple ${isNew ? 'mechanic-new-action' : 'mechanic-start-action'}`} disabled={busy} onClick={onStart}>▶ Iniciar Trabajo</Button>}
    {!readOnly && inProgress && <Button className="mechanic-task-action mechanic-task-action-simple mechanic-progress-action" disabled={busy} onClick={onManage}>Registrar Avance →</Button>}
    {!readOnly && isWaiting && <p className="mechanic-task-readonly mechanic-task-waiting mechanic-task-waiting-simple" role="status">⏸ Esperando: {task.motivo_pausa_detalle || 'Falta de repuesto'}</p>}
    {task.estado === 'Completada' && <p className="mechanic-task-readonly mechanic-task-history-status" role="status"><span className="mechanic-task-history-icon" aria-hidden="true">◷</span> En revisión por encargado</p>}
    {task.estado === 'Aprobada' && <p className="mechanic-task-readonly mechanic-task-history-status is-approved" role="status"><span className="mechanic-task-history-icon" aria-hidden="true">✓</span> Aprobada</p>}
  </article>
}

export default function Dashboard({ usuario, onLogout, onUpdateUser, initialNotice = null }) {
  const [data, setData] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState(initialNotice)
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const [newOrderAlert, setNewOrderAlert] = useState(null)
  const [taskSyncError, setTaskSyncError] = useState('')
  const knownTaskIdsRef = useRef(null)
  const locallySeenTaskIdsRef = useRef(new Set())
  const markingSeenIdsRef = useRef(new Set())
  const pollingTasksRef = useRef(false)
  const demoTaskIdRef = useRef(1046)
  const [moreOpen, setMoreOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [profileError, setProfileError] = useState('')
  const [profileBusy, setProfileBusy] = useState(false)
  const [activeSection, setActiveSection] = useState('inicio')
  const [inventoryRefresh, setInventoryRefresh] = useState(0)
  const [inventoryStockFilter, setInventoryStockFilter] = useState('')
  const [inventoryTab, setInventoryTab] = useState('inventory')
  const [purchaseRequestIntent, setPurchaseRequestIntent] = useState(null)
  const purchaseRequestJump = useRef(false)
  const [fleetSearch, setFleetSearch] = useState('')
  const [fleetStatus, setFleetStatus] = useState('')
  const [fleetTab, setFleetTab] = useState('vehicles')
  const [inspectionDialogOpen, setInspectionDialogOpen] = useState(false)
  const [inspectionInitialTruck, setInspectionInitialTruck] = useState('')
  const inspectionReturnTab = useRef('inspections')
  const [editor, setEditor] = useState(null)
  const [detail, setDetail] = useState(null)
  const [truckProfile, setTruckProfile] = useState(null)
  const [deletion, setDeletion] = useState(null)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState(null)
  const [range, setRange] = useState({ start: '', end: '' })
  const [selectedMechanic, setSelectedMechanic] = useState('')
  const [mechanicHistory, setMechanicHistory] = useState(null)
  const [mechanicHistoryError, setMechanicHistoryError] = useState(null)
  const [mechanicHistoryRefresh, setMechanicHistoryRefresh] = useState(0)
  const admin = usuario.rol === 'admin'
  const chief = usuario.rol === 'jefe'
  const mechanic = usuario.rol === 'mecanico'
  const manager = usuario.rol === 'encargado'
  const inventoryAccess = admin || chief || manager
  const inventoryView = inventoryAccess && activeSection === 'bodega'
  const fleetAccess = admin || chief || manager
  const fleetView = fleetAccess && activeSection === 'flota'
  const usersView = admin && activeSection === 'usuarios'
  const maintenanceReportsView = (admin || chief) && activeSection === 'reportes'
  const homeView = activeSection === 'inicio'
  const tasksView = activeSection === 'tareas'
  const mechanicsView = fleetAccess && activeSection === (manager ? 'equipo' : 'mecanicos')
  const hasLoadedPanel = data !== null
  const canCreate = admin || usuario.rol === 'encargado'
  const fetchPanel = useCallback(async () => {
    const tasksUrl = usuario.rol === 'mecanico' ? `/api/tareas/mecanico/${usuario.id}` : '/api/tareas'
    const results = await Promise.all([
      request('get', tasksUrl),
      ['admin', 'encargado'].includes(usuario.rol) ? request('get', '/api/mecanicos') : {},
      ['admin', 'encargado', 'jefe'].includes(usuario.rol) ? request('get', '/api/camiones') : {},
      usuario.rol === 'admin' ? request('get', '/api/usuarios') : {},
      ['admin', 'encargado', 'jefe'].includes(usuario.rol) ? request('get', '/api/kpis') : {},
      fleetAccess ? request('get', '/api/inspecciones-camion') : {},
      inventoryAccess ? request('get', '/api/inventario/repuestos') : {},
      inventoryAccess ? request('get', '/api/inventario/solicitudes') : {},
      manager ? Promise.allSettled([request('get', '/api/combustible')]) : Promise.resolve(null),
    ])
    const telemetry = results[8]
    const fuelResult = telemetry?.[0]
    const telemetryErrors = []
    if (fuelResult?.status === 'rejected') telemetryErrors.push({
      label: 'Combustible',
      message: fuelResult.reason?.response?.data?.mensaje || 'No pudimos cargar los registros de combustible.',
    })
    return {
      tasks: mechanicDemoMode && usuario.rol === 'mecanico' ? mechanicTaskDemo : results[0].tareas,
      mechanics: results[1].mecanicos || [],
      trucks: results[2].camiones || [],
      users: results[3].usuarios || [],
      kpis: results[4],
      inspections: results[5].inspecciones || [],
      inventory: results[6].repuestos || [],
      purchases: results[7].solicitudes || [],
      fuelRecords: fuelResult?.status === 'fulfilled' ? fuelResult.value.registros || [] : [],
      telemetryErrors,
    }
  }, [fleetAccess, inventoryAccess, manager, usuario.id, usuario.rol])
  const load = async () => { setData(await fetchPanel()); setLoadError('') }
  const refreshInventoryData = async () => {
    setInventoryRefresh(value => value + 1)
    try { await load() } catch { setLoadError('La solicitud se actualizó, pero no pudimos refrescar los datos de bodega.') }
  }
  useEffect(() => {
    let active = true
    fetchPanel().then(result => {
      if (active) {
        if (mechanic) knownTaskIdsRef.current = new Set(result.tasks.map(task => String(task.id)))
        setData(result)
      }
    }).catch(() => { if (active) setLoadError('No pudimos cargar el panel. Revisa tu conexión e inténtalo nuevamente.') })
    return () => { active = false }
  }, [fetchPanel, mechanic])
  useEffect(() => {
    if (!mechanic || !homeView || !hasLoadedPanel || mechanicDemoMode) return undefined
    let active = true
    const pollTasks = async () => {
      if (!active || pollingTasksRef.current || document.visibilityState !== 'visible') return
      pollingTasksRef.current = true
      try {
        const result = await request('get', `/api/tareas/mecanico/${usuario.id}`)
        if (!active) return
        let tasks = result.tareas || []
        const knownIds = knownTaskIdsRef.current
        const newlyAssigned = knownIds ? tasks.filter(task => !knownIds.has(String(task.id))) : []
        if (newlyAssigned.length) {
          const newest = newlyAssigned.sort((left, right) => String(right.fecha_creacion || '').localeCompare(String(left.fecha_creacion || '')) || right.id - left.id)[0]
          setNewOrderAlert(newest)
          signalNewMechanicOrder()
        }
        knownTaskIdsRef.current = new Set(tasks.map(task => String(task.id)))
        tasks = tasks.map(task => {
          const id = String(task.id)
          if (task.vistaPorMecanico) locallySeenTaskIdsRef.current.delete(id)
          return locallySeenTaskIdsRef.current.has(id) ? { ...task, vistaPorMecanico: true } : task
        })
        setData(current => current ? { ...current, tasks } : current)
        setTaskSyncError('')
      } catch (error) {
        if (active) setTaskSyncError(error.response?.data?.mensaje || 'No pudimos comprobar si hay órdenes nuevas. Revisa tu conexión.')
      } finally {
        pollingTasksRef.current = false
      }
    }
    pollTasks()
    const timer = setInterval(pollTasks, 10000)
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') pollTasks()
    }
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [hasLoadedPanel, homeView, mechanic, usuario.id])
  useEffect(() => {
    if (!purchaseRequestJump.current || !inventoryView) return
    purchaseRequestJump.current = false
    setInventoryTab('purchases')
    setPurchaseRequestIntent({})
  }, [data, inventoryView])
  const action = async (operation, message) => {
    if (lock.current) return false
    lock.current = true
    setBusy(true)
    setNotice(null)
    try {
      const result = await operation()
      if (message) setNotice({ message: typeof message === 'function' ? message(result) : message, error: false })
      try { await load() } catch { setLoadError('La operación se guardó, pero no pudimos actualizar el panel. Vuelve a cargar los datos.') }
      return true
    } catch (error) {
      setNotice({ message: error.response?.data?.mensaje || (error.code === 'ERR_NETWORK' ? 'No hay conexión con el servicio. Inténtalo nuevamente.' : error.message) || 'No se pudo completar la operación.', error: true })
      return false
    } finally { lock.current = false; setBusy(false) }
  }
  const startMechanicTask = task => {
    if (mechanicDemoMode) {
      setData(current => ({ ...current, tasks: current.tasks.map(item => item.id === task.id ? { ...item, estado: 'En_Trabajo', fecha_inicio: new Date().toISOString(), vistaPorMecanico: true } : item) }))
      setNotice({ message: 'Trabajo iniciado. (Vista de demostración)', error: false })
      return Promise.resolve(true)
    }
    return action(() => request('put', `/api/tareas/estado/${task.id}`, { estado: 'En_Trabajo' }), 'Trabajo iniciado. La hora quedó registrada.')
  }
  const completeDemoTask = (taskId, observations) => {
    setData(current => ({ ...current, tasks: current.tasks.map(item => item.id === taskId ? { ...item, estado: 'Completada', fecha_completada: new Date().toISOString().slice(0, 10), observaciones: observations, vistaPorMecanico: true } : item) }))
    setNotice({ message: 'OT enviada a revisión. (Vista de demostración)', error: false })
  }
  const markTaskAsSeen = async (task, silent = false) => {
    const id = String(task.id)
    if (task.vistaPorMecanico !== false || markingSeenIdsRef.current.has(id)) return
    markingSeenIdsRef.current.add(id)
    try {
      if (!mechanicDemoMode) await request('put', `/api/tareas/vista/${task.id}`, {})
      locallySeenTaskIdsRef.current.add(id)
      setData(current => current ? { ...current, tasks: current.tasks.map(item => String(item.id) === id ? { ...item, vistaPorMecanico: true } : item) } : current)
      if (!silent) setNotice({ message: 'Orden marcada como vista.', error: false })
    } catch (error) {
      setNotice({ message: error.response?.data?.mensaje || 'No pudimos marcar la orden como vista. Inténtalo nuevamente.', error: true })
    } finally {
      markingSeenIdsRef.current.delete(id)
    }
  }
  const simulateNewMechanicOrder = () => {
    const task = {
      id: demoTaskIdRef.current++,
      patente_camion: 'GH-JK-56',
      numero: '512',
      modelo: 'Scania R500',
      tipo_tarea: 'Fuga en circuito de refrigeración',
      descripcion: 'Revisar fuga de refrigerante en conexión superior del radiador.',
      fecha_creacion: new Date().toISOString().slice(0, 10),
      fecha_limite: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
      prioridad: 'alta',
      estado: 'Pendiente',
      vistaPorMecanico: false,
      vencida: false,
    }
    knownTaskIdsRef.current?.add(String(task.id))
    setData(current => current ? { ...current, tasks: [task, ...current.tasks] } : current)
    setNewOrderAlert(task)
    signalNewMechanicOrder()
  }
  const exportReport = async all => {
    if (!all && ((Boolean(range.start) !== Boolean(range.end)) || range.start > range.end)) { setNotice({ error: true, message: 'Selecciona un rango de fechas válido.' }); return }
    await action(async () => {
      const query = !all && range.start ? `?fecha_inicio=${range.start}&fecha_fin=${range.end}` : ''
      const blob = await request('get', `/api/exportar/excel${query}`, undefined, { responseType: 'blob' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `reporte_mantenimiento${query ? `_${range.start}_${range.end}` : ''}.xlsx`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }, 'Reporte descargado.')
  }
  const navigation = admin
    ? [
        { label: 'Principal', items: [['inicio', 'Inicio']] },
        { label: 'Administración', items: [['usuarios', 'Gestión de usuarios']] },
      ]
    : [
        { label: 'Principal', items: [['inicio', 'Inicio'], ['tareas', 'Tareas']] },
        ...(fleetAccess ? [{ label: 'Flota', items: [['flota', 'Camiones'], [manager ? 'equipo' : 'mecanicos', manager ? 'Equipo' : 'Mecánicos']] }] : []),
        ...(inventoryAccess ? [{ label: 'Bodega', items: [['bodega', 'Inventario, compras y reportes']] }] : []),
        ...(admin ? [{ label: 'Administración', items: [['usuarios', 'Gestión de usuarios']] }] : []),
        ...(chief ? [{ label: 'Informes', items: [['reportes', 'Reportes de mantenimiento']] }] : []),
      ]
  const mobileNavigation = manager
    ? [
        { id: 'inicio', label: 'Inicio', icon: 'home' },
        { id: 'tareas', label: 'OTs', icon: 'tasks' },
        { id: 'flota', label: 'Flota', icon: 'fleet' },
        { id: 'bodega', label: 'Bodega', icon: 'stock' },
        { id: 'equipo', label: 'Equipo', icon: 'mechanics' },
      ]
    : admin
    ? [
        { id: 'inicio', label: 'Inicio', icon: 'home' },
        { id: 'usuarios', label: 'Gestión de usuarios', icon: 'mechanics' },
      ]
    : mechanic
    ? [
        { id: 'inicio', label: 'Órdenes', icon: 'wrench' },
        { id: 'tareas', label: 'Historial', icon: 'history' },
      ]
    : [
        { id: 'inicio', label: 'Inicio', icon: 'home' },
        { id: 'tareas', label: 'Tareas', icon: 'tasks' },
        ...(fleetAccess ? [{ id: 'flota', label: 'Flota', icon: 'fleet' }] : []),
        ...(inventoryAccess ? [{ id: 'bodega', label: 'Bodega', icon: 'stock' }] : []),
        ...(fleetAccess ? [{ id: 'mecanicos', label: 'Mecánicos', icon: 'mechanics' }] : []),
      ]
  const logout = async () => {
    setMoreOpen(false)
    try { await onLogout() } catch (error) { setNotice({ error: true, message: error.message }) }
  }
  const saveProfile = async event => {
    event.preventDefault()
    setProfileBusy(true)
    setProfileError('')
    try {
      const form = new FormData(event.currentTarget)
      const result = await onUpdateUser({ nombre: form.get('nombre'), email: form.get('email') })
      setProfileOpen(false)
      setNotice({ message: result.mensaje || 'Perfil actualizado.', error: false })
    } catch (error) {
      setProfileError(error.response?.data?.mensaje || error.message || 'No se pudo actualizar el perfil.')
    } finally {
      setProfileBusy(false)
    }
  }
  const navigate = (id, intent = {}) => {
    if (mechanic) {
      setStatus(id === 'tareas' ? 'done' : null)
      setSearch('')
    }
    if (manager) {
      if (id === 'tareas') {
        setStatus(intent.taskStatus || '')
        setSearch('')
      }
      if (id === 'flota') {
        setFleetStatus(intent.fleetStatus || '')
        setFleetSearch('')
      }
      if (id === 'bodega') {
        setInventoryStockFilter(intent.stockStatus || '')
        setInventoryTab(purchaseRequestJump.current ? 'purchases' : 'inventory')
      }
    }
    setActiveSection(id)
    setMoreOpen(false)
  }
  const revealNewOrder = (filterUnseen = false) => {
    const unseenTask = sortMechanicOrders(data?.tasks || []).find(item => item.vistaPorMecanico === false && item.estado === 'Pendiente')
    const task = filterUnseen ? unseenTask : newOrderAlert || unseenTask
    if (!task) return
    const taskId = task.id
    setNewOrderAlert(null)
    setStatus('unseen')
    setSearch('')
    setActiveSection('inicio')
    setDetail(task)
    window.setTimeout(() => document.getElementById(`mechanic-order-${taskId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80)
  }
  const mechanicNewOrdersCount = data?.tasks.filter(task => task.estado === 'Pendiente').length || 0
  const mechanicCourseOrdersCount = data?.tasks.filter(task => ['En_Trabajo', 'Esperando_Repuesto'].includes(task.estado)).length || 0
  const selectedStatus = status ?? (mechanic && homeView && data && mechanicNewOrdersCount === 0 && mechanicCourseOrdersCount > 0 ? 'course' : 'unseen')
  const filtered = data?.tasks.filter(t => {
    const matchesStatus = !selectedStatus
      || (selectedStatus === 'unseen' ? t.estado === 'Pendiente'
        : selectedStatus === 'course' ? ['En_Trabajo', 'Esperando_Repuesto'].includes(t.estado)
        : selectedStatus === 'todo' ? t.estado === 'Pendiente'
          : selectedStatus === 'history' ? ['Completada', 'Aprobada'].includes(t.estado)
            : selectedStatus === 'active' ? ['Pendiente', 'En_Trabajo', 'Esperando_Repuesto'].includes(t.estado)
              : selectedStatus === 'done' ? ['Completada', 'Aprobada'].includes(t.estado)
            : t.estado === selectedStatus)
    const searchFields = mechanic && homeView
      ? `${t.patente_camion || ''} ${t.numero || ''} Unidad ${t.numero || ''}`
      : `${t.tipo_tarea} ${t.patente_camion} ${t.mecanicos || ''}`
    const matchesSearch = searchFields.toLocaleLowerCase('es').includes(search.trim().toLocaleLowerCase('es'))
    return matchesStatus && matchesSearch
  }) || []
  const counts = data ? ['Pendiente', 'En_Trabajo', 'Esperando_Repuesto', 'Completada', 'Aprobada'].map(state => ({ state, total: data.tasks.filter(t => t.estado === state).length })) : []
  const mechanicOrders = sortMechanicOrders(filtered)
  const mechanicVisibleUrgentCount = mechanicOrders.filter(task => ['alta', 'urgente'].includes(String(task.prioridad || '').toLocaleLowerCase('es'))).length
  const unseenOrdersCount = data?.tasks.filter(task => task.vistaPorMecanico === false).length || 0
  const mechanicCompletedOrders = (data?.tasks || []).filter(task => ['Completada', 'Aprobada'].includes(task.estado)).sort((left, right) => String(right.fecha_completada || right.fecha_creacion).localeCompare(String(left.fecha_completada || left.fecha_creacion)))
  const activeTaskCount = data?.tasks.filter(task => ['Pendiente', 'En_Trabajo'].includes(task.estado)).length || 0
  const pendingApprovalCount = data?.tasks.filter(task => task.estado === 'Completada').length || 0
  const waitingPartsCount = data?.tasks.filter(task => task.estado === 'Esperando_Repuesto').length || 0
  const lowStockItems = data?.inventory.filter(item => ['BAJO', 'CRITICO'].includes(item.stock_estado)) || []
  const mechanicProfiles = data?.kpis?.tareasMecanico || []
  const selectedMechanicProfile = mechanicProfiles.find(item => String(item.id) === String(selectedMechanic)) || mechanicProfiles[0]
  const mechanicHistoryMatches = selectedMechanicProfile && String(mechanicHistory?.mechanicId) === String(selectedMechanicProfile.id)
  const mechanicHistoryErrorMatches = selectedMechanicProfile && String(mechanicHistoryError?.mechanicId) === String(selectedMechanicProfile.id)
  const fleetTrucks = data?.kpis?.gastosCamion || []
  const activeFleetTrucks = fleetTrucks.filter(truck => truck.estado_operativo === 'activo' && (!fleetStatus || truck.estado_operativo === fleetStatus))
  const panneFleetTrucks = fleetTrucks.filter(truck => truck.estado_operativo === 'panne' && (!fleetStatus || truck.estado_operativo === fleetStatus))
  const latestFuelByTruck = new Map()
  for (const record of data?.fuelRecords || []) {
    const previous = latestFuelByTruck.get(record.patente)
    if (!previous || `${record.fecha} ${record.created_at || ''}` > `${previous.fecha} ${previous.created_at || ''}`) {
      latestFuelByTruck.set(record.patente, record)
    }
  }
  const latestInspectionByTruck = new Map()
  for (const inspection of data?.inspections || []) {
    const previous = latestInspectionByTruck.get(inspection.patente_camion)
    if (!previous || `${inspection.created_at || inspection.fecha}` > `${previous.created_at || previous.fecha}`) {
      latestInspectionByTruck.set(inspection.patente_camion, inspection)
    }
  }
  const filteredFleetTrucks = fleetTrucks.filter(truck => {
    const matchesStatus = !fleetStatus || truck.estado_operativo === fleetStatus
    const matchesSearch = `${truck.numero} ${truck.marca || ''} ${truck.modelo} ${truck.patente}`.toLocaleLowerCase('es').includes(fleetSearch.toLocaleLowerCase('es'))
    return matchesStatus && matchesSearch
  })
  useEffect(() => {
    if (!mechanicsView || !selectedMechanicProfile?.id) return undefined
    let active = true
    request('get', `/api/tareas/mecanico/${selectedMechanicProfile.id}`)
      .then(result => {
        if (active) setMechanicHistory({ mechanicId: selectedMechanicProfile.id, tasks: result.tareas || [] })
      })
      .catch(error => {
        if (active) setMechanicHistoryError({ mechanicId: selectedMechanicProfile.id, message: error.response?.data?.mensaje || error.message || 'No pudimos cargar el historial del mecánico.' })
      })
    return () => { active = false }
  }, [mechanicHistoryRefresh, mechanicsView, selectedMechanicProfile?.id])
  const taskActions = task => <div className="actions">
    {admin && <Button variant="danger" onClick={() => setDeletion({ url: `/api/tareas/eliminar/${task.id}`, label: `la tarea «${task.tipo_tarea}»` })}>Eliminar</Button>}
    {mechanic && task.estado === 'Pendiente' && <Button onClick={() => action(() => request('put', `/api/tareas/estado/${task.id}`, { estado: 'En_Trabajo' }), 'Tarea iniciada.')}>Iniciar tarea</Button>}
    {(admin || chief || mechanic && ['En_Trabajo', 'Esperando_Repuesto'].includes(task.estado) || manager && ['Esperando_Repuesto', 'Completada', 'Aprobada'].includes(task.estado)) && <Button variant="secondary" onClick={() => { setNotice(null); setDetail(task) }}>Ver detalle</Button>}
  </div>
  const openInspection = (truck = '') => {
    setNotice(null)
    inspectionReturnTab.current = fleetTab
    setInspectionInitialTruck(truck)
    setFleetTab('inspections')
    setInspectionDialogOpen(true)
  }
  const closeInspection = () => {
    setInspectionDialogOpen(false)
    if (inspectionReturnTab.current === 'vehicles') setFleetTab('vehicles')
  }
  const recordEditor = kind => editor?.kind === kind && kind === 'task' ? <Modal title={editor.initial ? 'Editar orden de trabajo' : 'Nueva orden de trabajo'} className="ot-create-dialog" onClose={() => setEditor(null)}><RecordForm key={editor.initial?.id || 'new-task'} kind={kind} initial={editor.initial} mechanics={data.mechanics} trucks={data.trucks.filter(truck => truck.estado_operativo === 'activo')} showTaskPriority={manager} onCancel={() => setEditor(null)} onSubmit={async form => {
    const group = { truck: 'camiones', user: 'usuarios', task: 'tareas' }[kind]
    const id = kind === 'truck' ? encodeURIComponent(editor.initial?.patente) : editor.initial?.id
    const url = editor.initial ? `/api/${group}/editar/${id}` : `/api/${group}/${kind === 'task' ? 'crear' : 'agregar'}`
    if (await action(() => request(editor.initial ? 'put' : 'post', url, kind === 'task' ? { ...form, created_by: usuario.id } : form), kind === 'task' && !editor.initial ? null : result => result?.mensaje || 'Registro guardado correctamente.')) {
      setEditor(null)
      if (!editor.initial) {
        await load()
      }
    }
  }} /></Modal> : editor?.kind === kind && <RecordForm key={editor.initial?.id || editor.initial?.patente || kind} kind={kind} initial={editor.initial} mechanics={data.mechanics} trucks={data.trucks.filter(truck => truck.estado_operativo === 'activo')} showTaskPriority={manager} onCancel={() => setEditor(null)} onSubmit={async form => {
    const group = { truck: 'camiones', user: 'usuarios', task: 'tareas' }[kind]
    const id = kind === 'truck' ? encodeURIComponent(editor.initial?.patente) : editor.initial?.id
    const url = editor.initial ? `/api/${group}/editar/${id}` : `/api/${group}/${kind === 'task' ? 'crear' : 'agregar'}`
    if (await action(() => request(editor.initial ? 'put' : 'post', url, kind === 'task' ? { ...form, created_by: usuario.id } : form), result => result?.mensaje || 'Registro guardado correctamente.')) setEditor(null)
  }} />
  return <div className={`app-shell ${manager ? 'app-shell-encargado' : ''} ${admin ? 'app-shell-admin' : ''}`}>
    <a className="skip-link" href="#main-content">Ir al contenido</a>
    <header className={`app-header${mechanic ? ' app-header-mechanic' : ''}`}>
      <a href="#main-content" className="header-brand"><Logo /></a>
      <div className="header-title"><strong>Mantenimiento</strong><span>Gestión de flota</span></div>
      <div className="user-info"><span className="user-avatar" aria-hidden="true">{usuario.nombre.trim().slice(0, 1).toUpperCase()}</span><span>{usuario.nombre}</span><small>{roles[usuario.rol]}</small></div>
      {mechanic && <button type="button" className={`mechanic-notification-bell${unseenOrdersCount ? ' has-new' : ''}`} aria-label={unseenOrdersCount ? `${unseenOrdersCount} órdenes nuevas sin revisar. Ir a la siguiente.` : 'No hay órdenes nuevas'} disabled={!unseenOrdersCount} onClick={revealNewOrder}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" /><path d="M10 20h4" /></svg>
        {unseenOrdersCount > 0 && <span className="mechanic-new-order-count" aria-hidden="true">{unseenOrdersCount > 9 ? '9+' : unseenOrdersCount}</span>}
      </button>}
      <button type="button" onClick={() => setMoreOpen(value => !value)} className={`account-menu-button${mechanic ? ' mechanic-account-menu-button' : ''}`} aria-label="Abrir opciones de cuenta" aria-expanded={moreOpen}>{mechanic ? <><span aria-hidden="true">☰</span><span className="mechanic-menu-label">Menú</span></> : <>Cuenta <span aria-hidden="true">⌄</span></>}</button>
    </header>
    {mechanic && newOrderAlert && !homeView && <div className="mechanic-new-order-alert" role="alert">
      <span className="mechanic-alert-bell" aria-hidden="true">🔔</span>
      <span className="mechanic-alert-copy"><strong>¡Nueva orden recibida!</strong><span>{newOrderAlert.patente_camion} · {newOrderAlert.descripcion || newOrderAlert.tipo_tarea}</span></span>
      <Button className="mechanic-alert-open" onClick={revealNewOrder}>Ver ahora</Button>
      <button type="button" className="mechanic-alert-dismiss" aria-label="Cerrar aviso de nueva orden" onClick={() => setNewOrderAlert(null)}>×</button>
    </div>}
    <nav id="main-nav" className="app-nav" aria-label="Navegación principal">{navigation.map(group => <div className="nav-group" key={group.label}><span className="nav-group-label">{group.label}</span><div className="nav-group-links">{group.items.map(([id, label]) => <button type="button" key={id} aria-current={activeSection === id ? 'page' : undefined} onClick={() => navigate(id)}>{label}</button>)}</div></div>)}</nav>
    <main id="main-content" className={`main-content ${tasksView ? `main-content-tasks${manager ? ' main-content-tasks-encargado' : ''}` : ''} ${homeView && manager ? 'main-content-manager-home' : ''} ${homeView && mechanic ? 'main-content-mechanic-home' : ''}`} tabIndex={-1}>
      <div className="page-intro"><p className="eyebrow">TRAVEL TRANS • OPERACIONES</p><h1>{homeView ? mechanic ? 'Mis Órdenes' : 'Inicio' : tasksView ? (mechanic ? 'Historial de órdenes' : 'Tareas') : mechanicsView ? (manager ? 'Equipo' : 'Mecánicos') : usersView ? 'Gestión de usuarios' : maintenanceReportsView ? 'Reportes de mantenimiento' : inventoryView ? 'Bodega' : fleetView ? 'Flota' : 'Control de mantenimiento'}</h1>{!(homeView && mechanic) && <p>{homeView ? manager ? 'Estado crítico y acciones inmediatas del taller.' : 'Resumen informativo de los módulos del taller.' : tasksView ? mechanic ? 'Consulta tus órdenes finalizadas y aprobadas.' : 'Asigna trabajos y consulta su estado y avance.' : mechanicsView ? 'Disponibilidad e historial de trabajos del equipo.' : usersView ? 'Agrega cuentas de usuario, actualiza sus datos o elimina cuentas.' : inventoryView ? 'Ingreso de productos, solicitudes de compra y reportes de inventario.' : fleetView ? 'Camiones activos e inspecciones previas de la flota.' : mechanic ? 'Revisa tus tareas, registra avances y mantén la flota en movimiento.' : 'Tu flota, tu equipo y cada tarea en un solo lugar.'}</p>}</div>
      {mechanic && homeView && unseenOrdersCount > 0 && <div className="mechanic-unseen-banner" role="status">
        <span className="mechanic-unseen-banner-icon" aria-hidden="true">🔔</span>
        <strong>Tienes {unseenOrdersCount} {unseenOrdersCount === 1 ? 'orden nueva' : 'órdenes nuevas'} sin revisar</strong>
        <Button className="mechanic-unseen-banner-action" onClick={() => revealNewOrder(true)}>Ver ahora</Button>
      </div>}
      {notice && !detail && !deletion && <div role={notice.error ? 'alert' : 'status'} className={`notice notice-${notice.error ? 'error' : 'success'}`}><span>{notice.message}</span><Button variant="secondary" aria-label="Cerrar aviso" onClick={() => setNotice(null)}>×</Button></div>}
      {mechanic && homeView && taskSyncError && <p className="notice notice-error" role="alert">{taskSyncError}</p>}
      {loadError ? <div role="alert" className="notice notice-error"><span>{loadError}</span><Button variant="secondary" onClick={() => { setLoadError(''); load().catch(() => setLoadError('No pudimos cargar el panel. Inténtalo nuevamente.')) }}>Reintentar</Button></div> : !data ? mechanic && (homeView || tasksView) ? <div className="mechanic-task-skeletons" role="status" aria-label="Cargando tus órdenes">{[1, 2].map(item => <div className="mechanic-task-skeleton" key={item}><span /><span /><span /><span /></div>)}</div> : <div className="loading-state" role="status"><span className="spinner" />Cargando tu panel…</div> : <fieldset disabled={busy} aria-busy={busy} className="panel-content">
        {inventoryView ? manager ? <div className="bodega-workspace">
          <div className="bodega-mobile-heading"><p className="eyebrow">TRAVEL TRANS · OPERACIONES</p><h2>Bodega</h2><p>Inventario, solicitudes e informes del taller.</p></div>
          <div className="bodega-subtabs" role="tablist" aria-label="Secciones de Bodega">
            {[['inventory', 'Inventario', data.inventory.length], ['purchases', 'Compras', data.purchases.length], ['reports', 'Reportes', null]].map(([tab, label, count]) => <button key={tab} type="button" role="tab" id={`bodega-tab-${tab}`} aria-selected={inventoryTab === tab} aria-controls={`bodega-panel-${tab}`} tabIndex={inventoryTab === tab ? 0 : -1} onClick={() => setInventoryTab(tab)} onKeyDown={event => {
              if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
              event.preventDefault()
              const tabs = ['inventory', 'purchases', 'reports']
              const current = tabs.indexOf(tab)
              const next = tabs[(current + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]
              setInventoryTab(next)
              document.getElementById(`bodega-tab-${next}`)?.focus()
            }}><span>{label}</span>{count !== null && <small>{count}</small>}</button>)}
          </div>
          <section className="bodega-panel" id="bodega-panel-inventory" role="tabpanel" aria-labelledby="bodega-tab-inventory" hidden={inventoryTab !== 'inventory'}>
            <Inventory role={usuario.rol} refreshToken={inventoryRefresh} trucks={data.trucks} onAction={action} stockFilter={inventoryStockFilter} onStockFilterChange={setInventoryStockFilter} onRequestPurchase={item => { setPurchaseRequestIntent({ partId: item.id, partName: item.nombre }); setInventoryTab('purchases') }} />
          </section>
          <section className="bodega-panel" id="bodega-panel-purchases" role="tabpanel" aria-labelledby="bodega-tab-purchases" hidden={inventoryTab !== 'purchases'}>
            <InventoryPurchases role={usuario.rol} onUpdated={refreshInventoryData} requestIntent={purchaseRequestIntent} onRequestIntentHandled={() => setPurchaseRequestIntent(null)} />
          </section>
          <section className="bodega-panel" id="bodega-panel-reports" role="tabpanel" aria-labelledby="bodega-tab-reports" hidden={inventoryTab !== 'reports'}>
            <InventoryReports />
          </section>
        </div> : <div className="bodega-page"><Inventory role={usuario.rol} refreshToken={inventoryRefresh} trucks={data.trucks} onAction={action} stockFilter="" onStockFilterChange={setInventoryStockFilter} /><InventoryPurchases role={usuario.rol} onUpdated={refreshInventoryData} /><InventoryReports /></div> : usersView ? <Section title="Gestión de usuarios" action={<Button onClick={() => setEditor({ kind: 'user' })}>+ Agregar usuario</Button>}>
          {recordEditor('user')}
          {data.users.length ? <Table label="Usuarios del sistema" headings={['Nombre', 'Email', 'Rol', 'Acciones']}>{data.users.map(user => <tr key={user.id}><td><strong>{user.nombre}</strong></td><td>{user.email}</td><td>{roles[user.rol] || user.rol}</td><td><div className="actions"><Button variant="secondary" onClick={() => setEditor({ kind: 'user', initial: user })}>Editar</Button><Button variant="danger" onClick={() => { setNotice(null); setDeletion({ url: `/api/usuarios/eliminar/${user.id}`, label: `al usuario ${user.nombre}` }) }}>Eliminar</Button></div></td></tr>)}</Table> : <Empty>No hay usuarios registrados.</Empty>}
        </Section> : maintenanceReportsView ? <>
          <div className="financial-grid">{[['Gasto del mes', data.kpis.gastosMes], ['Últimos 7 días', data.kpis.gastosSemana], ['Gasto total', data.kpis.totalGastos]].map(([label, value]) => <div className="summary-card" key={label}><span>{label}</span><strong>{money(value)}</strong><span>Gastos registrados · CLP</span></div>)}</div>
          <Section title="Reportes de mantenimiento"><p className="section-description">Descarga el detalle de tareas y gastos en Excel. Selecciona un período o exporta todos los registros.</p><form className="report-form" onSubmit={e => { e.preventDefault(); exportReport(false) }}><Field label="Desde" type="date" value={range.start} onChange={e => setRange({ ...range, start: e.target.value })} /><Field label="Hasta" type="date" min={range.start || undefined} value={range.end} onChange={e => setRange({ ...range, end: e.target.value })} /><div className="actions"><Button type="submit">Exportar Excel</Button><Button variant="secondary" onClick={() => exportReport(true)}>Exportar todo</Button></div></form></Section>
        </> : mechanicsView ? <div className="mechanics-page">
          <Section title="Seleccionar mecánico">
            {mechanicProfiles.length ? <Field label="Mecánico" as="select" value={selectedMechanicProfile?.id || ''} onChange={event => setSelectedMechanic(event.target.value)}>{mechanicProfiles.map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}</Field> : <Empty>No hay mecánicos registrados.</Empty>}
          </Section>
          {selectedMechanicProfile && <>
            <div className="mechanic-performance-grid">
              <div className="summary-card"><span>Trabajos asignados</span><strong>{selectedMechanicProfile.total_asignadas}</strong><span>Acumulado histórico</span></div>
              <div className="summary-card"><span>Trabajos finalizados</span><strong>{selectedMechanicProfile.completadas || 0}</strong><span>Completados o aprobados</span></div>
              <div className="summary-card"><span>En curso / pendientes</span><strong>{mechanicHistoryMatches ? mechanicHistory.tasks.filter(task => !['Completada', 'Aprobada'].includes(task.estado)).length : '—'}</strong><span>Asignaciones no finalizadas</span></div>
              <div className="summary-card"><span>Cumplimiento</span><strong>{selectedMechanicProfile.total_asignadas ? `${Math.round((selectedMechanicProfile.completadas || 0) / selectedMechanicProfile.total_asignadas * 100)}%` : '0%'}</strong><span>Finalizados sobre asignados</span></div>
            </div>
            <Section title={`Historial de trabajos · ${selectedMechanicProfile.nombre}`}>
              {mechanicHistoryMatches ? mechanicHistory.tasks.length ? <Table label={`Historial de trabajos de ${selectedMechanicProfile.nombre}`} headings={['Trabajo', 'Camión', 'Asignada', 'Finalizada', 'Estado', 'Detalle']}>
                {mechanicHistory.tasks.map(task => <tr key={task.id}><td><strong>{task.tipo_tarea}</strong></td><td>{task.patente_camion} · {task.modelo}</td><td>{date(task.fecha_creacion)}</td><td>{task.fecha_completada ? date(task.fecha_completada) : '—'}</td><td><Status value={task.estado} /></td><td><Button variant="secondary" onClick={() => setDetail(task)}>Ver</Button></td></tr>)}
              </Table> : <Empty>Este mecánico todavía no tiene trabajos asignados.</Empty> : mechanicHistoryErrorMatches ? <div role="alert" className="notice notice-error">{mechanicHistoryError.message}<Button variant="secondary" onClick={() => setMechanicHistoryRefresh(value => value + 1)}>Reintentar</Button></div> : <p className="loading-state" role="status">Cargando historial de trabajos…</p>}
            </Section>
          </>}
        </div> : fleetView ? manager ? <div id="flota" className="fleet-workspace">
          <div className="fleet-workspace-heading"><span className="fleet-heading-icon"><NavigationIcon name="fleet" /></span><div><h2>Flota</h2><p>Gestión de vehículos y revisiones diarias</p></div></div>
          <div className="fleet-subtabs" role="tablist" aria-label="Secciones de flota">
            {['vehicles', 'inspections'].map((tab, index) => <button id={`fleet-tab-${tab}`} key={tab} type="button" role="tab" aria-selected={fleetTab === tab} aria-controls={`fleet-panel-${tab}`} tabIndex={fleetTab === tab ? 0 : -1} onClick={() => setFleetTab(tab)} onKeyDown={event => {
              if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
              event.preventDefault()
              const next = index === 0 ? 1 : 0
              const nextTab = next === 0 ? 'vehicles' : 'inspections'
              setFleetTab(nextTab)
              document.getElementById(`fleet-tab-${nextTab}`)?.focus()
            }}>{tab === 'vehicles' ? 'Vehículos' : 'Inspecciones'}</button>)}
          </div>
          <section id="fleet-panel-vehicles" className="fleet-tab-panel" role="tabpanel" aria-labelledby="fleet-tab-vehicles" tabIndex={0} hidden={fleetTab !== 'vehicles'}>
            <div className="fleet-workspace-summary" role="group" aria-label="Filtrar vehículos por estado">
              <button type="button" className={`fleet-summary-tile fleet-summary-tile-total${!fleetStatus ? ' is-selected' : ''}`} aria-pressed={!fleetStatus} onClick={() => setFleetStatus('')}>
                <span>Total</span><strong>{data.kpis.flota.total}</strong><small>Vehículos registrados</small>
              </button>
              <button type="button" className={`fleet-summary-tile fleet-summary-tile-active${fleetStatus === 'activo' ? ' is-selected' : ''}`} aria-pressed={fleetStatus === 'activo'} onClick={() => setFleetStatus(fleetStatus === 'activo' ? '' : 'activo')}>
                <span>Activos</span><strong>{data.kpis.flota.activos}</strong><small>Disponibles para operar</small>
              </button>
              <button type="button" className={`fleet-summary-tile fleet-summary-tile-inactive${fleetStatus === 'panne' ? ' is-selected' : ''}`} aria-pressed={fleetStatus === 'panne'} onClick={() => setFleetStatus(fleetStatus === 'panne' ? '' : 'panne')}>
                <span>No activos</span><strong>{data.kpis.flota.enPanne}</strong><small>En panne o taller</small>
              </button>
            </div>
            <div className="fleet-directory-toolbar">
              <Field label="Buscar vehículos" type="search" placeholder="Patente, marca o modelo…" value={fleetSearch} onChange={event => setFleetSearch(event.target.value)} />
              <span aria-live="polite">{filteredFleetTrucks.length} de {fleetTrucks.length} vehículos</span>
            </div>
            {data.telemetryErrors.map(error => <div key={error.label} role="status" className="notice notice-error"><strong>{error.label}:</strong> {error.message}</div>)}
            {filteredFleetTrucks.length ? <div className="fleet-vehicle-grid">
              {filteredFleetTrucks.map(truck => {
                const inspection = latestInspectionByTruck.get(truck.patente)
                const fuel = latestFuelByTruck.get(truck.patente)
                const fuelLevel = fuel ? Number(fuel.nivel) : null
                const fuelState = !fuel ? 'missing' : fuelLevel <= 25 ? 'low' : 'normal'
                const isActive = truck.estado_operativo === 'activo'
                return <article className="fleet-vehicle-card" key={truck.patente}>
                  <div className="fleet-vehicle-header">
                    <div className="fleet-vehicle-identity"><strong className="fleet-vehicle-plate">{truck.patente}</strong><span className="fleet-vehicle-model">{truck.marca ? `${truck.marca} · ` : ''}{truck.modelo}</span><small>Vehículo n.º {truck.numero}</small></div>
                    <span className={`fleet-status-badge ${isActive ? 'fleet-status-active' : 'fleet-status-inactive'}`}><i />{isActive ? 'Activo' : 'No activo'}</span>
                  </div>
                  <div className="fleet-vehicle-data">
                    <span className={`fleet-fuel-chip fleet-fuel-${fuelState}`}><i />{fuel ? `Combustible ${fuelState === 'low' ? 'bajo' : 'normal'} · ${fuelLevel}%` : 'Combustible sin lectura'}</span>
                    <span className="fleet-inspection-date">Última inspección <strong>{inspection ? date(inspection.created_at || inspection.fecha) : 'Sin registros'}</strong></span>
                  </div>
                  <div className="fleet-vehicle-actions">
                    <Button variant="secondary" className="fleet-inspect-button" onClick={() => openInspection(truck.patente)}>Inspeccionar</Button>
                    <button type="button" className="fleet-open-detail" onClick={() => setTruckProfile(truck)}>Ver detalle <span aria-hidden="true">›</span></button>
                  </div>
                </article>
              })}
            </div> : <Empty>{fleetTrucks.length ? 'No hay vehículos que coincidan con la búsqueda y el estado.' : 'No hay vehículos registrados.'}</Empty>}
          </section>
          <section id="fleet-panel-inspections" className="fleet-tab-panel fleet-inspections-panel" role="tabpanel" aria-labelledby="fleet-tab-inspections" tabIndex={0} hidden={fleetTab !== 'inspections'}>
            <div className="fleet-inspections-heading"><div><h3>Inspecciones diarias</h3><p>Registro fotográfico y revisión de daños asistida por IA.</p></div><Button onClick={() => openInspection()}>＋ Nueva inspección diaria</Button></div>
            <DamageInspections role={usuario.rol} trucks={data.trucks} inspections={data.inspections} onAction={action} notice={notice} showHistory showSummary formOpen={inspectionDialogOpen} initialTruck={inspectionInitialTruck} onCloseForm={closeInspection} />
          </section>
        </div> : <div id="flota" className="fleet-legacy-view">
          <div className="fleet-kpi-grid">
            <div className="summary-card"><span>Flota total</span><strong>{data.kpis.flota.total}</strong><span>Camiones registrados</span></div>
            <div className="summary-card fleet-kpi-active"><span>Camiones activos</span><strong>{data.kpis.flota.activos}</strong><span>Disponibles para operar</span></div>
            <div className="summary-card fleet-kpi-panne"><span>Camiones en panne</span><strong>{data.kpis.flota.enPanne}</strong><span>Fuera de operación</span></div>
          </div>
          {fleetStatus !== 'panne' && <Section title="Camiones activos" className="fleet-desktop-section">
            <p className="section-description">Unidades disponibles actualmente para operar.</p>
            {activeFleetTrucks.length ? <div className="active-truck-grid">{activeFleetTrucks.map(truck => <article className="active-truck-card" key={truck.patente}>
              <span className="truck-active-badge">Activo</span><h3>{truck.numero} · {truck.modelo}</h3><p className="truck-plate">{truck.patente}</p><p>Gasto acumulado: <strong>{money(truck.total_gasto)}</strong></p><Button variant="danger" onClick={() => action(() => request('put', `/api/camiones/estado/${encodeURIComponent(truck.patente)}`, { estado_operativo: 'panne' }), `${truck.patente} quedó marcado en panne.`)}>Marcar en panne</Button>
            </article>)}</div> : <Empty>No hay camiones activos.</Empty>}
          </Section>}
          {(fleetStatus === 'panne' || panneFleetTrucks.length > 0) && <Section title="Camiones fuera de servicio">
            {panneFleetTrucks.length ? <div className="active-truck-grid">{panneFleetTrucks.map(truck => <article className="active-truck-card truck-inactive-card" key={truck.patente}>
              <span className="truck-inactive-badge">En panne</span><h3>{truck.numero} · {truck.modelo}</h3><p className="truck-plate">{truck.patente}</p><p>Gasto acumulado: <strong>{money(truck.total_gasto)}</strong></p><Button variant="success" onClick={() => action(() => request('put', `/api/camiones/estado/${encodeURIComponent(truck.patente)}`, { estado_operativo: 'activo' }), `${truck.patente} volvió a estar activo.`)}>Marcar activo</Button>
            </article>)}</div> : <Empty>No hay camiones en panne.</Empty>}
          </Section>}
          {admin && <Section title="Administrar camiones" action={<Button onClick={() => setEditor({ kind: 'truck' })}>+ Agregar camión</Button>}>
            {recordEditor('truck')}
            {data.trucks.length ? <Table label="Camiones registrados" headings={['Patente', 'Número', 'Modelo', 'Estado', 'Acciones']}>{data.trucks.map(truck => <tr key={truck.patente}><td><strong>{truck.patente}</strong></td><td>{truck.numero}</td><td>{truck.modelo}</td><td>{truck.estado_operativo === 'panne' ? 'En panne' : 'Activo'}</td><td><div className="actions"><Button variant="secondary" onClick={() => setEditor({ kind: 'truck', initial: truck })}>Editar</Button><Button variant="danger" onClick={() => { setNotice(null); setDeletion({ url: `/api/camiones/eliminar/${encodeURIComponent(truck.patente)}`, label: `el camión ${truck.patente}` }) }}>Eliminar</Button></div></td></tr>)}</Table> : <Empty>No hay camiones registrados.</Empty>}
          </Section>}
          <Section title="Inspección previa y daños"><DamageInspections role={usuario.rol} trucks={data.trucks} inspections={data.inspections} onAction={action} /></Section>
        </div> : <>
        {homeView && manager && <section className="manager-dashboard">
          <div className="manager-dashboard-heading"><p className="eyebrow">PANEL DE OPERACIONES</p><h2>Estado general del taller</h2><p>Resumen crítico y acciones inmediatas.</p></div>
          <div className="manager-quick-actions" aria-label="Acciones rápidas">
            <Button className="manager-quick-action" onClick={() => { navigate('tareas'); setEditor({ kind: 'task' }) }}>＋ Nueva OT / Asignar</Button>
            <Button variant="secondary" className="manager-quick-action manager-quick-action-secondary" onClick={() => { purchaseRequestJump.current = true; navigate('bodega') }}>＋ Solicitar Repuesto</Button>
          </div>
          <div className="manager-operational-alerts" aria-label="Alertas operativas prioritarias">
            <section className="manager-urgent-block manager-parts-alert">
              <header><span aria-hidden="true">📦</span><div><p>Detenidas por repuesto</p><strong>{waitingPartsCount}</strong></div></header>
              {waitingPartsCount ? data.tasks.filter(task => task.estado === 'Esperando_Repuesto').map(task => <article key={task.id}>
                <div><strong>{task.patente_camion}</strong><span>Unidad {task.numero || '—'} · OT-{String(task.id).padStart(4, '0')}</span><small>{task.motivo_pausa_detalle || 'Componente no informado'}{task.pausa_urgente ? ' · URGENTE' : ''}</small></div>
                <Button disabled={busy} onClick={async () => { if (await action(() => request('put', `/api/tareas/${task.id}/repuesto-entregado`, {}), 'Repuesto entregado. La OT volvió a Pendiente.')) await load() }}>📦 Marcar Repuesto Entregado</Button>
              </article>) : <p className="manager-alert-empty">No hay OTs detenidas por repuesto.</p>}
            </section>
            <section className="manager-urgent-block manager-review-alert">
              <header><span aria-hidden="true">✓</span><div><p>OTs listas para revisión</p><strong>{pendingApprovalCount}</strong></div></header>
              {pendingApprovalCount ? data.tasks.filter(task => task.estado === 'Completada').map(task => <article key={task.id}>
                <div><strong>{task.patente_camion}</strong><span>OT-{String(task.id).padStart(4, '0')} · {task.tipo_tarea}</span></div>
                <Button variant="secondary" onClick={() => { setNotice(null); setDetail(task) }}>Revisar OT ›</Button>
              </article>) : <p className="manager-alert-empty">No hay OTs pendientes de aprobación.</p>}
            </section>
          </div>
          <div className="manager-kpi-grid" aria-label="Indicadores del taller">
            <button type="button" className="manager-kpi-card" aria-label={`OTs activas: ${activeTaskCount}. Ver tareas activas`} onClick={() => navigate('tareas', { taskStatus: 'active' })}>
              <span>OTs activas</span><strong>{activeTaskCount}</strong><small>Ver tareas activas <span aria-hidden="true">›</span></small>
            </button>
            <button type="button" className="manager-kpi-card" aria-label={`Pendientes de aprobación: ${pendingApprovalCount}. Ver OTs por aprobar`} onClick={() => navigate('tareas', { taskStatus: 'Completada' })}>
              <span>Pendientes de aprobación</span><strong>{pendingApprovalCount}</strong><small>Ver OTs por aprobar <span aria-hidden="true">›</span></small>
            </button>
            <button type="button" className="manager-kpi-card" aria-label={`Camiones en taller: ${data.kpis.flota.enPanne}. Ver flota`} onClick={() => navigate('flota', { fleetStatus: 'panne' })}>
              <span>Camiones en taller</span><strong>{data.kpis.flota.enPanne}</strong><small>Ver flota <span aria-hidden="true">›</span></small>
            </button>
            <button type="button" className="manager-kpi-card" aria-label={`Alertas de stock bajo o crítico: ${lowStockItems.length}. Ver Bodega`} onClick={() => navigate('bodega', { stockStatus: 'low' })}>
              <span>Alertas</span><strong>{lowStockItems.length}</strong><small>Stock bajo o crítico <span aria-hidden="true">›</span></small>
            </button>
          </div>
          {lowStockItems.length > 0
            ? <button type="button" className="manager-stock-alert" aria-label={`Alerta de stock: ${lowStockItems.length} repuestos bajo o en nivel crítico. Abrir Bodega filtrada`} onClick={() => navigate('bodega', { stockStatus: 'low' })}>
              <span className="manager-stock-alert-icon" aria-hidden="true">!</span>
              <span><strong>Stock bajo o crítico</strong><small>{lowStockItems.length} repuesto{lowStockItems.length === 1 ? '' : 's'} requieren revisión</small></span>
              <span className="manager-stock-alert-action" aria-hidden="true">Ver Bodega ›</span>
            </button>
            : <p className="manager-stock-clear" role="status">Sin alertas de stock bajo o crítico.</p>}
        </section>}
        {homeView && mechanic && <section className="mechanic-home-workspace" aria-label="Órdenes de trabajo asignadas">
          <div className="mechanic-task-tabs" aria-label="Filtrar órdenes por estado">
            {[
              ['unseen', 'Nuevas', mechanicNewOrdersCount],
              ['course', 'En Curso', mechanicCourseOrdersCount],
            ].map(([state, label, count]) => <button key={state} type="button" className={selectedStatus === state ? 'is-active' : ''} aria-pressed={selectedStatus === state} onClick={() => setStatus(state)}>
              {label} <strong>{count}</strong>
            </button>)}
          </div>
          <div className="mechanic-order-filters">
            <label className="mechanic-order-search">
              <span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m16 16 4 4" /></svg></span>
              <span className="mechanic-sr-only">Buscar por patente o número de unidad</span>
              <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar patente o unidad" />
              {search && <button type="button" aria-label="Limpiar búsqueda" onClick={() => setSearch('')}>×</button>}
            </label>
            {selectedStatus === 'course' && mechanicVisibleUrgentCount > 0 && <span className="mechanic-urgent-summary" aria-label={`${mechanicVisibleUrgentCount} órdenes urgentes en curso${search ? ' que coinciden con la búsqueda' : ''}`}><i aria-hidden="true" />{mechanicVisibleUrgentCount} urgentes</span>}
          </div>
          {mechanicDemoMode && <p className="mechanic-demo-note" role="note">Vista de demostración: los cambios son locales y no modifican OTs reales.</p>}
          {!mechanicOrders.length ? <div className="mechanic-orders-empty" role="status">
            <span className="mechanic-orders-empty-icon" aria-hidden="true">{selectedStatus === 'unseen' && mechanicNewOrdersCount === 0 ? '✓' : '⌕'}</span>
            <strong>{selectedStatus === 'unseen' && mechanicNewOrdersCount === 0 && !search ? 'No tienes órdenes nuevas por ahora' : data.tasks.length === 0 ? 'Aún no tienes órdenes asignadas' : search ? 'No encontramos órdenes' : 'Sin órdenes en esta vista'}</strong>
            <span>{search ? 'Prueba con otra patente o número de unidad.' : selectedStatus === 'unseen' && mechanicNewOrdersCount === 0 ? mechanicCourseOrdersCount ? 'Puedes consultar tus trabajos activos en En Curso.' : 'Cuando te asignen una OT, aparecerá aquí.' : data.tasks.length === 0 ? 'Cuando te asignen una OT, aparecerá aquí.' : 'No hay órdenes que coincidan con esta vista.'}</span>
            {selectedStatus === 'unseen' && mechanicNewOrdersCount === 0 && mechanicCourseOrdersCount > 0 && <Button type="button" variant="secondary" className="mechanic-orders-empty-action" onClick={() => { setSearch(''); setStatus('course') }}>Ir a órdenes en curso</Button>}
          </div> : <div className="mechanic-task-list" aria-label="Órdenes asignadas">
            {mechanicOrders.map(task => <MechanicOrderCard key={task.id} task={task} busy={busy} onOpen={() => {
              setNotice(null)
              if (!(task.estado === 'Pendiente' && task.vistaPorMecanico === false)) markTaskAsSeen(task, true)
              setStatus(task.estado === 'Pendiente' && task.vistaPorMecanico === false ? 'unseen' : status)
              setDetail(task)
            }} onStart={async () => {
              const started = await startMechanicTask(task)
              if (!mechanicDemoMode && !started) return
              await markTaskAsSeen(task, true)
              const executionTask = { ...task, estado: 'En_Trabajo', vistaPorMecanico: true, fecha_inicio: task.fecha_inicio || new Date().toISOString() }
              setStatus('course')
              setDetail(executionTask)
            }} onManage={() => { setNotice(null); markTaskAsSeen(task, true); setDetail(task) }} />)}
          </div>}
        </section>}
        {homeView && !manager && !mechanic && <section className="overview-hero">
          <div className="overview-copy"><p className="eyebrow">PANEL DE OPERACIONES</p><h2>Resumen general del taller</h2><p>Indicadores informativos de tareas, flota, equipo mecánico y bodega.</p></div>
          <div className="overview-summary"><div><strong>{data.tasks.length}</strong><span>Tareas activas y registradas</span></div><div><strong>{fleetAccess ? data.kpis.flota.total : counts.find(item => item.state === 'En_Trabajo')?.total || 0}</strong><span>{fleetAccess ? 'Camiones en flota' : 'En trabajo'}</span></div></div>
        </section>}
        {homeView && !manager && !mechanic && <div className="overview-module-grid" aria-label="Resumen de módulos">
          <article className="overview-module"><span className="overview-module-icon"><NavigationIcon name="tasks" /></span><span className="overview-module-copy"><strong>Tareas</strong><small>{data.tasks.length} registradas · {counts.find(item => item.state === 'En_Trabajo')?.total || 0} en trabajo</small></span><span className="overview-module-value">{data.tasks.length}</span></article>
          {fleetAccess && <article className="overview-module"><span className="overview-module-icon"><NavigationIcon name="fleet" /></span><span className="overview-module-copy"><strong>Flota</strong><small>{data.kpis.flota.activos} activos · {data.kpis.flota.enPanne} en panne</small></span><span className="overview-module-value">{data.kpis.flota.activos}</span></article>}
          {fleetAccess && <article className="overview-module"><span className="overview-module-icon"><NavigationIcon name="mechanics" /></span><span className="overview-module-copy"><strong>Mecánicos</strong><small>{mechanicProfiles.length} en el equipo</small></span><span className="overview-module-value">{mechanicProfiles.length}</span></article>}
          {inventoryAccess && <article className="overview-module"><span className="overview-module-icon overview-module-icon-red"><NavigationIcon name="stock" /></span><span className="overview-module-copy"><strong>Bodega</strong><small>{data.inventory.length} productos · {data.inventory.filter(item => item.stock_estado !== 'ADECUADO').length} bajo o crítico</small></span><span className="overview-module-value">{data.inventory.length}</span></article>}
          {inventoryAccess && <article className="overview-module"><span className="overview-module-icon overview-module-icon-red" aria-hidden="true">▣</span><span className="overview-module-copy"><strong>Compras</strong><small>{data.purchases.filter(item => item.estado === 'PENDIENTE').length} solicitudes pendientes</small></span><span className="overview-module-value">{data.purchases.length}</span></article>}
          {fleetAccess && <article className="overview-module"><span className="overview-module-icon"><span aria-hidden="true">✓</span></span><span className="overview-module-copy"><strong>Inspecciones</strong><small>Historial de daños en camiones</small></span><span className="overview-module-value">{data.inspections.length}</span></article>}
        </div>}
        {homeView && !manager && !mechanic && <>
        <div className="summary-grid">{counts.map(({ state, total }) => <div className="summary-card" key={state}><Status value={state} /><strong>{total}</strong><span>{mechanic ? 'Tareas asignadas' : 'Tareas registradas'}</span></div>)}</div>
        
        </>}
        {tasksView && !mechanic && <Section id="tareas" title="Tareas de mantenimiento" action={canCreate && <Button onClick={() => setEditor({ kind: 'task' })}>+ Nueva tarea</Button>}>
          <div className="task-mobile-heading"><span className="task-heading-icon"><NavigationIcon name="tasks" /></span><div><h2>{mechanic ? 'Mis tareas' : 'Tareas'}</h2><p>Gestión de tareas del taller</p></div></div>
          <div className="task-mobile-summary" aria-label="Resumen de tareas">
            <button type="button" className={`task-total${status === '' ? ' task-summary-active' : ''}`} aria-pressed={status === ''} onClick={() => setStatus('')}><span>Total de tareas</span><strong>{data.tasks.length}</strong><span className="task-total-icon" aria-hidden="true">▤</span></button>
            <button type="button" className={`task-summary-item task-summary-pending${status === 'Pendiente' ? ' task-summary-active' : ''}`} aria-pressed={status === 'Pendiente'} onClick={() => setStatus('Pendiente')}><span className="task-summary-symbol" aria-hidden="true">◷</span><strong>{data.tasks.filter(task => task.estado === 'Pendiente').length}</strong><span>Pendientes</span></button>
            <button type="button" className={`task-summary-item task-summary-progress${status === 'En_Trabajo' ? ' task-summary-active' : ''}`} aria-pressed={status === 'En_Trabajo'} onClick={() => setStatus('En_Trabajo')}><span className="task-summary-symbol" aria-hidden="true">◌</span><strong>{data.tasks.filter(task => task.estado === 'En_Trabajo').length}</strong><span>En progreso</span></button>
            <button type="button" className={`task-summary-item task-summary-completed${status === 'done' ? ' task-summary-active' : ''}`} aria-pressed={status === 'done'} onClick={() => setStatus('done')}><span className="task-summary-symbol" aria-hidden="true">✓</span><strong>{data.tasks.filter(task => ['Completada', 'Aprobada'].includes(task.estado)).length}</strong><span>Completadas</span></button>
          </div>
          <div className="task-status-grid task-desktop-status">{counts.map(({ state, total }) => <button type="button" className={`task-status-card${status === state ? ' task-status-card-active' : ''}`} key={state} aria-pressed={status === state} onClick={() => setStatus(status === state ? '' : state)}><Status value={state} /><strong>{total}</strong></button>)}</div>
          {recordEditor('task')}
          {data.tasks.length > 0 && <div className={`task-filters ${manager ? 'task-desktop-filters' : ''}`}><Field label="Buscar tarea o patente" type="search" placeholder="Ej.: Embrague o ABC-123" value={search} onChange={e => setSearch(e.target.value)} /><p aria-live="polite">{filtered.length} de {data.tasks.length} tareas</p></div>}
          <div className="task-mobile-controls">
            <Field label="Buscar tareas" type="search" placeholder="Buscar tareas..." value={search} onChange={e => setSearch(e.target.value)} />
            <p className="task-mobile-result-count" aria-live="polite">{filtered.length} de {data.tasks.length} tareas</p>
          </div>
          {!filtered.length ? <Empty>{data.tasks.length ? 'No hay tareas que coincidan con los filtros.' : mechanic ? 'No tienes tareas asignadas.' : 'No hay tareas registradas todavía.'}</Empty> : <>
            <div className="task-mobile-list" aria-label="Listado de tareas">
              {filtered.map(task => {
                const canOpen = admin || chief || manager || mechanic && task.estado === 'En_Trabajo'
                const open = () => { if (canOpen) { setNotice(null); setDetail(task) } }
                return <article key={task.id} className={`task-mobile-row ${task.vencida ? 'task-mobile-row-overdue' : ''} ${canOpen ? 'task-mobile-row-clickable' : ''}`} role={canOpen ? 'button' : undefined} tabIndex={canOpen ? 0 : undefined} onClick={open} onKeyDown={event => { if (canOpen && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); open() } }}>
                  <span className={`task-row-status-icon task-row-status-${task.estado}`} aria-hidden="true">{task.estado === 'Pendiente' ? '◷' : task.estado === 'En_Trabajo' ? '◌' : '✓'}</span>
                  <span className="task-row-main"><strong>{task.tipo_tarea}</strong><span>🚚 Camión {task.numero || task.patente_camion}{task.numero ? ` · ${task.patente_camion}` : ''}</span><span>♟ {task.mecanicos || (mechanic ? usuario.nombre : 'Sin mecánico asignado')}</span></span>
                  <span className="task-row-meta"><span className={`task-row-state-label task-row-state-${task.estado}`}><i />{task.estado === 'En_Trabajo' ? 'En progreso' : task.estado === 'Aprobada' ? 'Completada' : task.estado === 'Completada' ? 'Por aprobar' : 'Pendiente'}</span><span className="task-row-created">Creada {task.ot_created_at ? dateTime(task.ot_created_at) : date(task.fecha_creacion)}</span><span className="task-row-date">Entrega {date(task.fecha_limite)}</span><span className={`task-row-priority task-priority-${task.prioridad || 'Media'}`}>⚑ {task.prioridad || 'Media'}</span>{!!task.vencida && <span className="task-row-overdue">Atrasada</span>}</span>
                  <span className="task-row-chevron" aria-hidden="true">›</span>
                  <span className="task-row-actions" onClick={event => event.stopPropagation()}>{taskActions(task)}</span>
                </article>
              })}
            </div>
            <div className="task-desktop-list">{admin || chief ? <Table label="Tareas de mantenimiento" headings={['Tarea', 'Patente', 'Creada', 'Fecha límite', ...(manager ? ['Prioridad'] : []), 'Estado', 'Acciones']}>{filtered.map(t => <tr key={t.id}><td><strong>{t.tipo_tarea}</strong>{!!t.vencida && <small className="overdue">Aplazada {t.veces_aplazada} {Number(t.veces_aplazada) === 1 ? 'vez' : 'veces'}</small>}</td><td>{t.patente_camion}</td><td>{t.ot_created_at ? dateTime(t.ot_created_at) : date(t.fecha_creacion)}</td><td>{date(t.fecha_limite)}</td>{manager && <td>{t.prioridad || 'Media'}</td>}<td><Status value={t.estado} /></td><td>{taskActions(t)}</td></tr>)}</Table> : <div className="task-grid">{filtered.map(t => <article key={t.id} className={`task-card ${t.vencida ? 'task-overdue' : ''}`}><div className="section-heading"><h3>{t.tipo_tarea}</h3><Status value={t.estado} /></div><p className="detail-meta">{t.patente_camion} · {t.modelo}</p><p className="detail-meta">Creada: {t.ot_created_at ? dateTime(t.ot_created_at) : date(t.fecha_creacion)}</p><p className="detail-meta">Fecha límite: {date(t.fecha_limite)}</p>{manager && <p className={`detail-meta task-priority-${t.prioridad || 'Media'}`}>Prioridad: {t.prioridad || 'Media'}</p>}{!!t.vencida && <p className="overdue">Aplazada {t.veces_aplazada} {Number(t.veces_aplazada) === 1 ? 'vez' : 'veces'}</p>}{t.descripcion && <p className="detail-description">{t.descripcion}</p>}{taskActions(t)}</article>)}</div>}</div>
          </>}
          {manager && canCreate && <Button className="task-mobile-new" onClick={() => setEditor({ kind: 'task' })}>＋ Nueva tarea</Button>}
        </Section>}
        {tasksView && mechanic && <section className="mechanic-history-workspace">
          <div className="mechanic-orders-heading"><h2>Historial de órdenes</h2><span>{mechanicCompletedOrders.length}</span></div>
          {mechanicCompletedOrders.length ? <div className="mechanic-task-list" aria-label="Historial de órdenes finalizadas">
            {mechanicCompletedOrders.map(task => <MechanicOrderCard key={task.id} task={task} readOnly onOpen={() => { setNotice(null); markTaskAsSeen(task, true); setDetail(task) }} />)}
          </div> : <Empty>{data.tasks.length ? 'Todavía no tienes órdenes finalizadas o aprobadas.' : 'Aún no tienes órdenes asignadas.'}</Empty>}
        </section>}
        </>}
      </fieldset>}
    </main>
    {moreOpen && <><button type="button" className="more-backdrop" aria-label="Cerrar menú de cuenta" onClick={() => setMoreOpen(false)} /><div className="more-menu" role="dialog" aria-label="Opciones de cuenta">
      <div className="more-menu-heading"><strong>Cuenta</strong><button type="button" aria-label="Cerrar" onClick={() => setMoreOpen(false)}>×</button></div>
      <button type="button" className="more-menu-item" onClick={() => { setProfileError(''); setProfileOpen(true); setMoreOpen(false) }}>Editar perfil<span aria-hidden="true">›</span></button>
      <button type="button" className="more-menu-item more-logout" onClick={logout}>Cerrar sesión<span aria-hidden="true">↗</span></button>
    </div></>}
    {mechanic && mechanicDemoMode && homeView && <button type="button" className="simulate-new-order" onClick={simulateNewMechanicOrder}>＋ Simular nueva OT</button>}
    <nav className="mobile-bottom-nav" aria-label="Navegación móvil" style={{ gridTemplateColumns: `repeat(${mobileNavigation.length}, minmax(0, 1fr))` }}>
      {mobileNavigation.map(({ id, label, icon }) => {
        const selected = activeSection === id
        return <button type="button" key={id} className={`mobile-nav-item ${selected ? 'is-active' : ''}`} aria-current={selected ? 'page' : undefined} onClick={() => navigate(id)}><NavigationIcon name={icon} /><span>{label}</span>{mechanic && id === 'inicio' && unseenOrdersCount > 0 && <span className="mobile-nav-unseen-count" aria-label={`${unseenOrdersCount} órdenes sin revisar`}>{unseenOrdersCount > 9 ? '9+' : unseenOrdersCount}</span>}</button>
      })}
    </nav>
    {profileOpen && <Modal title="Editar perfil" onClose={() => !profileBusy && setProfileOpen(false)}><div className="modal-content">
      <h2>Editar perfil</h2>
      <p className="detail-description">Actualiza el nombre y correo asociados a tu cuenta.</p>
      {profileError && <p role="alert" className="notice notice-error">{profileError}</p>}
      <form className="profile-form" onSubmit={saveProfile}>
        <Field label="Nombre" name="nombre" defaultValue={usuario.nombre} maxLength={100} required />
        <Field label="Correo electrónico" name="email" type="email" defaultValue={usuario.email} maxLength={100} required />
        <div className="actions"><Button type="submit" disabled={profileBusy}>{profileBusy ? 'Guardando…' : 'Guardar perfil'}</Button><Button variant="secondary" disabled={profileBusy} onClick={() => setProfileOpen(false)}>Cancelar</Button></div>
      </form>
    </div></Modal>}
    {detail && <TaskDetail key={detail.id} task={detail} role={usuario.rol} busy={busy} notice={notice} onStartExecution={async (task, alreadyStarted = false) => {
      if (!alreadyStarted) {
        const started = await startMechanicTask(task)
        if (!mechanicDemoMode && !started) return
      } else if (mechanicDemoMode) {
        setData(current => ({ ...current, tasks: current.tasks.map(item => item.id === task.id ? { ...item, estado: 'En_Trabajo', fecha_inicio: new Date().toISOString(), vistaPorMecanico: true } : item) }))
      }
      await markTaskAsSeen(task, true)
      setStatus('course')
      setDetail({ ...task, estado: 'En_Trabajo', vistaPorMecanico: true, fecha_inicio: task.fecha_inicio || new Date().toISOString() })
    }} onClose={() => {
      if (mechanic && detail.estado === 'Pendiente' && detail.vistaPorMecanico === false) setStatus('unseen')
      setDetail(null)
    }} onAction={action} demoMode={mechanicDemoMode && mechanic} onDemoFinish={completeDemoTask} />}
    {truckProfile && <TruckProfile truck={truckProfile} inspections={data?.inspections || []} onClose={() => setTruckProfile(null)} />}
    {deletion && <Modal title="Confirmar eliminación" onClose={() => !busy && setDeletion(null)}><div className="modal-content"><h2>Confirmar eliminación</h2><p className="detail-description">¿Quieres eliminar {deletion.label}? Esta acción no se puede deshacer.</p>{notice?.error && <p role="alert" className="notice notice-error">{notice.message}</p>}<div className="actions"><Button variant="danger" disabled={busy} onClick={async () => { if (await action(() => request('delete', deletion.url), 'Registro eliminado.')) setDeletion(null) }}>Eliminar</Button><Button variant="secondary" disabled={busy} onClick={() => setDeletion(null)}>Cancelar</Button></div></div></Modal>}
    {busy && <p role="status" className="request-status">Procesando…</p>}
  </div>
}
