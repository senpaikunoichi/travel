import { useEffect, useRef, useState } from 'react'
import { request, serverUrl } from '../api'
import { dateTime } from '../format'
import Modal from './Modal'
import { Button, Empty, Field } from './UI'

const sides = [['frente', 'Frente'], ['posterior', 'Parte posterior'], ['izquierdo', 'Lado izquierdo'], ['derecho', 'Lado derecho']]
const levels = [
  { state: 'sin_cambios', label: 'Sin cambios' },
  { state: 'leve', label: 'Daño leve' },
  { state: 'moderado', label: 'Daño moderado' },
  { state: 'grave', label: 'Daño grave' },
  { state: 'inconcluso', label: 'Revisión manual' },
]
const levelLabels = Object.fromEntries(levels.map(({ state, label }) => [state, label]))

export default function DamageInspections({ role, trucks, inspections, onAction, notice, showHistory = true, showSummary = false, formOpen = false, initialTruck = '', onCloseForm = () => {} }) {
  const [patente, setPatente] = useState(initialTruck)
  const [ruta, setRuta] = useState('')
  const [photos, setPhotos] = useState({})
  const [fileKey, setFileKey] = useState(0)
  const [historyTruck, setHistoryTruck] = useState('')
  const [levelFilter, setLevelFilter] = useState('')
  const [order, setOrder] = useState('newest')
  const wasOpen = useRef(false)
  const canUpload = role === 'encargado'
  const ready = Boolean(patente) && sides.every(([side]) => photos[side])
  const photoCount = sides.filter(([side]) => photos[side]).length
  const visibleInspections = inspections
    .filter(inspection => !historyTruck || inspection.patente_camion === historyTruck)
    .filter(inspection => !levelFilter || inspection.nivel_dano === levelFilter)
    .slice()
    .sort((a, b) => order === 'newest' ? String(b.created_at || b.fecha).localeCompare(String(a.created_at || a.fecha)) || b.id - a.id : String(a.created_at || a.fecha).localeCompare(String(b.created_at || b.fecha)) || a.id - b.id)

  useEffect(() => {
    if (formOpen && !wasOpen.current) {
      setPatente(initialTruck)
      setRuta('')
      setPhotos({})
      setFileKey(value => value + 1)
    }
    wasOpen.current = formOpen
  }, [formOpen, initialTruck, trucks])

  useEffect(() => () => {
    Object.values(photos).forEach(photo => URL.revokeObjectURL(photo.preview))
  }, [photos])

  const inspectionCount = state => inspections.filter(inspection => inspection.nivel_dano === state).length

  return <>
    {showHistory && <div className="inspection-workspace">
      {showSummary && <div className="inspection-summary-grid" role="group" aria-label="Filtrar inspecciones por resultado">
        <button type="button" className={`inspection-summary-card${!levelFilter ? ' is-selected' : ''}`} aria-pressed={!levelFilter} onClick={() => setLevelFilter('')}>
          <span>Total registradas</span><strong>{inspections.length}</strong><small>Ver todas</small>
        </button>
        {levels.map(({ state, label }) => <button type="button" className={`inspection-summary-card inspection-summary-${state}${levelFilter === state ? ' is-selected' : ''}`} key={state} aria-pressed={levelFilter === state} onClick={() => setLevelFilter(levelFilter === state ? '' : state)}>
          <span>{label}</span><strong>{inspectionCount(state)}</strong><small>Filtrar historial</small>
        </button>)}
      </div>}

      <section className="inspection-history" aria-labelledby="inspection-history-title">
        <div className="inspection-history-toolbar">
          <div><h3 id="inspection-history-title">Historial de inspecciones</h3><p>Revisa los resultados de la IA y confirma cualquier hallazgo.</p></div>
          <strong className="history-count" aria-live="polite">{visibleInspections.length} registro{visibleInspections.length === 1 ? '' : 's'}</strong>
        </div>
        <div className="inspection-history-filters">
          <Field label="Camión" as="select" value={historyTruck} onChange={event => setHistoryTruck(event.target.value)}>
            <option value="">Todos los camiones</option>
            {trucks.slice().sort((a, b) => a.patente.localeCompare(b.patente, 'es')).map(truck => <option key={truck.patente} value={truck.patente}>{truck.patente} · {truck.numero}</option>)}
          </Field>
          {!showSummary && <Field label="Resultado" as="select" value={levelFilter} onChange={event => setLevelFilter(event.target.value)}>
            <option value="">Todos los resultados</option>
            {levels.map(({ state, label }) => <option key={state} value={state}>{label}</option>)}
          </Field>}
          <Field label="Orden" as="select" value={order} onChange={event => setOrder(event.target.value)}>
            <option value="newest">Más recientes</option><option value="oldest">Más antiguas</option>
          </Field>
        </div>
        <div className="inspection-list">
          {visibleInspections.length ? visibleInspections.map(inspection => <article className={`inspection-card damage-${inspection.nivel_dano}`} key={inspection.id}>
            <div className="section-heading">
              <div><p className="inspection-sequence">Inspección #{inspection.id}</p><h3>{inspection.patente_camion}</h3><p className="detail-meta">{dateTime(inspection.created_at || inspection.fecha)} · Registrada por {inspection.encargado}{inspection.ruta ? ` · Ruta: ${inspection.ruta}` : ''}</p></div>
              <span className={`damage-badge damage-badge-${inspection.nivel_dano}`}>{inspection.estado_analisis === 'linea_base' ? 'Línea base' : levelLabels[inspection.nivel_dano] || inspection.nivel_dano}</span>
            </div>
            <p className="inspection-summary">{inspection.resumen}</p>
            {!!inspection.hallazgos?.length && <ul className="damage-findings">{inspection.hallazgos.map((finding, index) => <li key={`${finding.lado}-${index}`}><strong>{finding.lado}: {finding.tipo}</strong> — {finding.descripcion} <small>Confianza {finding.confianza}</small></li>)}</ul>}
            <div className="truck-photo-grid">{sides.map(([side, label]) => inspection.fotos?.[side] && <a key={side} href={serverUrl + inspection.fotos[side]} target="_blank" rel="noreferrer"><img loading="lazy" decoding="async" src={serverUrl + inspection.fotos[side]} alt={`${label} del camión ${inspection.patente_camion}`} /><span>{label}</span></a>)}</div>
          </article>) : <Empty>{inspections.length ? 'No hay inspecciones que coincidan con los filtros.' : 'Aún no hay inspecciones diarias. La primera inspección de cada camión servirá como referencia.'}</Empty>}
        </div>
      </section>
    </div>}

    {canUpload && formOpen && <Modal className="inspection-dialog" title="Registrar inspección diaria" onClose={onCloseForm}>
      <form className="inspection-modal-content" onSubmit={async event => {
        event.preventDefault()
        const body = new FormData()
        body.append('patente', patente)
        body.append('ruta', ruta)
        for (const [side] of sides) body.append(side, photos[side].file)
        if (await onAction(() => request('post', '/api/inspecciones-camion', body, { timeout: 120000 }), 'Inspección guardada y comparada.')) {
          setPhotos({})
          setRuta('')
          setFileKey(value => value + 1)
          onCloseForm()
        }
      }}>
        <div className="inspection-modal-heading"><div><p className="eyebrow">CONTROL DIARIO DE FLOTA</p><h2>Registrar inspección</h2><p>Completa las cuatro vistas para comparar el estado del camión.</p></div><Button variant="secondary" aria-label="Cerrar inspección" onClick={onCloseForm}>×</Button></div>
        {notice?.error && <div role="alert" className="notice notice-error">{notice.message}</div>}
        <div className="inspection-basic-fields">
          <Field label="Camión" as="select" value={patente} onChange={event => setPatente(event.target.value)} required>
            <option value="">Selecciona un camión</option>
            {trucks.map(truck => <option key={truck.patente} value={truck.patente}>{truck.numero} · {truck.modelo} · {truck.patente}</option>)}
          </Field>
          <Field label="Ruta o recorrido (opcional)" value={ruta} maxLength={150} placeholder="Ej.: Santiago–Valparaíso" onChange={event => setRuta(event.target.value)} />
        </div>
        <div className="inspection-photo-progress" aria-live="polite"><span>Fotografías del vehículo</span><strong>{photoCount} de {sides.length} listas</strong></div>
        <div className="inspection-photo-fields">
          {sides.map(([side, label], index) => {
            const photo = photos[side]
            const inputId = `inspection-photo-${side}-${fileKey}`
            return <div className={`inspection-photo-card${photo ? ' inspection-photo-card-ready' : ''}`} key={side}>
              <input id={inputId} className="inspection-photo-input" type="file" accept="image/png,image/jpeg,image/gif,image/webp" capture="environment" required={!photo} onChange={event => {
                const file = event.target.files?.[0]
                if (file) setPhotos(current => ({ ...current, [side]: { file, preview: URL.createObjectURL(file) } }))
              }} />
              <label className="inspection-photo-dropzone" htmlFor={inputId}>
                {photo ? <img src={photo.preview} alt={`Vista previa: ${label}`} /> : <span className="inspection-camera-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h3l1.5-2h7L17 7h3v12H4z" /><circle cx="12" cy="13" r="3.5" /></svg></span>}
                <span className="inspection-photo-copy"><strong>{label}</strong><small>{photo ? 'Toca para cambiar la foto' : `Foto ${index + 1} · Tomar o elegir`}</small></span>
              </label>
              {photo && <button className="inspection-photo-remove" type="button" onClick={() => {
                setPhotos(current => {
                  const next = { ...current }
                  delete next[side]
                  return next
                })
                setFileKey(value => value + 1)
              }}>Quitar foto</button>}
            </div>
          })}
        </div>
        <div className="inspection-modal-footer">
          <p className="inspection-photo-tip">Camión completo, buena iluminación y un ángulo similar en cada toma.</p>
          <Button type="submit" disabled={!ready}>Guardar inspección</Button>
        </div>
      </form>
    </Modal>}
  </>
}
