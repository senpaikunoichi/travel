import { useCallback, useEffect, useState } from 'react'
import { request, download } from '../api'
import { date, dateTime } from '../format'
import { Button, Empty, Field, Section } from './UI'
import { countChecklistFailuresNeedingDetails, countChecklistReady, isChecklistItemReady } from './checklistProgress'

// La plantilla (ítems de la hoja «Check List - Mantenimiento») viene del servidor y se pide una sola vez.
let templatePromise = null
const loadTemplate = () => (templatePromise ||= request('get', '/api/checklist/plantilla').then(r => r.plantilla).catch(e => { templatePromise = null; throw e }))
const nameOf = (template, code) => template?.flatMap(g => g.items).find(i => i.codigo === code)?.nombre || code
const pdf = (onAction, query, name) => onAction(() => download(`/api/checklists/pdf?${query}`, name), 'Checklist descargado.')

// Ítems con falla u observación, para los resúmenes.
function Issues({ template, checklist }) {
  const list = checklist.items.filter(i => i.estado === 'falla' || i.obs)
  if (!list.length && !checklist.observaciones) return <p className="detail-meta check-ok">✓ Todos los ítems bien, sin observaciones.</p>
  return <ul className="check-issues">
    {list.map(i => <li key={i.codigo} className={i.estado === 'falla' ? 'is-fault' : ''}><strong>{i.codigo} {nameOf(template, i.codigo)}</strong>{i.estado === 'falla' ? ' · Falla' : ''}{i.obs ? `: ${i.obs}` : ''}</li>)}
    {checklist.observaciones && <li><strong>Obs.:</strong> {checklist.observaciones}</li>}
  </ul>
}

// Checklist de salida de una OT: el mecánico lo llena al terminar; la oficina lo ve y lo descarga.
export function TaskChecklist({ task, editable, onAction, onChange, onProgress, onEditingChange, showProgress = true, startLabel = 'Llenar checklist', savedLabel = 'Editar checklist', office = false, inline = false, showAllItems = false }) {
  const [template, setTemplate] = useState(null)
  const [saved, setSaved] = useState(undefined)
  const [form, setForm] = useState(null)
  const [activeGroup, setActiveGroup] = useState(0)
  const [scrollTargetCode, setScrollTargetCode] = useState('')
  const [autoFocusCode, setAutoFocusCode] = useState('')
  const [faultPhotos, setFaultPhotos] = useState({})
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState('')
  const load = useCallback(() => Promise.all([loadTemplate(), request('get', `/api/tareas/${task.id}/checklist`)])
    .then(([t, r]) => {
      setTemplate(t); setSaved(r.checklist); onChange?.(r.checklist); setError('')
      if (inline) {
        const items = Object.fromEntries(t.flatMap(g => g.items).map(i => [i.codigo, r.checklist?.items.find(s => s.codigo === i.codigo) || { estado: '', obs: '' }]))
        setForm({ items, observaciones: r.checklist?.observaciones || '' })
        setDirty(false)
        onEditingChange?.(false)
      }
    })
    .catch(() => setError('No pudimos cargar el checklist.')), [inline, onChange, onEditingChange, task.id])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (!template || saved === undefined) return
    const items = form ? Object.values(form.items) : saved?.items || []
    onProgress?.({ ready: countChecklistReady(items), total: template.reduce((sum, group) => sum + group.items.length, 0), saved: Boolean(saved) && !dirty })
  }, [dirty, form, onProgress, saved, template])
  useEffect(() => {
    if (!scrollTargetCode) return
    const target = document.getElementById(`checklist-item-${task.id}-${scrollTargetCode}`)
    if (!target) return
    target.scrollIntoView({ behavior: 'smooth', block: 'center' })
    document.getElementById(`checklist-explanation-${task.id}-${scrollTargetCode}`)?.focus({ preventScroll: true })
    requestAnimationFrame(() => setScrollTargetCode(''))
  }, [activeGroup, scrollTargetCode, task.id])
  if (error) return <div role="alert" className="notice notice-error"><span>{error}</span><Button variant="secondary" onClick={load}>Reintentar</Button></div>
  if (!template || saved === undefined) return <p role="status" className="loading-state">Cargando checklist…</p>

  const start = () => {
    const items = Object.fromEntries(template.flatMap(g => g.items).map(i => [i.codigo, saved?.items.find(s => s.codigo === i.codigo) || { estado: '', obs: '' }]))
    const firstIncomplete = template.findIndex(group => group.items.some(({ codigo }) => !isChecklistItemReady(items[codigo])))
    setActiveGroup(firstIncomplete < 0 ? 0 : firstIncomplete)
    setForm({ items, observaciones: saved?.observaciones || '' })
    setDirty(false)
    onEditingChange?.(true)
  }
  const cancel = () => { setForm(null); onEditingChange?.(false) }
  const total = form ? Object.keys(form.items).length : 0
  const items = form ? Object.values(form.items) : []
  const readyCount = countChecklistReady(items)
  const pending = total - readyCount
  const failuresNeedingDetails = countChecklistFailuresNeedingDetails(items)
  const jumpToFirstFailure = () => {
    const firstFailure = template.flatMap((group, groupIndex) => group.items.map(item => ({ ...item, groupIndex })))
      .find(({ codigo }) => form.items[codigo].estado === 'falla' && !String(form.items[codigo].obs || '').trim())
    if (!firstFailure) return
    setActiveGroup(firstFailure.groupIndex)
    setScrollTargetCode(firstFailure.codigo)
    setAutoFocusCode(firstFailure.codigo)
  }
  const attachFaultPhoto = async (event, code) => {
    const photo = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!photo) return
    const body = new FormData()
    body.append('foto', photo)
    if (await onAction(() => request('post', `/api/evidencia/subir/${task.id}`, body, { timeout: 120000 }), `Foto del punto ${code} adjuntada a la evidencia de la OT.`)) {
      setFaultPhotos(current => ({ ...current, [code]: photo.name }))
    }
  }
  const save = async event => {
    event.preventDefault()
    const items = Object.entries(form.items).map(([codigo, i]) => ({ codigo, estado: i.estado, obs: i.obs }))
    if (await onAction(() => request('put', `/api/tareas/${task.id}/checklist`, { items, observaciones: form.observaciones }), r => r.mensaje)) {
      if (!inline) { setForm(null); onEditingChange?.(false) }
      await load()
    }
  }

  const set = (code, change) => {
    setForm(f => ({ ...f, items: { ...f.items, [code]: { ...f.items[code], ...change } } }))
    setDirty(true)
    onEditingChange?.(true)
  }
  const changeGeneral = value => {
    setForm(current => ({ ...current, observaciones: value }))
    setDirty(true)
    onEditingChange?.(true)
  }
  if (form) return <form className="checklist-form" onSubmit={save}>
    {showProgress && <div className="checklist-progress" aria-live="polite">
      <div className="checklist-progress-heading">
        <div className="checklist-progress-summary">
          <strong>{readyCount} de {total} puntos listos</strong>
          <span className={`checklist-pending-count${pending ? '' : ' is-complete'}`}>{pending ? `${pending} pendiente${pending === 1 ? '' : 's'}` : 'Checklist completo'}</span>
        </div>
        {inline && <Button type="button" variant="secondary" className="checklist-mark-all" onClick={() => {
          setForm(f => ({ ...f, items: Object.fromEntries(Object.entries(f.items).map(([code, item]) => [code, { ...item, estado: 'ok' }])) }))
          setDirty(true)
          onEditingChange?.(true)
        }}>✓ Marcar todo OK</Button>}
      </div>
      <progress value={readyCount} max={total} aria-label={`${readyCount} de ${total} puntos listos`} />
      {inline && failuresNeedingDetails > 0 && <button type="button" className="checklist-failure-banner" onClick={jumpToFirstFailure}>
        <span>⚠️ {failuresNeedingDetails} falla{failuresNeedingDetails === 1 ? ' requiere' : 's requieren'} explicación</span>
        <strong>Ir al punto →</strong>
      </button>}
    </div>}
    <div className="checklist-folders">
    {template.map((group, index) => {
      const [number, ...titleParts] = group.titulo.split('.')
      const title = titleParts.join('.').trim()
      const groupItems = group.items.map(({ codigo }) => form.items[codigo])
      const groupReady = countChecklistReady(groupItems)
      const groupCompleted = groupReady === group.items.length
      const groupFailures = group.items.filter(({ codigo }) => form.items[codigo].estado === 'falla').length
      const groupMarked = groupItems.some(item => item.estado || String(item.obs || '').trim())
      const groupState = groupCompleted ? 'Completado' : groupMarked ? 'En progreso' : 'Pendiente'
      const groupStateClass = groupCompleted ? 'is-complete' : groupMarked ? 'is-in-progress' : 'is-pending'
      const isOpen = activeGroup === index
      return <section key={group.titulo} className={`checklist-folder${isOpen ? ' is-open' : ''}${groupCompleted ? ' is-complete' : ''}`}>
        <button type="button" className="checklist-folder-toggle" aria-expanded={isOpen} aria-controls={`checklist-folder-content-${task.id}-${index}`} onClick={() => setActiveGroup(isOpen ? -1 : index)}>
          <span className="checklist-folder-title"><strong>{number} {title}</strong><small>{groupReady}/{group.items.length} listos{groupFailures > 0 && <span className="checklist-folder-failures">{groupFailures} falla{groupFailures === 1 ? '' : 's'}</span>}</small></span>
          <span className={`checklist-folder-state ${groupStateClass}`}>{groupState}</span>
          <span className={`checklist-folder-chevron${isOpen ? ' is-open' : ''}`} aria-hidden="true">▾</span>
        </button>
        <div id={`checklist-folder-content-${task.id}-${index}`} className="checklist-folder-content" hidden={!isOpen}>{isOpen && group.items.map(({ codigo, nombre }) => { const item = form.items[codigo]; const needsExplanation = item.estado === 'falla' && !String(item.obs || '').trim(); return <div id={`checklist-item-${task.id}-${codigo}`} key={codigo} className={`checklist-row${item.estado === 'falla' ? ' is-fault' : ''}${item.estado === 'ok' ? ' is-ok' : ''}${isChecklistItemReady(item) ? ' is-ready' : ''}`}>
        <div className="checklist-item-heading">
          <span className="checklist-name"><span className="checklist-code">{codigo}</span>{nombre}</span>
          {item.estado !== 'ok' && item.estado !== 'na' && <span className={`checklist-item-status${item.estado === 'falla' ? ' status-falla' : ' status-pending'}`}>{item.estado === 'falla' ? needsExplanation ? 'Falla sin explicar' : 'Falla explicada' : 'Pendiente'}</span>}
        </div>
        <div className="chip-row" role="group" aria-label={`Estado de ${codigo} ${nombre}`}>
          <button type="button" className={`checklist-choice${item.estado === 'ok' ? ' is-selected' : ''}`} aria-pressed={item.estado === 'ok'} onClick={() => set(codigo, { estado: 'ok' })}><span aria-hidden="true">✓</span> OK</button>
          <button type="button" className={`checklist-choice checklist-choice-fault${item.estado === 'falla' ? ' is-selected' : ''}`} aria-pressed={item.estado === 'falla'} onClick={() => { set(codigo, { estado: 'falla' }); setAutoFocusCode(codigo) }}><span aria-hidden="true">!</span> Falla</button>
          <button type="button" className={`checklist-choice${item.estado === 'na' ? ' is-selected' : ''}`} aria-pressed={item.estado === 'na'} onClick={() => set(codigo, { estado: 'na', obs: '' })}>N/A</button>
        </div>
        {(item.estado === 'falla' || item.obs) && <Field id={`checklist-explanation-${task.id}-${codigo}`} label={item.estado === 'falla' ? 'Explica la falla' : 'Observación'} as="textarea" rows={2} autoFocus={autoFocusCode === codigo} value={item.obs} maxLength={300} placeholder={item.estado === 'falla' ? 'Describe la falla encontrada (obligatorio)...' : ''} onChange={e => set(codigo, { obs: e.target.value })} required={item.estado === 'falla'} />}
        {inline && item.estado === 'falla' && <label className="checklist-failure-photo">
          <span>📷 Adjuntar foto como evidencia general de la OT</span><input type="file" accept="image/*" capture="environment" aria-label={`Adjuntar foto como evidencia general de OT para el punto ${codigo}`} onChange={event => attachFaultPhoto(event, codigo)} />
          {faultPhotos[codigo] && <small>{faultPhotos[codigo]}</small>}
        </label>}
        {item.estado && item.estado !== 'falla' && item.obs === '' && <button type="button" className="text-link checklist-add-obs" onClick={() => set(codigo, { obs: ' ' })}>+ Observación</button>}
      </div> })}</div>
      </section>
    })}
    </div>
    <Field label="Observaciones generales (opcional)" as="textarea" rows={2} maxLength={2000} value={form.observaciones} placeholder="Ej.: Cremallera de dirección con fuga." onChange={e => changeGeneral(e.target.value)} />
    {pending > 0 && <p className="checklist-validation" role="status">{pending} punto{pending === 1 ? '' : 's'} por completar. Marca Bien o Falla en cada uno{failuresNeedingDetails ? ` y explica ${failuresNeedingDetails === 1 ? 'la falla pendiente' : 'las fallas pendientes'}` : ''}.</p>}
    <div className="actions"><Button type="submit" disabled={pending > 0}>Guardar checklist</Button>{!inline && <Button variant="secondary" onClick={cancel}>Cancelar</Button>}</div>
    <p className="detail-meta">Si marcas una falla o escribes una observación, al supervisor le llega un aviso.</p>
  </form>

  const okCount = saved?.items.filter(item => item.estado === 'ok').length || 0
  const failureCount = saved?.items.filter(item => item.estado === 'falla').length || 0
  const naCount = saved?.items.filter(item => item.estado === 'na').length || 0

  return <div className="checklist-summary">
    {saved ? <>
      {showAllItems ? <div className="checklist-review">
        <div className="checklist-review-header">
          <div>
            <span className="checklist-review-eyebrow">Checklist de salida</span>
            <strong>{saved.responsable || 'Mecánico responsable'}</strong>
            <small>{dateTime(saved.updated_at || saved.created_at)}</small>
          </div>
          <div className={`checklist-result ${failureCount ? 'has-failures' : 'is-good'}`}>
            <span>{failureCount ? '!' : '✓'}</span>
            <div><strong>{failureCount ? `${failureCount} observada${failureCount === 1 ? '' : 's'}` : 'Todo bien'}</strong><small>{failureCount ? 'Revisar fallas' : 'Sin fallas'}</small></div>
          </div>
        </div>
        <div className="checklist-review-stats" aria-label="Resumen del checklist">
          <div><strong>{okCount}</strong><span>OK</span></div>
          <div className="is-failure"><strong>{failureCount}</strong><span>Fallas</span></div>
          <div><strong>{naCount}</strong><span>N/A</span></div>
          <div><strong>{saved.items.length}</strong><span>Ítems</span></div>
        </div>
        {template.map(group => {
          const groupFailureCount = group.items.filter(item => saved.items.find(savedItem => savedItem.codigo === item.codigo)?.estado === 'falla').length
          const groupOkCount = group.items.filter(item => saved.items.find(savedItem => savedItem.codigo === item.codigo)?.estado === 'ok').length
          return <details key={group.titulo} className="checklist-review-group" open>
          <summary>
            <span className="checklist-group-title">{group.titulo}</span>
            <span className="checklist-group-progress">{groupOkCount}/{group.items.length} OK{groupFailureCount > 0 && <b>{groupFailureCount} falla{groupFailureCount === 1 ? '' : 's'}</b>}</span>
          </summary>
          <ul>
            {group.items.map(item => {
              const result = saved.items.find(savedItem => savedItem.codigo === item.codigo)
              const state = result?.estado
              const observation = result?.obs
              return <li key={item.codigo} className={state === 'falla' ? 'is-fault' : ''}>
                <span className="checklist-review-code">{item.codigo}</span>
                <div className="checklist-review-item">
                  <strong>{item.nombre}</strong>
                  {observation && <p><span>Observación</span>{observation}</p>}
                </div>
                <span className={`checklist-review-state state-${state || 'pendiente'}`} aria-label={`Estado: ${state === 'ok' ? 'OK' : state === 'na' ? 'N/A' : state === 'falla' ? 'Falla' : 'Sin revisar'}`}>
                  <i aria-hidden="true">{state === 'ok' ? '✓' : state === 'na' ? '—' : state === 'falla' ? '!' : '?'}</i>
                  {state === 'ok' ? 'OK' : state === 'na' ? 'N/A' : state === 'falla' ? 'Falla' : 'Sin revisar'}
                </span>
              </li>
            })}
          </ul>
        </details>
        })}
        {saved.items.filter(item => !template.flatMap(group => group.items).some(templateItem => templateItem.codigo === item.codigo)).map(item => <div className="checklist-review-extra" key={item.codigo}>
          <strong>{item.codigo} {nameOf(template, item.codigo)}</strong>
          <span>{item.estado === 'falla' ? 'Falla' : item.estado === 'ok' ? 'OK' : item.estado === 'na' ? 'N/A' : 'Sin revisar'}</span>
          {item.obs && <p>{item.obs}</p>}
        </div>)}
        {saved.observaciones && <div className="checklist-general-observation"><strong>Observaciones generales del mecánico</strong><p>{saved.observaciones}</p></div>}
      </div> : <Issues template={template} checklist={saved} />}
    </> : <p className="detail-meta">{editable ? 'Revisa los 22 puntos de la hoja antes de entregar el camión.' : 'Aún sin checklist.'}</p>}
    <div className="actions">
      {editable && <Button variant={saved ? 'success' : 'primary'} onClick={start}>{saved ? savedLabel : startLabel}</Button>}
      {office && saved && <Button variant="secondary" onClick={() => pdf(onAction, `id=${saved.id}`, `checklist_${saved.patente}_${saved.fecha}.pdf`)}>Descargar PDF</Button>}
    </div>
  </div>
}

// Historial de checklists por día (oficina), con PDF de cada uno y del día completo.
export default function Checklists({ trucks, onAction, onOpenTask, live = 0 }) {
  const [filters, setFilters] = useState({ desde: '', hasta: '', patente: '' })
  const [data, setData] = useState(null)
  const [template, setTemplate] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(() => {
    const both = filters.desde && filters.hasta
    const q = new URLSearchParams(Object.entries({ ...filters, desde: both ? filters.desde : '', hasta: both ? filters.hasta : '' }).filter(([, v]) => v)).toString()
    return Promise.all([loadTemplate(), request('get', `/api/checklists${q ? `?${q}` : ''}`)])
      .then(([t, r]) => { setTemplate(t); setData(r); setError('') }).catch(() => setError('No pudimos cargar los checklists.'))
  }, [filters])
  useEffect(() => { load() }, [load, live])
  if (error) return <div role="alert" className="notice notice-error"><span>{error}</span><Button variant="secondary" onClick={load}>Reintentar</Button></div>
  if (!data) return <div className="loading-state" role="status"><span className="spinner" />Cargando checklists…</div>
  const days = [...new Set(data.checklists.map(c => c.fecha))]
  return <Section id="checklists" title="Checklists de salida de taller">
    <p className="section-description">Cada OT terminada lleva su checklist (la hoja «Check List - Mantenimiento»), y también el que llena el conductor si al terminar la ruta reporta un problema. Si algo falló, el supervisor recibió el aviso. Sin fechas se muestran los últimos 30 días.</p>
    <div className="task-filters fuel-filters">
      <Field label="Desde" type="date" value={filters.desde} onChange={e => setFilters({ ...filters, desde: e.target.value })} />
      <Field label="Hasta" type="date" value={filters.hasta} onChange={e => setFilters({ ...filters, hasta: e.target.value })} />
      <Field label="Camión" as="select" value={filters.patente} onChange={e => setFilters({ ...filters, patente: e.target.value })}><option value="">Todos</option>{trucks.map(t => <option key={t.patente} value={t.patente}>{t.patente}</option>)}</Field>
    </div>
    {days.length ? days.map(day => { const list = data.checklists.filter(c => c.fecha === day); return <div key={day} className="quote-group">
      <div className="section-heading"><h3>{day === data.hoy ? 'Hoy' : date(day)} <span className="history-count">{list.length} checklist{list.length === 1 ? '' : 's'}{list.some(c => c.fallas) ? ` · ${list.filter(c => c.fallas).length} con falla` : ''}</span></h3>
        <Button variant="secondary" onClick={() => pdf(onAction, `fecha=${day}`, `checklists_${day}.pdf`)}>PDF del día</Button></div>
      <ul className="quote-list">{list.map(c => <li key={c.id} className="quote-card">
        <div className="quote-head"><strong>{c.patente}{c.numero ? ` · N° ${c.numero}` : ''}</strong><span className={`km-state ${c.fallas ? 'km-vencida' : 'km-ok'}`}>{c.fallas ? `${c.fallas} con falla` : 'Todo bien'}</span></div>
        <p className="detail-meta">{c.id_tarea ? <button type="button" className="text-link" onClick={() => onOpenTask(c.id_tarea)}>OT #{c.id_tarea} {c.tipo_tarea}</button> : c.conductor ? 'Conductor al terminar la ruta' : 'Sin OT'} · {c.responsable || '—'} · {dateTime(c.updated_at || c.created_at)}{c.km ? ` · ${Number(c.km).toLocaleString('es-CL')} km` : ''}</p>
        <Issues template={template} checklist={c} />
        <div className="actions"><Button variant="secondary" onClick={() => pdf(onAction, `id=${c.id}`, `checklist_${c.patente}_${c.fecha}.pdf`)}>Descargar PDF</Button></div>
      </li>)}</ul>
    </div> }) : <Empty>No hay checklists en el período. Se crean cuando el mecánico termina una OT.</Empty>}
  </Section>
}
