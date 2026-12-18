import { useEffect, useState } from 'react'
import { request } from '../api'
import { Field, Button } from './UI'

export default function RecordForm({ kind, initial, mechanics, trucks, showTaskPriority = false, onSubmit, onCancel }) {
  const [form, setForm] = useState(initial || ({ truck: { patente: '', numero: '', modelo: '' }, user: { nombre: '', email: '', password: '', rol: 'mecanico' }, task: { tipo_tarea: '', patente_camion: '', fecha_limite: '', prioridad: 'Media', descripcion: '', mecanicos: [], repuestos: [], checklistCompletados: 0, checklistTotal: 22, checklistEstado: 'pendiente', avances: [], fotos: [] } })[kind])
  const [error, setError] = useState('')
  const [inventory, setInventory] = useState([])
  const [inventoryQuery, setInventoryQuery] = useState('')
  useEffect(() => {
    if (kind !== 'task') return undefined
    let active = true
    request('get', '/api/inventario/repuestos').then(result => {
      if (active) setInventory(result.repuestos || [])
    }).catch(() => { if (active) setInventory([]) })
    return () => { active = false }
  }, [kind])
  const selectedParts = form.repuestos || []
  const filteredInventory = inventory.filter(item => `${item.codigo_qr || ''} ${item.nombre || ''} ${item.categoria || ''}`.toLocaleLowerCase('es').includes(inventoryQuery.toLocaleLowerCase('es'))).slice(0, 8)
  const addPart = item => {
    if (selectedParts.some(part => String(part.id_repuesto) === String(item.id))) return
    setForm(current => ({ ...current, repuestos: [...(current.repuestos || []), { id_repuesto: item.id, codigo: item.codigo_qr || `SKU-${item.id}`, nombre: item.nombre, cantidad: 1, estado: Number(item.stock_actual) > 0 ? 'Reservado en bodega' : 'Faltante - Pedido a compras', stockActual: Number(item.stock_actual) }] }))
  }
  const change = e => setForm({ ...form, [e.target.name]: e.target.value })
  const input = (name, label, type = 'text') => <Field label={label} name={name} type={type} value={form[name]} onChange={change} required minLength={type === 'password' ? 12 : undefined} readOnly={name === 'patente' && !!initial} autoComplete={type === 'password' ? 'new-password' : undefined} />
  return <form className={`editor${kind === 'task' ? ' ot-create-editor' : ''}`} onSubmit={e => {
    e.preventDefault()
    if (kind === 'task' && !form.mecanicos.length) { setError('Selecciona al menos un mecánico.'); return }
    onSubmit(form)
  }}>
    {kind === 'task' ? <header className="ot-create-header"><div><span>Nueva orden de trabajo</span><h3>{initial ? 'Editar OT' : 'Crear OT'}</h3></div><small>Los datos quedarán registrados para el mecánico asignado</small></header> : <h3>{initial ? 'Editar' : 'Agregar'} {({ truck: 'camión', user: 'usuario', task: 'tarea' })[kind]}</h3>}
    <div className="form-grid">
      {kind === 'truck' && <>{input('patente', 'Patente')}{input('numero', 'Número')}{input('modelo', 'Modelo')}</>}
      {kind === 'user' && <>{input('nombre', 'Nombre')}{input('email', 'Email', 'email')}{initial ? <Field label="Nueva contraseña (opcional)" name="password" type="password" value={form.password || ''} onChange={change} minLength={12} autoComplete="new-password" placeholder="Dejar vacío para mantener la actual" /> : input('password', 'Contraseña', 'password')}<Field label="Rol" as="select" name="rol" value={form.rol} onChange={change}><option value="mecanico">Mecánico</option><option value="encargado">Encargado</option><option value="jefe">Jefe</option><option value="admin">Administrador</option></Field></>}
      {kind === 'task' && <>{input('tipo_tarea', 'Tipo de tarea')}<Field label="Camión" as="select" name="patente_camion" value={form.patente_camion} onChange={change} required><option value="">Selecciona un camión</option>{trucks.map(t => <option key={t.patente} value={t.patente}>{t.patente} · {t.modelo}</option>)}</Field>{input('fecha_limite', 'Fecha límite', 'date')}{showTaskPriority && <Field label="Prioridad" as="select" name="prioridad" value={form.prioridad || 'Media'} onChange={change}><option value="Alta">Alta</option><option value="Media">Media</option><option value="Baja">Baja</option></Field>}<fieldset className="mechanic-picker"><legend>Mecánicos asignados</legend>{mechanics.length ? mechanics.map(m => <label key={m.id}><input type="checkbox" checked={form.mecanicos.includes(m.id)} onChange={e => setForm({ ...form, mecanicos: e.target.checked ? [...form.mecanicos, m.id] : form.mecanicos.filter(id => id !== m.id) })} />{m.nombre}</label>) : <p>No hay mecánicos disponibles.</p>}</fieldset></>}
    </div>
    {kind === 'task' && <Field label="Descripción" as="textarea" name="descripcion" rows={3} value={form.descripcion} onChange={change} />}
    {kind === 'task' && <section className="ot-inventory-search">
      <h3>Repuestos sugeridos para la OT</h3>
      <label className="ot-inventory-input"><span aria-hidden="true">🔍</span><input type="search" value={inventoryQuery} onChange={event => setInventoryQuery(event.target.value)} placeholder="Buscar repuesto por nombre o código (ej. pastillas, filtro, neumático)" /></label>
      {inventoryQuery && <div className="ot-inventory-results">{filteredInventory.length ? filteredInventory.map(item => {
        const stock = Number(item.stock_actual)
        return <article key={item.id}><div><strong>{item.nombre}</strong><small>{item.codigo_qr || `SKU-${item.id}`} · {item.categoria || 'General'} · {item.ubicacion || 'Sin ubicación'}</small></div><div><span className={stock > 0 ? 'ot-stock-ok' : 'ot-stock-zero'}>{stock > 0 ? `En stock: ${stock} un.` : 'Sin stock (0)'}</span><Button type="button" variant={stock > 0 ? 'primary' : 'warning'} onClick={() => addPart(item)}>+ Agregar</Button></div></article>
      }) : <p className="detail-meta">Sin coincidencias en bodega.</p>}</div>}
      <div className="ot-linked-parts"><strong>Repuestos vinculados</strong>{selectedParts.length ? <ul>{selectedParts.map(part => <li key={part.id_repuesto}><div><b>{part.codigo}</b><span>{part.nombre}</span></div><label>Cantidad <input type="number" min="1" max="999" value={part.cantidad} onChange={event => setForm(current => ({ ...current, repuestos: current.repuestos.map(currentPart => String(currentPart.id_repuesto) === String(part.id_repuesto) ? { ...currentPart, cantidad: event.target.value } : currentPart) }))} /></label><small>{part.estado}</small><button type="button" aria-label={`Quitar ${part.nombre}`} onClick={() => setForm(current => ({ ...current, repuestos: current.repuestos.filter(currentPart => String(currentPart.id_repuesto) !== String(part.id_repuesto)) }))}>✕</button></li>)}</ul> : <p className="ot-linked-empty">Ninguno asignado aún</p>}</div>
    </section>}
    {error && <p role="alert" className="inline-error">{error}</p>}
    <div className="actions ot-create-actions"><Button type="submit" variant={kind === 'task' ? 'success' : 'primary'} disabled={kind === 'task' && (!mechanics.length || !trucks.length)}>{initial ? 'Guardar cambios' : kind === 'task' ? '✓ Crear Orden de Trabajo' : 'Guardar'}</Button><Button variant="secondary" onClick={onCancel}>Cancelar</Button></div>
  </form>
}
