import { useState, useEffect, useCallback, useMemo } from 'react'
import { request, serverUrl } from '../api'
import { money, date, dateTime, today } from '../format'
import Modal from './Modal'
import { Button, Empty, Field, Status, Table } from './UI'
import { countChecklistReady } from './checklistProgress'
import { TaskChecklist } from './Checklist'

export default function TaskDetail({ task, role, busy, notice, onClose, onAction, onStartExecution, demoMode = false, onDemoFinish }) {
  const [detail, setDetail] = useState(() => demoMode ? { evidence: [], expenses: [], avances: [], repuestos: task.repuestos || [], eventos: task.historial || [] } : null)
  const [error, setError] = useState('')
  const [file, setFile] = useState(null)
  const [files, setFiles] = useState([])
  const [fileKey, setFileKey] = useState(0)
  const [expense, setExpense] = useState({ concepto: '', cantidad: '1', origen: 'Bodega', monto: '' })
  const [expenseFile, setExpenseFile] = useState(null)
  const [observations, setObservations] = useState(task.observaciones || '')
  const [checklistProgress, setChecklistProgress] = useState({ ready: 0, total: 22, saved: false })
  const [activeTab, setActiveTab] = useState('avances')
  const [pauseReason, setPauseReason] = useState(task.motivo_pausa || '')
  const [confirmFinish, setConfirmFinish] = useState(false)
  const [advanceAction, setAdvanceAction] = useState('Diagnóstico')
  const [advanceNote, setAdvanceNote] = useState('')
  const [advanceFile, setAdvanceFile] = useState(null)
  const [pendingAdvanceId, setPendingAdvanceId] = useState(null)
  const [rejectionNote, setRejectionNote] = useState('')
  const [manual, setManual] = useState({ concepto: '', monto: '', fecha: today() })
  const [pauseModalOpen, setPauseModalOpen] = useState(false)
  const [missingPart, setMissingPart] = useState('')
  const [missingUrgent, setMissingUrgent] = useState(false)
  const [inventory, setInventory] = useState([])
  const [inventoryQuery, setInventoryQuery] = useState('')
  useEffect(() => {
    let active = true
    request('get', '/api/tareas/inventario/repuestos').then(result => {
      if (active) setInventory(result.repuestos || [])
    }).catch(() => { if (active) setInventory([]) })
    return () => { active = false }
  }, [])
  const photoPreview = useMemo(() => advanceFile ? URL.createObjectURL(advanceFile) : '', [advanceFile])
  useEffect(() => () => { if (photoPreview) URL.revokeObjectURL(photoPreview) }, [photoPreview])
  const mechanic = role === 'mecanico'
  const mechanicWorkflow = mechanic && task.estado === 'En_Trabajo'
  const manages = role === 'encargado' || role === 'admin'
  const reviewModal = !mechanicWorkflow && (manages || mechanic)
  const repairEvidence = detail?.evidence?.filter(item => item.tipo === 'foto') || []
  const expenseReceipts = detail?.evidence?.filter(item => item.tipo === 'boleta') || []
  const invoices = detail?.evidence?.filter(item => item.tipo === 'factura' || item.tipo === 'boleta') || []
  const mechanicExpenses = detail?.expenses?.filter(item => item.tipo === 'mecanico') || []
  const invoiceExpenses = detail?.expenses?.filter(item => item.tipo === 'factura') || []
  const taskTotal = detail?.expenses?.reduce((sum, item) => sum + (Number(item.monto) || 0), 0) || 0
  const onChecklistChange = useCallback(checklist => {
    setChecklistProgress(current => ({
      ...current,
      ready: checklist ? countChecklistReady(checklist.items) : current.ready,
      saved: Boolean(checklist),
    }))
  }, [])
  const onChecklistProgress = useCallback(progress => setChecklistProgress(progress), [])
  const fetchDetail = useCallback(async () => {
    if (demoMode) return { evidence: [], expenses: [], avances: [], repuestos: task.repuestos || [], eventos: task.historial || [] }
    const [evidence, expenses, advances, events, purchases] = await Promise.all([request('get', `/api/evidencia/${task.id}`), request('get', `/api/gastos/${task.id}`), request('get', `/api/tareas/${task.id}/avances`), request('get', `/api/tareas/${task.id}/eventos`), request('get', `/api/tareas/${task.id}/compras`)])
    return { evidence: evidence.evidencias, expenses: expenses.gastos, avances: advances.avances, eventos: events.eventos, repuestos: purchases.repuestos || [] }
  }, [demoMode, task.id, task.historial, task.repuestos])
  const refresh = async () => {
    setError('')
    try { setDetail(await fetchDetail()) } catch { setError('No pudimos cargar los detalles de esta tarea.') }
  }
  // El encargado corrige o completa el monto de cada gasto; los de facturas también se pueden quitar (duplicados).
  const amountCell = item => !manages ? (item.monto == null ? <span className="detail-meta">Sin monto</span> : money(item.monto)) : <form key={`${item.id}-${item.monto}`} className="amount-form" onSubmit={async event => {
    event.preventDefault()
    const monto = new FormData(event.currentTarget).get('monto')
    if (await onAction(() => request('put', `/api/gastos/${item.id}`, { monto }), 'Monto actualizado.')) await refresh()
  }}>
    <input name="monto" type="number" min="1" step="1" inputMode="numeric" required defaultValue={item.monto == null ? '' : Number(item.monto)} placeholder="Monto CLP" aria-label={`Monto de ${item.concepto}`} />
    <Button type="submit" variant="secondary">Guardar</Button>
    {item.tipo === 'factura' && <Button variant="danger" aria-label={`Eliminar ${item.concepto}`} onClick={async () => {
      if (window.confirm(`¿Eliminar el gasto «${item.concepto}»?`) && await onAction(() => request('delete', `/api/gastos/${item.id}`), 'Gasto eliminado.')) await refresh()
    }}>Eliminar</Button>}
  </form>
  useEffect(() => {
    if (demoMode) return undefined
    let active = true
    fetchDetail().then(result => { if (active) setDetail(result) }).catch(() => { if (active) setError('No pudimos cargar los detalles de esta tarea.') })
    return () => { active = false }
  }, [demoMode, fetchDetail])
  const finishTask = async () => {
    if (!detail?.avances.length && checklistProgress.ready < checklistProgress.total) {
      setActiveTab('avances')
      return
    }
    setConfirmFinish(true)
  }
  const confirmFinishTask = async () => {
    if (demoMode) { onDemoFinish(task.id, observations); setConfirmFinish(false); onClose() }
    else if (await onAction(() => request('put', `/api/tareas/estado/${task.id}`, { estado: 'Completada', observaciones: observations }), 'Tarea enviada a revisión.')) { setConfirmFinish(false); onClose() }
  }
  const changePause = async (reason, detail = '', urgent = false) => {
    if (demoMode) { setPauseReason(reason); setPauseModalOpen(false); return }
    if (await onAction(() => request('put', `/api/tareas/${task.id}/pausa`, { motivo_pausa: reason || null, detalle_repuesto: detail, urgente: urgent }), reason ? 'OT pausada por falta de repuesto.' : 'Trabajo reanudado.')) {
      setPauseReason(reason)
      setPauseModalOpen(false)
    }
  }
  const saveAdvance = async event => {
    event.preventDefault()
    const note = advanceNote.trim() || (advanceFile ? 'Evidencia fotográfica adjunta.' : '')
    if (!note) return
    let advanceId = pendingAdvanceId
    if (!advanceId) {
      if (demoMode) advanceId = Date.now()
      else {
        const saved = await onAction(() => request('post', `/api/tareas/${task.id}/avances`, { accion: advanceAction, nota: note }), r => { advanceId = r.avance_id; return r.mensaje })
        if (!saved) return
        setPendingAdvanceId(advanceId)
      }
    }
    if (advanceFile) {
      if (demoMode) {
        setDetail(current => ({ ...current, avances: [{ id: advanceId, accion: advanceAction, nota: note, mecanico: 'Demostración', created_at: new Date().toISOString(), fotos: [{ id: advanceId + 1, demoFileName: advanceFile.name }] }, ...current.avances] }))
      } else {
        const body = new FormData()
        body.append('foto', advanceFile)
        body.append('avance_id', advanceId)
        if (!await onAction(() => request('post', `/api/evidencia/subir/${task.id}`, body, { timeout: 120000 }), 'Foto adjunta al avance.')) return
      }
    } else if (demoMode) {
      setDetail(current => ({ ...current, avances: [{ id: advanceId, accion: advanceAction, nota: note, mecanico: 'Demostración', created_at: new Date().toISOString(), fotos: [] }, ...current.avances] }))
    }
    setAdvanceNote('')
    setAdvanceFile(null)
    setPendingAdvanceId(null)
    if (!demoMode) await refresh()
  }

  return <>
  <Modal title={`Detalle: OT ${task.id} · ${task.tipo_tarea}`} className={mechanic ? 'mechanic-task-detail-dialog' : manages ? 'manager-task-detail-dialog' : ''} onClose={onClose}>
    {mechanicWorkflow ? <div className="mechanic-execution-modal flex flex-col max-h-[88vh] w-full max-w-2xl bg-[#18181B] border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl">
      <header className="mechanic-exec-header shrink-0 p-5 border-b border-zinc-800">
        <div className="mechanic-exec-title-row">
          <div className="mechanic-exec-identity"><strong>OT-{String(task.id).padStart(4, '0')}</strong><span>{task.tipo_tarea}</span></div>
          <button type="button" className="mechanic-exec-close" onClick={onClose} aria-label="Cerrar detalle">✕</button>
        </div>
        <div className="mechanic-exec-subtitle"><strong>{task.patente_camion}{task.numero ? ` • Unidad ${task.numero}` : ''}</strong></div>
        <div className="mechanic-exec-failure"><strong>Descripción:</strong> {task.descripcion || 'Sin comentario adicional registrado.'}</div>
        <div className="mechanic-exec-meta-row">
          <div><span>Entrega {date(task.fecha_limite)}</span><span>Creada {task.ot_created_at ? dateTime(task.ot_created_at) : date(task.fecha_creacion)}</span></div>
          <button type="button" className="mechanic-exec-pause" onClick={() => setPauseModalOpen(true)} title="Pausar por falta de componentes o insumos">⏸ Pausar por insumos</button>
        </div>
      </header>
      <div className="mechanic-exec-body flex-1 overflow-y-auto p-5 space-y-4">
        {notice && <div role={notice.error ? 'alert' : 'status'} className={`notice mechanic-exec-notice notice-${notice.error ? 'error' : 'success'}`}>{notice.message}</div>}
        {busy && <p role="status" className="detail-meta">Procesando…</p>}
        {error && <div role="alert" className="notice notice-error"><span>{error}</span><Button variant="secondary" onClick={refresh}>Reintentar</Button></div>}
        {!detail ? <p role="status" className="loading-state">Cargando detalle…</p> : <>
          <nav className="mechanic-exec-tabs" aria-label="Secciones de la orden">
            <button type="button" className={activeTab === 'avances' ? 'is-active' : ''} onClick={() => setActiveTab('avances')}>Avances <span>({detail.avances.length})</span></button>
            <button type="button" className={activeTab === 'gastos' ? 'is-active' : ''} onClick={() => setActiveTab('gastos')}>Repuestos <span>({mechanicExpenses.length})</span></button>
            <button type="button" className={activeTab === 'checklist' ? 'is-active' : ''} onClick={() => setActiveTab('checklist')}>Checklist <span>({checklistProgress.ready}/{checklistProgress.total})</span></button>
          </nav>
          {activeTab === 'avances' && <div className="mechanic-exec-tab">
            <form id="mechanic-advance-form" className="mechanic-exec-advance-form" onSubmit={saveAdvance}>
              <h3>Nuevo Avance</h3>
              <div className="mechanic-exec-stages" role="group" aria-label="Tipo de avance">
                {['Diagnóstico', 'Desarme', 'Reparación', 'Prueba'].map(action => <button key={action} type="button" disabled={Boolean(pendingAdvanceId)} className={advanceAction === action ? 'is-selected' : ''} aria-pressed={advanceAction === action} onClick={() => setAdvanceAction(action)}>{action}</button>)}
              </div>
              <Field label="Nota del avance" as="textarea" rows={2} maxLength={1000} value={advanceNote} placeholder="Describe el avance realizado..." onChange={event => setAdvanceNote(event.target.value)} disabled={Boolean(pendingAdvanceId)} />
              {pendingAdvanceId && <p className="detail-meta" role="status">El avance quedó guardado. Adjunta la foto si corresponde.</p>}
              <div className="mechanic-exec-advance-actions">
                <label className="mechanic-exec-photo"><span>📷 Foto</span><input type="file" accept="image/*" capture="environment" onChange={event => setAdvanceFile(event.target.files[0] || null)} /></label>
                {advanceFile && <small className="mechanic-exec-photo-name">{advanceFile.name}</small>}
                <Button type="submit" className="mechanic-exec-save" disabled={busy || (!advanceNote.trim() && !advanceFile)}>+ Guardar Avance</Button>
              </div>
            </form>
            <section className="mechanic-exec-timeline">
              <h3>Avances registrados</h3>
              {detail.avances.length ? <ol>{detail.avances.map(advance => <li key={advance.id}>
                <time>{advance.created_at ? dateTime(advance.created_at) : 'Ahora'}</time>
                <div><strong>{advance.accion}</strong><p>{advance.nota}</p>{advance.fotos?.length > 0 && <div className="mechanic-exec-timeline-photos">{advance.fotos.map(photo => photo.demoFileName ? <span key={photo.id}>{photo.demoFileName}</span> : <a key={photo.id} href={serverUrl + photo.ruta_archivo} target="_blank" rel="noreferrer"><img loading="lazy" src={serverUrl + photo.ruta_archivo} alt={`Foto ${advance.accion}`} /></a>)}</div>}</div>
              </li>)}</ol> : <p className="mechanic-exec-empty">Aún no hay avances registrados.</p>}
            </section>
          </div>}
          {activeTab === 'gastos' && <div className="mechanic-exec-tab">
            <section className="mechanic-inventory-search">
              <h3>Buscar repuesto en bodega</h3>
              <label className="mechanic-inventory-input"><span aria-hidden="true">🔍</span><input type="search" value={inventoryQuery} onChange={event => setInventoryQuery(event.target.value)} placeholder="Buscar repuesto por nombre o código (ej. pastillas, filtro, neumático)" /></label>
              {inventoryQuery && <div className="mechanic-inventory-results">{inventory.filter(item => `${item.codigo_qr || ''} ${item.nombre || ''} ${item.categoria || ''}`.toLocaleLowerCase('es').includes(inventoryQuery.toLocaleLowerCase('es'))).slice(0, 8).map(item => {
                const stock = Number(item.stock_actual)
                return <article key={item.id}><div><strong>{item.nombre}</strong><small>{item.codigo_qr || `SKU-${item.id}`} · {item.ubicacion || 'Sin ubicación'}</small></div><div><span className={stock > 0 ? 'ot-stock-ok' : 'ot-stock-zero'}>{stock > 0 ? `En stock: ${stock} un.` : 'Sin stock (0)'}</span><Button type="button" variant={stock > 0 ? 'primary' : 'warning'} disabled={busy} onClick={async () => {
                  if (stock > 0) {
                    if (demoMode) setDetail(current => ({ ...current, repuestos: [...(current.repuestos || []), { id: Date.now(), id_repuesto: item.id, nombre: item.nombre, descripcion: item.nombre, cantidad: 1, estado: 'pendiente' }] }))
                    else if (await onAction(() => request('post', `/api/tareas/${task.id}/repuestos`, { id_repuesto: item.id, cantidad: 1 }), 'Repuesto vinculado a la OT.')) await refresh()
                  } else {
                    if (demoMode) setDetail(current => ({ ...current, repuestos: [...(current.repuestos || []), { id: Date.now(), id_repuesto: item.id, nombre: item.nombre, descripcion: item.nombre, cantidad: 1, estado: 'faltante' }] }))
                    else if (await onAction(() => request('post', `/api/tareas/${task.id}/repuestos`, { id_repuesto: item.id, cantidad: 1 }), 'OT pausada por falta de repuesto.')) await refresh()
                  }
                }}>{stock > 0 ? '+ Agregar' : '⏸ Solicitar y Pausar OT'}</Button></div></article>
              })}</div>}
            </section>
            <form id="mechanic-expense-form" className="mechanic-exec-expense-form" onSubmit={async event => {
              event.preventDefault()
              if (!expense.concepto.trim()) return
              const concepto = `${expense.cantidad || '1'}x ${expense.concepto.trim()} (${expense.origen})`
              if (demoMode) {
                setDetail(current => ({ ...current, expenses: [...current.expenses, { id: Date.now(), concepto, monto: expense.monto || null, fecha: today(), tipo: 'mecanico' }] }))
              } else if (await onAction(() => request('post', '/api/gastos/agregar', { id_tarea: task.id, concepto }), 'Repuesto agregado.')) await refresh()
              setExpense({ concepto: '', cantidad: '1', origen: 'Bodega', monto: '' })
            }}>
              <h3>Agregar repuesto o insumo</h3>
              <div className="mechanic-exec-expense-fields">
                <Field label="Nombre del componente" value={expense.concepto} maxLength={200} placeholder="Ej.: Filtro de aceite" onChange={event => setExpense(current => ({ ...current, concepto: event.target.value }))} required />
                <Field label="Cantidad" type="number" min="1" max="999" value={expense.cantidad} onChange={event => setExpense(current => ({ ...current, cantidad: event.target.value }))} required />
                <Field label="Origen"><select value={expense.origen} onChange={event => setExpense(current => ({ ...current, origen: event.target.value }))}><option>Bodega</option><option>Compra externa</option></select></Field>
              </div>
              <Button type="submit" className="mechanic-exec-save" disabled={busy || !expense.concepto.trim()}>+ Agregar Repuesto</Button>
            </form>
            <section className="mechanic-exec-parts">
              <h3>Repuestos utilizados</h3>
              {(detail.repuestos?.length || mechanicExpenses.length) ? <ul>{(detail.repuestos || []).map(item => <li key={item.id}><div><b>{item.codigo || item.codigo_referencia || `SKU-${item.id_repuesto || item.id}`}</b><span>{item.nombre || item.descripcion} × {item.cantidad}</span><small>{item.estado === 'retirado' ? 'Utilizado' : item.estado === 'faltante' ? 'Faltante - Pedido a compras' : 'Reservado en bodega'}</small></div>{item.estado !== 'retirado' && <button type="button" aria-label={`Quitar ${item.nombre || item.descripcion}`} onClick={async () => { if (demoMode) setDetail(current => ({ ...current, repuestos: current.repuestos.filter(part => part.id !== item.id) })); else if (await onAction(() => request('delete', `/api/tarea-repuestos/${item.id}`), 'Repuesto quitado de la OT.')) await refresh() }}>✕</button>}</li>)}{!detail.repuestos?.length && mechanicExpenses.map(item => <li key={item.id}><span>{item.concepto}</span></li>)}</ul> : <p className="mechanic-exec-empty">Ningún repuesto registrado.</p>}
            </section>
          </div>}
          {activeTab === 'checklist' && <div className="mechanic-exec-tab mechanic-exec-checklist">
            <TaskChecklist task={task} editable onAction={onAction} onChange={onChecklistChange} onProgress={onChecklistProgress} showProgress inline />
          </div>}
        </>}
      </div>
      <footer className="mechanic-exec-footer shrink-0 p-4 border-t border-zinc-800 bg-[#141417]">
        <Button className="mechanic-exec-finish" disabled={busy || (!detail?.avances.length && checklistProgress.ready < checklistProgress.total)} onClick={finishTask}>✓ Finalizar y Enviar a Revisión</Button>
      </footer>
    </div> : reviewModal ? <div className="ot-review-modal flex flex-col max-h-[90vh] w-full max-w-2xl bg-[#18181B] border border-zinc-800 rounded-2xl overflow-hidden">
      <header className="ot-review-header shrink-0 p-5 border-b border-zinc-800">
        <div className="ot-review-title-row">
          <div className="ot-review-identity"><strong>OT-{String(task.id).padStart(4, '0')}</strong><span>{task.patente_camion}{task.numero ? ` • Unidad ${task.numero}` : ''}</span></div>
          <div className="ot-review-title-actions"><Status value={task.estado} /><button type="button" className="ot-review-close" onClick={onClose} aria-label="Cerrar detalle">✕</button></div>
        </div>
        <div className="ot-review-meta">
          <span>Entrega: {date(task.fecha_limite)}</span>
          <span>Prioridad: {task.prioridad || 'Media'}</span>
          <span>Creada: {task.ot_created_at ? dateTime(task.ot_created_at) : date(task.fecha_creacion)}</span>
          <span><strong>Falla:</strong> {task.descripcion || task.tipo_tarea}</span>
        </div>
      </header>
      <div className="ot-review-body flex-1 overflow-y-auto p-5 space-y-4">
        {task.nota_rechazo && task.estado !== 'Aprobada' && <div className="rejection-notice" role="note"><strong>Observación encargada</strong><p>{task.nota_rechazo}</p></div>}
        {task.estado === 'Pendiente'
          ? <>
              <section className="ot-review-block"><h3>Estado inicial</h3><p className="ot-review-pending">⏳ Checklist preventivo pendiente (0/22 ítems)</p></section>
              <section className="ot-review-block"><h3>Repuestos sugeridos / solicitados</h3><p className="ot-review-subtle">{detail?.repuestos?.length ? detail.repuestos.map(item => `${item.cantidad}x ${item.nombre || item.descripcion}`).join(' · ') : 'Ninguno asignado aún'}</p></section>
            </>
          : <>
              <section className="ot-review-block">
                <h3>Trabajo realizado e inspección</h3>
                <p>{task.observaciones?.trim() || detail?.avances?.find?.(advance => advance.nota)?.nota || 'Sin observaciones técnicas adicionales'}</p>
                {checklistProgress.ready === checklistProgress.total
                  ? <p className="ot-review-check">✓ Checklist completado ({checklistProgress.total}/{checklistProgress.total} ítems OK)</p>
                  : <p className="ot-review-progress">Checklist: {checklistProgress.ready}/{checklistProgress.total} ítems revisados</p>}
              </section>
              <section className="ot-review-block">
                <h3>Evidencia fotográfica</h3>
                {repairEvidence.length ? <div className="ot-review-photo-grid grid-cols-3 gap-2">{repairEvidence.map(item => item.demoFileName
                  ? <span key={item.id} className="ot-review-photo">{item.demoFileName}</span>
                  : <a key={item.id} href={serverUrl + item.ruta_archivo} target="_blank" rel="noreferrer"><img loading="lazy" decoding="async" src={serverUrl + item.ruta_archivo} alt={`Evidencia de reparación: ${task.tipo_tarea}`} /></a>)}</div>
                  : <p className="ot-review-subtle">📷 Evidencia fotográfica: El mecánico no adjuntó fotos.</p>}
              </section>
              <section className="ot-review-block">
                <h3>Repuestos e insumos utilizados</h3>
                {mechanicExpenses.length
                  ? <ul className="ot-review-parts">{mechanicExpenses.map(item => <li key={item.id}>{item.concepto}</li>)}</ul>
                  : <p className="ot-review-subtle">🔧 Repuestos utilizados: Ninguno registrado.</p>}
              </section>
            </>}
        {task.estado === 'Aprobada' && <p className="ot-review-approved">Validado por Encargado · {task.fecha_completada ? date(task.fecha_completada) : 'Fecha no disponible'}</p>}
      </div>
      <footer className="ot-review-footer shrink-0 p-4 border-t border-zinc-800 bg-[#141417]">
        {manages && task.estado === 'Completada'
          ? !rejectionNote
            ? <div className="ot-review-review-actions">
                <Button variant="danger" onClick={() => setRejectionNote('__SHOW_REJECTION__')}>↩ Devolver a Mecánico</Button>
                <Button variant="success" onClick={async () => {
                  if (await onAction(() => request('post', `/api/tareas/revisar/${task.id}`, { decision: 'aprobar' }), 'OT aprobada y cerrada.')) onClose()
                }}>✓ Aprobar y Cerrar OT</Button>
              </div>
            : <form className="ot-review-rejection" onSubmit={async event => {
                event.preventDefault()
                const note = rejectionNote === '__SHOW_REJECTION__' ? '' : rejectionNote
                if (await onAction(() => request('post', `/api/tareas/revisar/${task.id}`, { decision: 'rechazar', nota: note }), 'OT devuelta al mecánico.')) onClose()
              }}>
                <Field label="Qué le falta al mecánico" as="textarea" rows={2} maxLength={2000} value={rejectionNote === '__SHOW_REJECTION__' ? '' : rejectionNote} placeholder="Ej.: Falta foto del montaje final" onChange={event => setRejectionNote(event.target.value)} required />
                <div className="ot-review-review-actions"><Button variant="secondary" type="button" onClick={() => setRejectionNote('')}>Cancelar</Button><Button type="submit" variant="danger" disabled={busy || !(rejectionNote === '__SHOW_REJECTION__' ? '' : rejectionNote).trim()}>Devolver a Mecánico</Button></div>
              </form>
          : <>
              {mechanic && task.estado === 'Pendiente' && <p className="ot-review-state">Checklist pendiente · 0/22 ítems</p>}
              {mechanic && task.estado === 'Pendiente' && <Button className="ot-review-close-full" variant="success" disabled={busy} onClick={async () => {
                if (demoMode) { onStartExecution?.(task, true); return }
                if (await onAction(() => request('put', `/api/tareas/estado/${task.id}`, { estado: 'En_Trabajo' }), 'Trabajo iniciado.')) onStartExecution?.(task, true)
              }}>▶ Iniciar Trabajo</Button>}
              {mechanic && task.estado === 'Completada' && <p className="ot-review-state">Esperando validación del encargado</p>}
              {task.estado === 'Aprobada' && <p className="ot-review-state">Aprobada el {task.fecha_completada ? date(task.fecha_completada) : 'Fecha no disponible'}</p>}
              {!(mechanic && task.estado === 'Pendiente') && <Button className="ot-review-close-full" variant="secondary" onClick={onClose}>Cerrar</Button>}
            </>}
      </footer>
    </div> : 
    <div className="modal-content">
    {mechanic ? <header className="mechanic-detail-header">
        <div className="mechanic-detail-header-first">
          <span className="mechanic-detail-ot-badge">OT-{String(task.id).padStart(4, '0')}</span>
          <strong className="mechanic-detail-vehicle">{task.patente_camion}{task.numero ? ` · Unidad ${task.numero}` : ''}</strong>
          <Button variant="secondary" onClick={onClose} aria-label="Cerrar detalle">×</Button>
        </div>
        <div className="mechanic-detail-failure">
          <span>Falla reportada:</span>
          <p>{task.descripcion || task.tipo_tarea}</p>
        </div>
        <div className="mechanic-detail-header-meta">
          <div className="mechanic-detail-context-tags">
            <span>Entrega: {date(task.fecha_limite)}</span>
            {task.prioridad && <span className={`mechanic-detail-priority priority-${String(task.prioridad).toLowerCase()}`}>Prioridad: {task.prioridad}</span>}
          </div>
        {mechanicWorkflow && <button type="button" className={`mechanic-pause-button mechanic-state-${pauseReason || 'en_trabajo'}`} onClick={() => setPauseModalOpen(true)}>⏸ Pausar por falta de repuesto</button>}
        {!mechanicWorkflow && <Status value={task.estado} />}
        </div>
      </header> : <>
        <div className="section-heading"><h2>{task.tipo_tarea}</h2><Button variant="secondary" onClick={onClose} aria-label="Cerrar detalle">×</Button></div>
        <p className="detail-meta">{task.patente_camion}{task.numero ? ` · Unidad ${task.numero}` : ''} · OT-{String(task.id).padStart(4, '0')} · Límite: {date(task.fecha_limite)}</p>
        {task.fecha_inicio && <p className="detail-meta">Inicio: {dateTime(task.fecha_inicio)}</p>}
        {task.ot_created_at && <p className="detail-meta">Creada: {dateTime(task.ot_created_at)}</p>}
        {task.mecanicos && <p className="detail-meta">Mecánico(s): {task.mecanicos}</p>}
        {task.prioridad && <p className="detail-meta">Prioridad: {task.prioridad}</p>}
        <Status value={task.estado} />
      </>}
      {!mechanic && task.descripcion && <p className="detail-description">{task.descripcion}</p>}
      {task.estado === 'Esperando_Repuesto' && <div className="waiting-parts-detail" role="status"><strong>OT detenida por falta de repuesto</strong><p>{task.motivo_pausa_detalle || 'Componente no informado'}{task.pausa_urgente ? ' · URGENTE' : ''}</p></div>}
      {task.nota_rechazo && task.estado !== 'Aprobada' && <div className="rejection-notice" role="note"><strong>Corrección solicitada por el encargado</strong><p>{task.nota_rechazo}</p><small>{task.fecha_rechazo ? `${dateTime(task.fecha_rechazo)} · ` : ''}Rechazo n.º {task.veces_rechazada || 1}</small></div>}
      {!mechanicWorkflow && task.observaciones && <p className="detail-meta"><strong>Observaciones registradas:</strong> {task.observaciones}</p>}
      {task.estado === 'Aprobada' && detail?.eventos?.length > 0 && <section className="detail-section ot-approved-summary">
        <h3>Resumen y validación</h3>
        <ol className="ot-event-timeline">{detail.eventos.map(evento => <li key={evento.id || `${evento.tipo}-${evento.created_at}`}><strong>{evento.detalle}</strong><time>{dateTime(evento.created_at)}</time></li>)}</ol>
      </section>}
      {!mechanicWorkflow && manages && !demoMode && <section className="detail-section mechanic-checklist-review-section">
        <h3>Checklist de cierre del mecánico</h3>
        <TaskChecklist task={task} editable={false} onAction={onAction} office showAllItems />
      </section>}
      {!mechanicWorkflow && manages && !demoMode && <section className="detail-section mechanic-advance-review-section">
        <h3>Avances y observaciones del mecánico</h3>
        {detail?.avances.length ? <ol className="mechanic-advance-review-list">{detail.avances.map(advance => <li key={advance.id}>
          <header><strong>{advance.accion}</strong><time>{dateTime(advance.created_at)}</time></header>
          <p className="mechanic-advance-by">Mecánico: {advance.mecanico}</p>
          <p>{advance.nota}</p>
          {advance.fotos?.length > 0 && <div className="mechanic-advance-photos">{advance.fotos.map(photo => <a key={photo.id} href={serverUrl + photo.ruta_archivo} target="_blank" rel="noreferrer"><img loading="lazy" src={serverUrl + photo.ruta_archivo} alt={`Foto del avance ${advance.accion}`} /></a>)}</div>}
        </li>)}</ol> : <Empty>No hay avances ni observaciones registradas por el mecánico.</Empty>}
      </section>}
      {mechanic && !mechanicWorkflow && <section id={`mechanic-checklist-${task.id}`} className="detail-section mechanic-checklist-section">
        <h3>Checklist y observaciones</h3>
        {!demoMode && <TaskChecklist task={task} editable={task.estado === 'En_Trabajo'} onAction={onAction} onChange={onChecklistChange} />}
        {task.estado === 'En_Trabajo' && <Field label="Observaciones / repuestos utilizados" as="textarea" rows={3} maxLength={2000} value={observations} placeholder="Ej.: cambio de filtro de aceite y prueba de fugas." onChange={event => setObservations(event.target.value)} />}
      </section>}
      {mechanicWorkflow && <>
        {notice && <div role={notice.error ? 'alert' : 'status'} className={`notice notice-${notice.error ? 'error' : 'success'}`}>{notice.message}</div>}
        {busy && <p role="status" className="detail-meta">Procesando…</p>}
        {error && <div role="alert" className="notice notice-error"><span>{error}</span><Button variant="secondary" onClick={refresh}>Reintentar</Button></div>}
        {!detail ? <p role="status" className="loading-state">Cargando detalle…</p> : <fieldset disabled={busy} className="mechanic-workspace">
          <nav className="mechanic-workspace-tabs" aria-label="Secciones de la orden">
            <button type="button" className={activeTab === 'avances' ? 'is-active' : ''} aria-current={activeTab === 'avances' ? 'page' : undefined} onClick={() => setActiveTab('avances')}>Avances <span>{detail.avances.length}</span></button>
            <button type="button" className={activeTab === 'gastos' ? 'is-active' : ''} aria-current={activeTab === 'gastos' ? 'page' : undefined} onClick={() => setActiveTab('gastos')}>Repuestos y Gastos <span>{mechanicExpenses.length}</span></button>
            <button type="button" className={activeTab === 'checklist' ? 'is-active' : ''} aria-current={activeTab === 'checklist' ? 'page' : undefined} onClick={() => setActiveTab('checklist')}>Checklist Cierre ({checklistProgress.ready}/{checklistProgress.total})</button>
          </nav>

          {activeTab === 'avances' && <div className="mechanic-tab-panel mechanic-advances-panel">
            <form id="mechanic-advance-form" className="mechanic-advance-form" onSubmit={saveAdvance}>
              <h3>Nuevo Avance</h3>
              <div className="mechanic-advance-actions" role="group" aria-label="Tipo de avance">
                {['Diagnóstico', 'Desarme', 'Reparación', 'Prueba'].map(action => <button key={action} type="button" disabled={Boolean(pendingAdvanceId)} className={advanceAction === action ? 'is-selected' : ''} aria-pressed={advanceAction === action} onClick={() => setAdvanceAction(action)}>{action}</button>)}
              </div>
              <Field label="Nota del avance" as="textarea" rows={3} maxLength={1000} value={advanceNote} placeholder="Describe el avance realizado..." onChange={event => setAdvanceNote(event.target.value)} disabled={Boolean(pendingAdvanceId)} />
              {pendingAdvanceId && <p className="detail-meta" role="status">El avance quedó guardado. Vuelve a adjuntar la foto para completar el registro.</p>}
              <label className="mechanic-advance-photo">
                <span>📷 Adjuntar Foto</span>
                <input key={advanceFile?.name || 'advance-photo'} type="file" accept="image/*" capture="environment" onChange={event => setAdvanceFile(event.target.files[0] || null)} />
              </label>
              {advanceFile && <div className="mechanic-advance-preview"><img src={photoPreview} alt={`Vista previa de ${advanceFile.name}`} /><span>{advanceFile.name}</span><button type="button" aria-label="Quitar foto seleccionada" onClick={() => setAdvanceFile(null)}>×</button></div>}
            </form>

            <section className="mechanic-advance-history">
              <h3>Historial de avances</h3>
              {detail.avances.length ? <ol>{detail.avances.map(advance => <li key={advance.id}>
                <span className="mechanic-timeline-dot" aria-hidden="true" />
                <article>
                  <header><strong>{advance.accion}</strong><time>{dateTime(advance.created_at)}</time></header>
                  <p className="mechanic-advance-by">{advance.mecanico}</p>
                  <p>{advance.nota}</p>
                  {advance.fotos?.length > 0 && <div className="mechanic-advance-photos">{advance.fotos.map(photo => photo.demoFileName
                    ? <span key={photo.id}>{photo.demoFileName}</span>
                    : <a key={photo.id} href={serverUrl + photo.ruta_archivo} target="_blank" rel="noreferrer"><img loading="lazy" src={serverUrl + photo.ruta_archivo} alt="Foto adjunta al avance" /></a>)}</div>}
                </article>
              </li>)}</ol> : <p className="mechanic-step-empty">Aún no hay avances registrados en esta OT.</p>}
            </section>
          </div>}

          {activeTab === 'gastos' && <section className="mechanic-tab-panel mechanic-expenses-step">
            <div className="mechanic-tab-heading"><h3>Repuestos y Gastos</h3><p>Registra repuestos o insumos utilizados durante el trabajo.</p></div>
            {mechanicExpenses.length ? <div className="mechanic-expense-list">{mechanicExpenses.map(item => <article key={item.id} className="mechanic-expense-card"><div><strong>{item.concepto}</strong><small>{date(item.fecha)}</small></div><b>{item.monto == null ? 'Monto pendiente' : money(item.monto)}</b></article>)}</div> : <p className="mechanic-step-empty">Sin gastos extra registrados.</p>}
            {expenseReceipts.length > 0 && <div className="mechanic-receipt-list"><strong>Boletas adjuntas</strong>{expenseReceipts.map(item => <a key={item.id} href={serverUrl + item.ruta_archivo} target="_blank" rel="noreferrer">Ver boleta ↗</a>)}</div>}
            <form id="mechanic-expense-form" className="mechanic-expense-form" onSubmit={async event => {
              event.preventDefault()
              if (!expense.concepto.trim() || !expense.monto || !expenseFile) return
              if (demoMode) {
                setDetail(current => ({
                  ...current,
                  expenses: [...current.expenses, { id: Date.now(), concepto: expense.concepto, monto: expense.monto, fecha: today(), tipo: 'mecanico' }],
                  evidence: [...current.evidence, { id: Date.now() + 1, tipo: 'boleta', demoFileName: expenseFile.name }],
                }))
                setExpense({ concepto: '', monto: '' }); setExpenseFile(null); setFileKey(value => value + 1)
              } else {
                const body = new FormData()
                body.append('concepto', expense.concepto)
                body.append('monto', expense.monto)
                body.append('boleta', expenseFile)
                if (await onAction(() => request('post', `/api/gastos/registrar-con-boleta/${task.id}`, body, { timeout: 120000 }), 'Gasto y boleta registrados.')) { setExpense({ concepto: '', monto: '' }); setExpenseFile(null); setFileKey(value => value + 1); await refresh() }
              }
            }}>
              <Field label="Repuesto o insumo" value={expense.concepto} maxLength={200} placeholder="Ej.: filtro de aceite" onChange={event => setExpense({ ...expense, concepto: event.target.value })} required />
              <Field label="Monto (CLP)" type="number" min="1" step="1" inputMode="decimal" value={expense.monto} placeholder="Ej.: 18500" onChange={event => setExpense({ ...expense, monto: event.target.value })} required />
              <label className="mechanic-receipt-picker"><span>📎 Foto de boleta</span><input key={`receipt-${fileKey}`} type="file" accept="image/*" capture="environment" required onChange={event => setExpenseFile(event.target.files[0] || null)} />{expenseFile && <small>{expenseFile.name}</small>}</label>
            </form>
          </section>}

          <section className="mechanic-tab-panel mechanic-checklist-step" hidden={activeTab !== 'checklist'}>
            {!demoMode
              ? <TaskChecklist task={task} editable onAction={onAction} onChange={onChecklistChange} onProgress={onChecklistProgress} showProgress inline />
              : <p className="mechanic-step-empty">Checklist disponible en la orden de demostración.</p>}
            {task.observaciones && <p className="detail-meta"><strong>Observaciones guardadas:</strong> {task.observaciones}</p>}
            <Field label="Observaciones / repuestos utilizados" as="textarea" rows={3} maxLength={2000} value={observations} placeholder="Ej.: cambio de filtro de aceite y prueba de fugas." onChange={event => setObservations(event.target.value)} />
          </section>
        </fieldset>}
      </>}
      {!mechanicWorkflow && <>
      {notice && <div role={notice.error ? 'alert' : 'status'} className={`notice notice-${notice.error ? 'error' : 'success'}`}>{notice.message}</div>}
      {busy && <p role="status" className="detail-meta">Procesando…</p>}
      {error ? <div role="alert" className="notice notice-error"><span>{error}</span><Button variant="secondary" onClick={refresh}>Reintentar</Button></div> : !detail ? <p role="status" className="loading-state">Cargando detalle…</p> : <fieldset disabled={busy} className="detail-fields">
        <section id={`mechanic-evidence-${task.id}`} className="detail-section repair-evidence-section">
          <h3>Evidencia de la reparación</h3>
          <p className="detail-meta">Fotografías del trabajo realizado por el mecánico.</p>
          {repairEvidence.length ? <div className="evidence-grid">{repairEvidence.map(item => item.demoFileName
            ? <p key={item.id} className="detail-meta">Foto de demostración seleccionada: {item.demoFileName}</p>
            : <a key={item.id} href={serverUrl + item.ruta_archivo} target="_blank" rel="noreferrer"><img loading="lazy" decoding="async" src={serverUrl + item.ruta_archivo} alt={`Evidencia de reparación: ${task.tipo_tarea}`} /></a>)}</div> : <Empty>No hay fotos de reparación registradas.</Empty>}
          {mechanic && task.estado === 'En_Trabajo' && <form className="upload-form" onSubmit={async event => {
            event.preventDefault()
            if (demoMode) {
              if (!file) return
              setDetail(current => ({ ...current, evidence: [...current.evidence, { id: Date.now(), tipo: 'foto', demoFileName: file.name }] }))
              setFile(null); setFileKey(value => value + 1)
            } else {
              const body = new FormData(); body.append('foto', file)
              if (await onAction(() => request('post', `/api/evidencia/subir/${task.id}`, body, { timeout: 120000 }), 'Foto de reparación subida correctamente.')) { setFile(null); setFileKey(value => value + 1); await refresh() }
            }
          }}>
            <Field key={`repair-${fileKey}`} label="Tomar foto de evidencia" type="file" accept="image/*" capture="environment" required onChange={event => setFile(event.target.files[0] || null)} />
            <Button type="submit" className="mechanic-task-action mechanic-start-action" disabled={!file}>Adjuntar foto</Button>
          </form>}
        </section>

        {!demoMode && <section id={`mechanic-expenses-${task.id}`} className="detail-section mechanic-expense-section">
          <h3>Conceptos registrados por mecánico</h3>
          {mechanicExpenses.length ? <Table label="Conceptos del mecánico" headings={['Concepto', 'Fecha', ...(mechanic ? [] : ['Monto'])]}>{mechanicExpenses.map(item => <tr key={item.id}><td>{item.concepto}</td><td>{date(item.fecha)}</td>{!mechanic && <td>{amountCell(item)}</td>}</tr>)}</Table> : <Empty>No hay conceptos registrados.</Empty>}
          {mechanic && task.estado === 'En_Trabajo' && <form className="expense-form" onSubmit={async event => {
            event.preventDefault()
            if (!expense.concepto.trim()) return
            if (demoMode) {
              setDetail(current => ({ ...current, expenses: [...current.expenses, { id: Date.now(), concepto: expense.concepto, fecha: today(), tipo: 'mecanico' }] }))
              setExpense({ concepto: '' })
            } else if (await onAction(() => request('post', '/api/gastos/agregar', { concepto: expense.concepto, id_tarea: task.id }), 'Concepto registrado.')) { setExpense({ concepto: '' }); await refresh() }
          }}>
            <Field label="Concepto (qué se compró)" value={expense.concepto} onChange={event => setExpense({ concepto: event.target.value })} required />
            <Button type="submit">Agregar concepto</Button>
          </form>}
        </section>}

        {!demoMode && <section className="detail-section invoice-section">
          <h3>Boletas y facturas</h3>
          <p className="detail-meta">Documentos de cobro y montos extraídos automáticamente. Se muestran separados de las fotos de reparación.</p>
          {invoices.length ? <div className="document-grid">{invoices.map((item, index) => <a className="document-link" key={item.id} href={serverUrl + item.ruta_archivo} target="_blank" rel="noreferrer">Ver boleta o factura {index + 1} ↗</a>)}</div> : <Empty>No hay boletas o facturas subidas aún.</Empty>}
          {manages && task.estado === 'Completada' && <form className="upload-form" onSubmit={async event => {
            event.preventDefault()
            const body = new FormData(); for (const selected of files) body.append('factura', selected)
            if (await onAction(() => request('post', `/api/evidencia/factura/${task.id}`, body, { timeout: 120000 }), result => result?.mensaje || 'Boleta(s) o factura(s) subida(s) correctamente.')) { setFiles([]); setFileKey(value => value + 1); await refresh() }
          }}>
            <Field key={`invoice-camera-${fileKey}`} label="Tomar foto de boleta o factura" type="file" accept="image/*" capture="environment" onChange={event => setFiles(Array.from(event.target.files))} />
            <Field key={`invoice-files-${fileKey}`} label="Elegir imágenes o PDF" type="file" accept="image/png,image/jpeg,image/gif,image/webp,application/pdf" multiple onChange={event => setFiles(Array.from(event.target.files))} />
            {files.length > 0 && <p className="detail-meta">{files.length} archivo(s) seleccionado(s)</p>}
            <Button type="submit" disabled={!files.length}>Subir {files.length > 1 ? `${files.length} documentos` : 'documento'}</Button>
          </form>}
          <h4>Gastos de boletas y facturas</h4>
          {invoiceExpenses.length ? <Table label="Gastos de boletas" headings={['Concepto', 'Fecha', 'Monto']}>
            {invoiceExpenses.map(item => <tr key={item.id}><td>{item.concepto}</td><td>{date(item.fecha)}</td><td>{amountCell(item)}</td></tr>)}
          </Table> : <Empty>No hay montos detectados en boletas o facturas.</Empty>}
          {manages && <form className="manual-expense-form" onSubmit={async event => {
            event.preventDefault()
            if (await onAction(() => request('post', '/api/gastos/manual', { id_tarea: task.id, ...manual }), 'Gasto agregado.')) { setManual({ concepto: '', monto: '', fecha: today() }); await refresh() }
          }}>
            <p className="detail-meta">¿La IA no detectó un monto? Agrégalo manualmente.</p>
            <Field label="Concepto" value={manual.concepto} maxLength={200} placeholder="Ej.: Factura repuestos 1234" onChange={event => setManual({ ...manual, concepto: event.target.value })} required />
            <Field label="Monto (CLP)" type="number" min="1" step="1" inputMode="numeric" value={manual.monto} onChange={event => setManual({ ...manual, monto: event.target.value })} required />
            <Field label="Fecha" type="date" max={today()} value={manual.fecha} onChange={event => setManual({ ...manual, fecha: event.target.value })} required />
            <Button type="submit">Agregar gasto</Button>
          </form>}
          <p className="expense-total">Total de la tarea <strong>{money(taskTotal)}</strong></p>
        </section>}

        {manages && task.estado === 'Completada' && <section className="detail-section task-review-section">
          <h3>Revisión del encargado</h3>
          <p className="detail-meta">Aprueba el trabajo para cerrar la tarea o explica qué debe corregir el mecánico.</p>
          <Button variant="success" onClick={async () => {
            if (await onAction(() => request('post', `/api/tareas/revisar/${task.id}`, { decision: 'aprobar' }), 'Tarea aprobada.')) onClose()
          }}>Aprobar tarea</Button>
          <form className="rejection-form" onSubmit={async event => {
            event.preventDefault()
            if (await onAction(() => request('post', `/api/tareas/revisar/${task.id}`, { decision: 'rechazar', nota: rejectionNote }), 'Tarea devuelta al mecánico.')) onClose()
          }}>
            <Field label="Motivo del rechazo" as="textarea" rows={4} maxLength={2000} value={rejectionNote} placeholder="Describe claramente qué debe corregirse antes de volver a enviar la tarea." onChange={event => setRejectionNote(event.target.value)} required />
            <Button type="submit" variant="danger" disabled={!rejectionNote.trim()}>Rechazar y devolver</Button>
          </form>
        </section>}
      </fieldset>}
      </>}
    </div>}
  </Modal>
  {pauseModalOpen && <Modal title="Pausar OT por falta de repuesto" className="mechanic-pause-dialog" onClose={() => setPauseModalOpen(false)}>
    <form className="modal-content mechanic-pause-form" onSubmit={event => { event.preventDefault(); if (missingPart.trim()) changePause('repuesto', missingPart.trim(), missingUrgent) }}>
      <h2>Pausar por falta de componentes o insumos</h2>
      <p className="mechanic-pause-task-context"><strong>{task.tipo_tarea}</strong><span>{task.patente_camion}{task.numero ? ` • Unidad ${task.numero}` : ''}</span></p>
      <p className="detail-meta">La OT quedará detenida por falta de componentes o insumos y el encargado recibirá una alerta prioritaria.</p>
      <Field label="Componente, repuesto o insumo faltante" as="textarea" rows={3} maxLength={1000} value={missingPart} placeholder="Ej.: Juego de pastillas eje delantero" onChange={event => setMissingPart(event.target.value)} required />
      <label className="mechanic-pause-urgent"><input type="checkbox" checked={missingUrgent} onChange={event => setMissingUrgent(event.target.checked)} /><span>Marcar como urgente</span></label>
      <div className="actions">
        <Button variant="secondary" type="button" onClick={() => setPauseModalOpen(false)}>Cancelar</Button>
        <Button variant="warning" type="submit" disabled={busy || !missingPart.trim()}>Pausar por falta de insumos</Button>
      </div>
    </form>
  </Modal>}
  {confirmFinish && <Modal title={`Confirmar cierre OT-${String(task.id).padStart(4, '0')}`} className="mechanic-finish-confirm-dialog" onClose={() => setConfirmFinish(false)}>
    <div className="modal-content">
      <h2>¿Finalizar trabajo?</h2>
      <p>La OT-{String(task.id).padStart(4, '0')} se enviará a revisión. Confirma que el trabajo y sus avances están registrados.</p>
      {notice?.error && <div role="alert" className="notice notice-error">{notice.message}</div>}
      <div className="actions">
        <Button variant="secondary" disabled={busy} onClick={() => setConfirmFinish(false)}>Seguir trabajando</Button>
        <Button variant="success" disabled={busy} onClick={confirmFinishTask}>Confirmar y finalizar</Button>
      </div>
    </div>
  </Modal>}
  </>
}
