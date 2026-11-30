import { useCallback, useEffect, useState } from 'react'
import { request, serverUrl } from '../api'
import { dateTime } from '../format'
import { Button, CaptureButton, Empty, Field, Section } from './UI'
import Modal from './Modal'

function InventoryPurchases({ role, onUpdated, requestIntent = null, onRequestIntentHandled }) {
  const [inventory, setInventory] = useState([])
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [localFormOpen, setLocalFormOpen] = useState(false)
  const [formOverrides, setFormOverrides] = useState(null)
  const [photo, setPhoto] = useState(null)
  const [stateFilter, setStateFilter] = useState('')
  const formOpen = Boolean(requestIntent) || localFormOpen
  const selectedPart = formOverrides?.intent === requestIntent ? formOverrides.selectedPart : String(requestIntent?.partId || '')
  const description = formOverrides?.intent === requestIntent ? formOverrides.description : requestIntent?.partName || ''
  const manager = role === 'encargado'
  const canManageStatus = role === 'admin' || role === 'jefe'
  const filteredRequests = requests.filter(item => !stateFilter || item.estado === stateFilter)
  const requestCounts = {
    PENDIENTE: requests.filter(item => item.estado === 'PENDIENTE').length,
    APROBADO: requests.filter(item => item.estado === 'APROBADO').length,
    RECIBIDO: requests.filter(item => item.estado === 'RECIBIDO').length,
  }

  const load = useCallback(async () => {
    const [catalog, purchases] = await Promise.all([
      request('get', '/api/inventario/repuestos'),
      request('get', '/api/inventario/solicitudes'),
    ])
    setInventory(catalog.repuestos)
    setRequests(purchases.solicitudes)
  }, [])

  useEffect(() => {
    let active = true
    const initialize = async () => {
      try {
        await load()
      } catch (cause) {
        if (active) setError(cause.response?.data?.mensaje || cause.message || 'No pudimos cargar las solicitudes.')
      } finally {
        if (active) setLoading(false)
      }
    }
    initialize()
    return () => { active = false }
  }, [load])

  useEffect(() => {
    return () => {
      if (photo?.preview) URL.revokeObjectURL(photo.preview)
    }
  }, [photo])

  const openForm = () => {
    setFormOverrides({ intent: requestIntent, selectedPart: '', description: '' })
    setPhoto(null)
    setError('')
    setLocalFormOpen(true)
  }

  const closeForm = () => {
    setLocalFormOpen(false)
    setPhoto(null)
    setError('')
    onRequestIntentHandled?.()
  }

  const submit = async event => {
    event.preventDefault()
    const formElement = event.currentTarget
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const form = new FormData(formElement)
      if (photo?.file) form.set('foto_comprobante', photo.file)
      await request('post', '/api/inventario/solicitudes', form)
      formElement.reset()
      await load()
      await onUpdated?.()
      setLocalFormOpen(false)
      setFormOverrides({ intent: requestIntent, selectedPart: '', description: '' })
      setPhoto(null)
      onRequestIntentHandled?.()
      setNotice('Solicitud de compra creada.')
    } catch (cause) {
      setError(cause.response?.data?.mensaje || cause.message || 'No se pudo crear la solicitud.')
    } finally {
      setBusy(false)
    }
  }

  const updateStatus = async (id, estado) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await request('put', `/api/inventario/solicitudes/${id}/estado`, { estado })
      await load()
      await onUpdated?.()
      setNotice(result.mensaje || 'Estado de solicitud actualizado.')
    } catch (cause) {
      setError(cause.response?.data?.mensaje || cause.message || 'No se pudo actualizar la solicitud.')
    } finally {
      setBusy(false)
    }
  }

  const purchaseForm = <form className={`purchase-form${manager ? ' purchase-form-modal' : ''}`} onSubmit={submit}>
    <Field label="Repuesto del catálogo (opcional)" as="select" name="repuesto_id" value={selectedPart} onChange={event => {
      const id = event.target.value
      setFormOverrides({
        intent: requestIntent,
        selectedPart: id,
        description: id ? (description || inventory.find(item => String(item.id) === id)?.nombre || '') : '',
      })
    }}>
      <option value="">No está en el catálogo</option>
      {inventory.map(item => <option key={item.id} value={item.id}>{item.nombre} · stock {item.stock_actual}</option>)}
    </Field>
    <Field label="Descripción de la pieza" name="descripcion_pieza" value={description} onChange={event => setFormOverrides({ intent: requestIntent, selectedPart, description: event.target.value })} maxLength={500} placeholder="Ej.: filtro de aceite para camión 12" required={!selectedPart} />
    <Field label="Cantidad" name="cantidad" type="number" min="1" step="1" defaultValue="1" required />
    {manager ? <div className="purchase-photo-field">
      <span className="purchase-photo-label">Foto de referencia o comprobante</span>
      {photo ? <div className="purchase-photo-preview"><img src={photo.preview} alt="Vista previa del comprobante" /><div><strong>{photo.file.name}</strong><CaptureButton variant="secondary" accept="image/*" capture="environment" onFiles={files => {
        const file = files[0]
        setPhoto(file ? { file, preview: URL.createObjectURL(file) } : null)
      }}>Cambiar foto</CaptureButton></div></div>
        : <div className="purchase-photo-dropzone"><span className="purchase-photo-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h3l1.5-2h7L17 7h3v12H4z" /><circle cx="12" cy="13" r="3.5" /></svg></span><p>Agrega una foto de referencia o comprobante</p><CaptureButton accept="image/*" capture="environment" onFiles={files => {
          const file = files[0]
          setPhoto(file ? { file, preview: URL.createObjectURL(file) } : null)
        }}>Tomar foto o elegir archivo</CaptureButton><small>La foto se adjunta a la solicitud.</small></div>}
    </div> : <Field label="Foto de referencia o comprobante" name="foto_comprobante" type="file" accept="image/*" capture="environment" />}
    <div className="actions purchase-form-actions"><Button type="submit" disabled={busy}>{busy ? 'Enviando…' : 'Enviar solicitud'}</Button>{manager && <Button variant="secondary" disabled={busy} onClick={closeForm}>Cancelar</Button>}</div>
  </form>

  return <div className="purchase-page">
    {notice && <p role="status" className="notice notice-success">{notice}</p>}
    {error && (!manager || !formOpen) && <p role="alert" className="notice notice-error">{error}<Button variant="secondary" onClick={() => { setError(''); load().catch(cause => setError(cause.message)) }}>Reintentar</Button></p>}
    {manager ? <section id="purchase-requests" className="section purchase-requests-section">
      <div className="section-heading"><div><p className="eyebrow">BODEGA · REPOSICIÓN</p><h2>Solicitudes de compra</h2></div><Button onClick={openForm}>＋ Nueva solicitud de compra</Button></div>
      <div className="purchase-status-filters" role="group" aria-label="Filtrar solicitudes por estado">
        {[['', 'Todas', requests.length], ['PENDIENTE', 'Pendientes', requestCounts.PENDIENTE], ['APROBADO', 'Aprobadas', requestCounts.APROBADO], ['RECIBIDO', 'Recibidas', requestCounts.RECIBIDO]].map(([status, label, count]) => <button key={status || 'all'} type="button" aria-pressed={stateFilter === status} onClick={() => setStateFilter(status)}>{label}<span>{count}</span></button>)}
      </div>
      {loading ? <p className="loading-state" role="status">Cargando solicitudes…</p> : filteredRequests.length ? <div className="purchase-list">
        {filteredRequests.map(item => <article className="purchase-card" key={item.id}>
          <div className="purchase-card-heading">
            <div><p className="eyebrow">SOLICITUD #{item.id}</p><h3>{item.repuesto || item.descripcion_pieza}</h3></div>
            <span className={`purchase-status purchase-status-${item.estado.toLowerCase()}`}>{item.estado}</span>
          </div>
          <p><strong>Cantidad:</strong> {item.cantidad}{item.repuesto ? ` · ${item.descripcion_pieza}` : ''}</p>
          <p className="purchase-meta">Solicitada por {item.solicitante} · {dateTime(item.created_at)}</p>
          {item.foto_comprobante_url && <a className="purchase-proof" href={`${serverUrl}${item.foto_comprobante_url}`} target="_blank" rel="noreferrer">Ver foto o comprobante</a>}
          {canManageStatus && <div className="actions">
            {item.estado === 'PENDIENTE' && <Button disabled={busy} onClick={() => updateStatus(item.id, 'APROBADO')}>Aprobar</Button>}
            {item.estado === 'APROBADO' && <Button disabled={busy} onClick={() => updateStatus(item.id, 'RECIBIDO')}>Marcar recibido</Button>}
          </div>}
        </article>)}
      </div> : <Empty>{stateFilter ? 'No hay solicitudes en este estado.' : 'No hay solicitudes de compra todavía.'}</Empty>}
      {formOpen && <Modal className="purchase-request-dialog" title="Nueva solicitud de compra" onClose={() => !busy && closeForm()}>
        <div className="purchase-modal-content"><div className="section-heading"><div><p className="eyebrow">BODEGA · REPOSICIÓN</p><h2>Nueva solicitud de compra</h2></div><Button variant="secondary" disabled={busy} onClick={closeForm}>Cerrar</Button></div>
          {error && <p role="alert" className="notice notice-error">{error}</p>}
          {loading ? <p role="status" className="loading-state">Cargando catálogo…</p> : purchaseForm}
        </div>
      </Modal>}
    </section> : <>
      <Section id="purchase-requests" title="Nueva solicitud de compra">{purchaseForm}</Section>
      <Section title="Solicitudes de compra">
        {loading ? <p className="loading-state" role="status">Cargando solicitudes…</p> : filteredRequests.length ? <div className="purchase-list">
          {filteredRequests.map(item => <article className="purchase-card" key={item.id}>
            <div className="purchase-card-heading">
              <div><p className="eyebrow">SOLICITUD #{item.id}</p><h3>{item.repuesto || item.descripcion_pieza}</h3></div>
              <span className={`purchase-status purchase-status-${item.estado.toLowerCase()}`}>{item.estado}</span>
            </div>
            <p><strong>Cantidad:</strong> {item.cantidad}{item.repuesto ? ` · ${item.descripcion_pieza}` : ''}</p>
            <p className="purchase-meta">Solicitada por {item.solicitante} · {dateTime(item.created_at)}</p>
            {item.foto_comprobante_url && <a className="purchase-proof" href={`${serverUrl}${item.foto_comprobante_url}`} target="_blank" rel="noreferrer">Ver foto o comprobante</a>}
            {canManageStatus && <div className="actions">
              {item.estado === 'PENDIENTE' && <Button disabled={busy} onClick={() => updateStatus(item.id, 'APROBADO')}>Aprobar</Button>}
              {item.estado === 'APROBADO' && <Button disabled={busy} onClick={() => updateStatus(item.id, 'RECIBIDO')}>Marcar recibido</Button>}
            </div>}
          </article>)}
        </div> : <Empty>No hay solicitudes de compra todavía.</Empty>}
      </Section>
    </>}
  </div>
}

export default InventoryPurchases
