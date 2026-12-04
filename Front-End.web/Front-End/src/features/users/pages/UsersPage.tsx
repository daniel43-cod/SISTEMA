
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useAuth } from '../../auth'
import { ApiError } from '../../../shared/api/ApiError'
import { createUser, updateUser, changeUserState, listUsers, listUserRoles } from '../api/usersApi'
import type { StaffUser, UserRole } from '../api/usersApi'
import './UsersPage.css'
import { Button } from '../../../shared/ui/Button'

export function UsersPage() {
  const { session, logout } = useAuth()
  const token = session?.token
  const allowed = session?.user.role === 'ADMINISTRADOR'
  const [items, setItems] = useState<StaffUser[]>([])
  const [roles, setRoles] = useState<UserRole[]>([])
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')
  const [success, setSuccess] = useState('')
  const [revision, setRevision] = useState(0)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const detailsRef = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (selectedId === null) return
    const dialog = detailsRef.current
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
    dialog?.showModal()
    return () => { dialog?.close(); trigger?.focus() }
  }, [selectedId])
  const [editing, setEditing] = useState<StaffUser | null>(null)
  const [formVersion, setFormVersion] = useState(0)
  const [showPassword, setShowPassword] = useState(false)
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const busy = useRef(false)
  const alive = useRef(true)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const createButton = useRef<HTMLButtonElement>(null)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => {
    if (!token || !allowed) return
    const controller = new AbortController()
    async function load() {
      setLoading(true); setError('')
      try {
        const [users, userRoles] = await Promise.all([listUsers(token!, controller.signal), listUserRoles(token!, controller.signal)])
        if (!controller.signal.aborted) { setItems(users); setRoles(userRoles) }
      } catch (failure) {
        if (controller.signal.aborted) return
        if (failure instanceof ApiError && failure.status === 401) logout('La sesión ya no es válida.')
        else setError(failure instanceof Error ? failure.message : 'No se pudieron cargar los usuarios.')
      } finally { if (!controller.signal.aborted) setLoading(false) }
    }
    void load()
    return () => controller.abort()
  }, [token, allowed, revision, logout])
  useEffect(() => {
    if (!open || !dialogRef.current) return
    const dialog = dialogRef.current
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : createButton.current
    dialog.showModal()
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { dialog.close(); document.body.style.overflow = previous; trigger?.focus() }
  }, [open])
  if (!allowed) return null
  const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim()
  const filteredUsers = items.filter(item => (roleFilter === null || item.id_rol === roleFilter) &&
    normalize([item.nombre, item.apellido, item.usuario, item.correo ?? ''].join(' ')).includes(normalize(search)))
  const roleTabs = roles.filter(role => role.estado || items.some(item => item.id_rol === role.id_rol))
  const roleLabel = (name: string, plural = false) => ({
    ADMINISTRADOR: plural ? 'Administradores' : 'Administrador',
    SUPERVISOR: plural ? 'Supervisores' : 'Supervisor',
    VENDEDOR: plural ? 'Vendedores' : 'Vendedor',
  }[name.toUpperCase()] ?? name)
  function editUser(item: StaffUser) {
    setEditing(item); setFormVersion(v => v + 1); setFormError(''); setUncertain(false); setOpen(true)
  }
  const selectedUser = items.find(item => item.id_usuario === selectedId)
  const availableRoles = roles.filter(role => role.estado && ['ADMINISTRADOR', 'VENDEDOR'].includes(role.nombre))
  async function toggleState(item: StaffUser) {
    if (!token || busy.current || item.id_usuario === session?.user.id) return
    if (!window.confirm(`${item.estado ? '¿Desactivar' : '¿Activar'} al usuario ${item.usuario}?`)) return
    busy.current = true; setSaving(true); setError(''); setSuccess('')
    try {
      const updated = await changeUserState(token, item.id_usuario, !item.estado)
      if (!alive.current) return
      setItems(rows => rows.map(row => row.id_usuario === updated.id_usuario ? updated : row))
      setSuccess(updated.estado ? 'Usuario activado.' : 'Usuario desactivado. Sus sesiones anteriores quedaron revocadas.')
    } catch (failure) {
      if (!alive.current) return
      if (failure instanceof ApiError && failure.status === 401) logout('La sesión ya no es válida.')
      else setError(failure instanceof Error ? failure.message : 'No se pudo confirmar el estado. Actualiza la lista.')
    } finally { busy.current = false; if (alive.current) setSaving(false) }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token || busy.current || uncertain) return
    const form = new FormData(event.currentTarget)
    const value = (key: string) => String(form.get(key) ?? '').trim()
    const password = String(form.get('password') ?? '')
    const idRole = Number(value('id_rol'))
    if (!availableRoles.some(role => role.id_rol === idRole)) { setFormError('Selecciona un rol activo.'); return }
    if (!editing && (password.length < 8 || new TextEncoder().encode(password).length > 72 ||
        !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password))) {
      setFormError('La contraseña debe tener al menos 8 caracteres, mayúscula, minúscula y número, y no superar 72 bytes.'); return
    }
    if (!/^[0-9+() -]+$/.test(value('telefono')) || !/[0-9]/.test(value('telefono'))) {
      setFormError('Ingresa un teléfono válido.'); return
    }
    if (['nombre', 'apellido', 'usuario'].some(key => !value(key))) { setFormError('Completa los campos obligatorios.'); return }
    busy.current = true; setSaving(true); setFormError(''); setSuccess('')
    try {
      const body = { nombre: value('nombre'), apellido: value('apellido'), usuario: value('usuario'),
        telefono: value('telefono'), corre_electronico: value('correo') || null, id_rol: idRole }
      if (editing) await updateUser(token, editing.id_usuario, body)
      else await createUser(token, { ...body, password })
      if (editing?.id_usuario === session?.user.id && editing.id_rol !== idRole) {
        logout('Tu rol cambió. Inicia sesión nuevamente.'); return
      }
      if (!alive.current) return
      formRef.current?.reset(); setOpen(false); setSuccess(editing ? 'Usuario actualizado correctamente.' : 'Usuario creado correctamente.'); setRevision(v => v + 1)
    } catch (failure) {
      if (!alive.current) return
      if (failure instanceof ApiError && failure.status === 401) logout('La sesión ya no es válida.')
      else {
        const ambiguous = !(failure instanceof ApiError) || failure.status === 0 || failure.status >= 500
        setUncertain(ambiguous)
        setFormError(ambiguous ? 'No se pudo confirmar la operación. Cierra el formulario y actualiza la lista para comprobar si los datos se guardaron antes de reintentar.'
          : failure.message)
      }
    } finally { busy.current = false; if (alive.current) setSaving(false) }
  }
  return <section className="users-panel" aria-labelledby="users-title">
    <h2 id="users-title" className="users-list-title">Usuarios</h2>

    {success && <p role="status" className="users-success">{success}</p>}
    <div className="users-browse-toolbar">
      <label className="users-search">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7" /><path d="m16 16 5 5" /></svg>
        <input type="search" aria-label="Buscar por nombre, usuario o correo" placeholder="Buscar por nombre, usuario o correo"
          value={search} onChange={e => setSearch(e.target.value)} />
      </label>
      <div className="users-role-tabs filter-chips" role="group" aria-label="Filtrar usuarios por rol">
        <button type="button" aria-pressed={roleFilter === null} onClick={() => setRoleFilter(null)}>Todos ({items.length})</button>
        {roleTabs.map(role => <button type="button" key={role.id_rol} aria-pressed={roleFilter === role.id_rol}
          onClick={() => setRoleFilter(role.id_rol)}>{roleLabel(role.nombre, true)} ({items.filter(item => item.id_rol === role.id_rol).length})</button>)}
      </div>
      <div className="users-header-actions"><button ref={createButton} type="button" className="users-create-floating" title="Crear nuevo usuario" aria-label="Crear nuevo usuario"
      aria-haspopup="dialog" aria-controls="users-create-dialog" disabled={loading || saving || !!error || !availableRoles.length}
      onClick={() => { setShowPassword(false); setEditing(null); setFormVersion(v => v + 1); setFormError(''); setUncertain(false); setOpen(true) }}>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg><span className="users-create-label">Crear usuario</span>
    </button></div>
    </div>
    {loading ? <p role="status">Cargando usuarios…</p> : error ? <div role="alert"><p>{error}</p>
      <Button variant="secondary" onClick={() => setRevision(v => v + 1)}>Reintentar</Button></div>
      : !filteredUsers.length ? <p role="status">{items.length ? 'No hay usuarios que coincidan con los filtros.' : 'No hay usuarios registrados.'}</p>
      : <div className="users-desktop-cards" aria-label="Lista de usuarios">
        {filteredUsers.map(item => {
          const role = roles.find(r => r.id_rol === item.id_rol)
          const duplicate = items.filter(row => normalize(row.usuario) === normalize(item.usuario)).length > 1
          const initials = [item.nombre, item.apellido].filter(Boolean).map(part => part.trim().charAt(0)).join('').toLocaleUpperCase()
          return <article key={item.id_usuario} className="users-profile-card" onClick={event => {
            if (!(event.target instanceof Element) || event.target.closest('button, summary, details')) return
            if (!saving) setSelectedId(item.id_usuario)
          }}>
            <button type="button" className="users-profile-heading" disabled={saving} aria-haspopup="dialog" aria-controls="users-details-dialog"
              aria-label={'Ver detalles de ' + item.nombre + ' ' + item.apellido} onClick={() => setSelectedId(item.id_usuario)}>
              <span className={'users-avatar users-avatar-' + item.id_usuario % 5} aria-hidden="true">{initials}</span>
              <span><strong>{[item.nombre, item.apellido].filter(Boolean).join(' ')}</strong><small>@{item.usuario}</small></span>
            </button>
            <div className="users-profile-badges">
              <span className={'users-role-badge ' + (role?.nombre === 'ADMINISTRADOR' ? 'is-admin' : role?.nombre === 'SUPERVISOR' ? 'is-supervisor' : '')}>
                {role ? roleLabel(role.nombre) : 'Rol #' + item.id_rol}
              </span>
              {duplicate && <span className="users-duplicate-badge">Usuario repetido</span>}
              {item.id_usuario === session?.user.id && <span className="users-active">Tú</span>}
            </div>
            <div className="users-profile-contact">
              {item.correo && <p><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 5h18v14H3zM3 5l9 7 9-7" /></svg><span>{item.correo}</span></p>}
              <p><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m5 3 4 1 1 5-3 2a15 15 0 0 0 6 6l2-3 5 1 1 4c-1 5-9 2-14-3S0 4 5 3Z" /></svg><span>{item.telefono || 'Sin teléfono'}</span></p>
            </div>
            <footer className="users-profile-footer">
              <span className={item.estado ? 'users-active' : 'users-inactive'}>{item.estado ? 'Activo' : 'Inactivo'}</span>
              <Button variant="secondary" size="sm" disabled={saving} onClick={() => editUser(item)}>Editar</Button>
              <details className="users-profile-menu">
                <summary aria-label={'Más opciones de ' + item.usuario}>···</summary>
                <div>
                  <Button variant="secondary" size="sm" disabled={saving} onClick={() => setSelectedId(item.id_usuario)}>Ver detalles</Button>
                  <Button variant={item.estado ? 'danger' : 'primary'} size="sm" disabled={saving || item.id_usuario === session?.user.id}
                    title={item.id_usuario === session?.user.id ? 'No puedes desactivar tu propia cuenta' : undefined}
                    onClick={() => { void toggleState(item) }}>{item.estado ? 'Desactivar' : 'Activar'}</Button>
                </div>
              </details>
            </footer>
          </article>
        })}
      </div>}
    {!loading && !error && filteredUsers.length > 0 && <div className="users-mobile-cards" aria-label="Lista de usuarios">
      {filteredUsers.map(item => <article key={item.id_usuario} className="users-mobile-entry">
        <div className="users-mobile-info">
          <div className="users-mobile-name-row">
            <strong>{[item.nombre, item.apellido].filter(Boolean).join(' ')}</strong>
            <span className={item.estado ? 'users-active' : 'users-inactive'}>{item.estado ? 'Activo' : 'Inactivo'}</span>
          </div>
          <span><span className="sr-only">Teléfono: </span>{item.telefono || 'Sin teléfono'}</span>
          <span><span className="sr-only">Rol: </span>{roleLabel(roles.find(role => role.id_rol === item.id_rol)?.nombre ?? 'Rol #' + item.id_rol)}</span>
        </div>
        <button type="button" className="users-mobile-more icon-btn" disabled={saving} aria-haspopup="dialog" aria-controls="users-details-dialog"
          aria-label={'Ver detalles y editar ' + [item.nombre, item.apellido].filter(Boolean).join(' ')}
          onClick={() => setSelectedId(item.id_usuario)}><span aria-hidden="true">⋮</span></button>
      </article>)}
    </div>}
    <dialog ref={detailsRef} id="users-details-dialog" className="users-dialog users-details-dialog" aria-labelledby="users-details-title"
      onCancel={event => { if (saving) event.preventDefault(); else setSelectedId(null) }}>
      <div className="users-heading"><h2 id="users-details-title">Datos del usuario</h2>
        <button className="icon-btn" type="button" aria-label="Cerrar detalles" disabled={saving} onClick={() => setSelectedId(null)}>×</button>
      </div>
      {selectedUser && <>
        <dl className="users-details-grid">
          <div><dt>Nombre</dt><dd>{selectedUser.nombre}</dd></div>
          <div><dt>Apellido</dt><dd>{selectedUser.apellido}</dd></div>
          <div><dt>Usuario</dt><dd>{selectedUser.usuario}</dd></div>
          <div><dt>Correo</dt><dd>{selectedUser.correo || '—'}</dd></div>
          <div><dt>Teléfono</dt><dd>{selectedUser.telefono || '—'}</dd></div>
          <div><dt>Cargo</dt><dd>{roles.find(role => role.id_rol === selectedUser.id_rol)?.nombre ?? 'Rol #' + selectedUser.id_rol}</dd></div>
          <div><dt>Estado</dt><dd><span className={selectedUser.estado ? 'users-active' : 'users-inactive'}>{selectedUser.estado ? 'Activo' : 'Inactivo'}</span></dd></div>
        </dl>
        <div className="users-details-actions">
          <Button variant="secondary" disabled={saving} onClick={() => {
            setEditing(selectedUser); setSelectedId(null); setFormVersion(v => v + 1); setFormError(''); setUncertain(false); setOpen(true)
          }}>Editar</Button>
          <Button variant={selectedUser.estado ? 'danger' : 'primary'} disabled={saving || selectedUser.id_usuario === session?.user.id}
            title={selectedUser.id_usuario === session?.user.id ? 'No puedes desactivar tu propia cuenta' : undefined}
            onClick={() => { void toggleState(selectedUser) }}>{selectedUser.estado ? 'Desactivar' : 'Activar'}</Button>
        </div>
      </>}
    </dialog>
    {!loading && !error && !availableRoles.length && <p role="status">No hay roles internos activos para crear usuarios.</p>}
    <dialog ref={dialogRef} id="users-create-dialog" className="users-dialog" aria-labelledby="users-create-title"
      onCancel={event => { if (saving) event.preventDefault(); else setOpen(false) }}>
      <div className="users-heading"><h2 id="users-create-title">{editing ? 'Editar usuario' : 'Crear usuario'}</h2><button className="icon-btn" type="button" disabled={saving} aria-label="Cerrar formulario" onClick={() => setOpen(false)}>×</button></div>
      <form key={formVersion} ref={formRef} onSubmit={submit} aria-busy={saving}>
        <fieldset disabled={saving || uncertain}><legend className="sr-only">Datos del usuario</legend>
          <label>Nombre<input name="nombre" defaultValue={editing?.nombre ?? ''} autoComplete="given-name" required maxLength={100} /></label>
          <label>Apellido<input name="apellido" defaultValue={editing?.apellido ?? ''} autoComplete="family-name" required maxLength={100} /></label>
          <label>Usuario<input name="usuario" defaultValue={editing?.usuario ?? ''} autoComplete="off" required maxLength={50} /></label>
          <label>Correo (opcional)<input name="correo" defaultValue={editing?.correo ?? ''} type="email" autoComplete="email" maxLength={254} /></label>
          <label>Teléfono<input name="telefono" defaultValue={editing?.telefono ?? ''} type="tel" autoComplete="tel" required maxLength={25} /></label>
          <label>Rol<select name="id_rol" required defaultValue={editing?.id_rol ?? ''}><option value="" disabled>Selecciona un rol</option>
            {editing && !availableRoles.some(role => role.id_rol === editing.id_rol) && <option value={editing.id_rol} disabled>Rol actual inactivo: selecciona otro</option>}
            {availableRoles.map(role => <option key={role.id_rol} value={role.id_rol}>{role.nombre}</option>)}</select></label>
          {!editing && <><label>Contraseña<span className="users-password-field"><input name="password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required minLength={8} maxLength={72} aria-describedby="users-password-help" />
            <button type="button" className="users-password-toggle" aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />{showPassword && <path d="M3 3l18 18" />}</svg>
            </button></span></label>
          <p id="users-password-help">Mínimo 8 caracteres, con mayúscula, minúscula y número. Máximo 72 bytes.</p></>}
          <Button variant="primary" className="users-submit" type="submit">{saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear usuario'}</Button>
        </fieldset>
      </form>
      {formError && <p role="alert" className="users-error">{formError}</p>}
    </dialog>
  </section>
}
