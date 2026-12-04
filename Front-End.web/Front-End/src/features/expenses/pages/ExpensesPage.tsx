import { PendingCreation } from '../../../shared/api/PendingCreation'
import { RowDetails } from '../../../shared/ui/RowDetails'
import { listUsers } from '../../users/api/usersApi'
import type { StaffUser } from '../../users/api/usersApi'
import { getExpensesReport } from '../../reports/api/reportsApi'
import { RefreshButton } from '../../../shared/ui/RefreshButton'
import type { ExpensePage } from '../utils/expenseListing'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useAuth } from '../../auth'
import { ApiError } from '../../../shared/api/ApiError'
import { checkExpenseCash, createExpense, listExpenses } from '../api/expensesApi'
import { buildExpense } from '../utils/expenseValidation'
import './ExpensesPage.css'
import { Button } from '../../../shared/ui/Button'
import { titleCase } from '../../../shared/text/titleCase'

export function ExpensesPage({ createRequest = 0 }: { createRequest?: number } = {}) {
  const { session, logout } = useAuth()
  const token = session?.token
  const [operation] = useState(() => new PendingCreation<ReturnType<typeof buildExpense>>('create-expense-' + session?.user.id))
  const [desktopView, setDesktopView] = useState(() => window.matchMedia('(min-width: 801px)').matches)
  useEffect(() => {
    const media = window.matchMedia('(min-width: 801px)')
    const update = () => setDesktopView(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  const [userFilter, setUserFilter] = useState('')
  const [draftUser, setDraftUser] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [users, setUsers] = useState<StaffUser[]>([])
  const [usersLoading, setUsersLoading] = useState(false)
  const [usersError, setUsersError] = useState('')
  const [usersRevision, setUsersRevision] = useState(0)
  const filterDialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!token || (!filtersOpen && !desktopView)) return
    const controller = new AbortController()
    setUsersLoading(true); setUsersError('')
    void listUsers(token, controller.signal).then(rows => {
      if (!controller.signal.aborted) setUsers(rows)
    }).catch(failure => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) logout('La sesión ya no es válida.')
      else setUsersError(failure instanceof Error ? failure.message : 'No se pudieron cargar los usuarios.')
    }).finally(() => { if (!controller.signal.aborted) setUsersLoading(false) })
    return () => controller.abort()
  }, [token, filtersOpen, desktopView, usersRevision, logout])
  useEffect(() => {
    if (!filtersOpen) return
    const dialog = filterDialog.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [filtersOpen])
  const [description, setDescription] = useState(operation.body?.descripcion ?? '')
  const [amount, setAmount] = useState(operation.body ? String(operation.body.monto) : '')
  const [note, setNote] = useState(operation.body?.observacion ?? '')
  const [loading, setLoading] = useState(true)
  const [cashOpen, setCashOpen] = useState(false)
  const [cashError, setCashError] = useState('')
  const [error, setError] = useState('')

  const [saving, setSaving] = useState(false)
  const [uncertain, setUncertain] = useState(!!operation.body)
  const [revision, setRevision] = useState(0)
  const [formOpen, setFormOpen] = useState(!!operation.body)
  const handledCreateRequest = useRef(0)
  useEffect(() => {
    if (createRequest > handledCreateRequest.current) {
      handledCreateRequest.current = createRequest
      setFormOpen(true)
    }
  }, [createRequest])
  const [page, setPage] = useState(1)
  const [expenseCount, setExpenseCount] = useState<number | null>(null)
  const [totalExpenses, setTotalExpenses] = useState<number | null>(null)
  const [totalLoading, setTotalLoading] = useState(true)
  const [totalError, setTotalError] = useState('')
  const [totalVisible, setTotalVisible] = useState(true)
  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    async function loadTotal() {
      setTotalLoading(true); setTotalError(''); setTotalExpenses(null); setExpenseCount(null)
      try {
        const report = await getExpensesReport(token!, controller.signal, userFilter ? Number(userFilter) : undefined)
        if (!controller.signal.aborted) { setTotalExpenses(report?.totalGastos ?? null); setExpenseCount(report?.cantidadGastos ?? null) }
      } catch (failure) {
        if (controller.signal.aborted) return
        if (failure instanceof ApiError && failure.status === 401) logout('La sesión ya no es válida.')
        else setTotalError(failure instanceof Error ? failure.message : 'No se pudo cargar el total de gastos.')
      } finally { if (!controller.signal.aborted) setTotalLoading(false) }
    }
    void loadTotal()
    return () => controller.abort()
  }, [token, revision, logout, userFilter])
  const [history, setHistory] = useState<ExpensePage | null>(null)
  const [historyLoading, setHistoryLoading] = useState(true)
  const [historyError, setHistoryError] = useState('')
  const dialogRef = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!formOpen || !dialogRef.current) return
    const dialog = dialogRef.current
    dialog.showModal()
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { dialog.close(); document.body.style.overflow = previous }
  }, [formOpen])
  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    async function loadHistory() {
      setHistoryLoading(true); setHistoryError('')
      try {
        const result = await listExpenses(token!, page, controller.signal, userFilter ? Number(userFilter) : undefined)
        if (!controller.signal.aborted) {
          const lastPage = Math.max(1, Math.ceil(result.total / result.tamanoPagina))
          if (page > lastPage) setPage(lastPage)
          else setHistory(result)
        }
      } catch (failure) {
        if (controller.signal.aborted) return
        if (failure instanceof ApiError && failure.status === 401) logout('La sesión ya no es válida.')
        else setHistoryError(failure instanceof Error ? failure.message : 'No se pudieron cargar los gastos.')
      } finally { if (!controller.signal.aborted) setHistoryLoading(false) }
    }
    void loadHistory()
    return () => controller.abort()
  }, [token, page, revision, logout, userFilter])
  const busy = useRef(false)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    async function load() {
      setLoading(true); setCashError('')
      try {
        const cash = await checkExpenseCash(token!, controller.signal)
        if (!controller.signal.aborted) setCashOpen(cash !== null)
      } catch (failure) {
        if (controller.signal.aborted) return
        if (failure instanceof ApiError && failure.status === 401) logout('La sesión ya no es válida.')
        else { setCashOpen(false); setCashError(failure instanceof Error ? failure.message : 'No se pudo consultar la caja.') }
      } finally { if (!controller.signal.aborted) setLoading(false) }
    }
    void load()
    return () => controller.abort()
  }, [token, revision, logout])
  if (session?.user.role !== 'ADMINISTRADOR') return null

  async function submit(event: Pick<FormEvent<HTMLFormElement>, 'preventDefault'>) {
    event.preventDefault()
    if (!token || busy.current || (!operation.body && (loading || !cashOpen || cashError))) return
    setError('')
    let payload
    try { payload = operation.prepare(operation.body ?? buildExpense(description, amount, note)) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Revisa los datos.'); return }
    busy.current = true; setSaving(true)
    try {
      await createExpense(token, payload)
      operation.complete(); setUncertain(false)
      if (!alive.current) return
      setDescription(''); setAmount(''); setNote('')
      setFormOpen(false); setPage(1)
      setRevision(v => v + 1)
    } catch (failure) {
      if (!alive.current) return
      if (failure instanceof ApiError && failure.status === 401) logout('La sesión ya no es válida.')
      else {
        const ambiguous = !(failure instanceof ApiError) || failure.status === 0 || failure.status >= 500 || failure.status === 409 || failure.status === 403 || failure.status === 200
        setUncertain(ambiguous)
        if (!ambiguous) operation.complete()
        setError(ambiguous ? 'No se pudo confirmar el gasto. Reintenta la misma operación: no se registrará dos veces.'
          : failure.message)
        setRevision(v => v + 1)
      }
    } finally { busy.current = false; if (alive.current) setSaving(false) }
  }
  return <section className="expense-panel" aria-label="Gastos">

    <p className={cashOpen && !cashError ? 'expense-open' : 'expense-hint'} role="status">
      {loading ? 'Consultando caja…' : cashError ? 'No se pudo verificar la caja.'
        : cashOpen ? null
        : 'Abre la caja para registrar un gasto.'}
    </p>
    {cashError && <p role="alert" className="expense-error">{cashError}</p>}

    <div className="expense-desktop-summary">
      <article><span>Total de gastos</span><div className="expense-desktop-amount">
        <strong>{!totalVisible ? 'Q ••••••' : totalLoading ? '…' : totalExpenses === null ? '—' : new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' }).format(totalExpenses)}</strong>
        <button type="button" aria-label={totalVisible ? 'Ocultar total de gastos' : 'Mostrar total de gastos'} aria-pressed={totalVisible} onClick={() => setTotalVisible(v => !v)}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />{!totalVisible && <path d="m3 3 18 18" />}</svg>
        </button>
      </div></article>
      <article><span>Número de gastos</span><strong>{totalLoading ? '…' : expenseCount ?? '—'}</strong></article>
      <article><span>Promedio por gasto</span><strong>{!totalVisible ? 'Q ••••••' : totalLoading ? '…' : totalExpenses === null || expenseCount === null ? '—' : new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' }).format(expenseCount > 0 ? totalExpenses / expenseCount : 0)}</strong></article>
    </div>
    <div className="expense-desktop-filters">
      <label>Encargado<select value={userFilter} disabled={saving || usersLoading || !!usersError} onChange={e => { setUserFilter(e.target.value); setPage(1) }}>
        <option value="">Todos</option>
        {users.map(user => <option key={user.id_usuario} value={user.id_usuario}>{[user.nombre, user.apellido].filter(Boolean).join(' ')}</option>)}
      </select></label>
      <RefreshButton label="Actualizar gastos" loading={loading || saving || historyLoading || totalLoading} onClick={() => setRevision(v => v + 1)} />
      <button type="button" className="expense-create-desktop" disabled={loading || saving || !cashOpen || !!cashError}
          aria-haspopup="dialog" aria-controls="expense-create-dialog" onClick={() => setFormOpen(true)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          Registrar gasto
        </button>
      {usersLoading && <p role="status">Cargando usuarios…</p>}
      {usersError && <div role="alert"><p>{usersError}</p><Button variant="secondary" onClick={() => setUsersRevision(v => v + 1)}>Reintentar usuarios</Button></div>}
    </div>
    <div className="expense-total-card">
      <div><span>Total de gastos</span><div className="expense-total-amount">
        <strong aria-label={totalVisible ? undefined : 'Total de gastos oculto'}>{!totalVisible ? 'Q ••••••'
          : totalLoading ? '…' : totalExpenses === null ? '—'
          : new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' }).format(totalExpenses)}</strong>
      <button type="button" aria-label={totalVisible ? 'Ocultar total de gastos' : 'Mostrar total de gastos'}
        aria-pressed={totalVisible} onClick={() => setTotalVisible(value => !value)}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />
          {!totalVisible && <path d="M3 3l18 18" />}
        </svg>
      </button>
      </div></div>
      <button type="button" className="expense-filter-button" aria-label="Filtrar gastos por usuario" aria-haspopup="dialog" aria-controls="expense-filter-dialog"
        onClick={() => { setDraftUser(userFilter); setFiltersOpen(true) }}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M3 5h18M6 11h12M9 17h6" /></svg>
        <span>{userFilter ? 1 : 0}</span>
      </button>
      <RefreshButton label="Actualizar gastos" loading={loading || saving || historyLoading || totalLoading} onClick={() => setRevision(v => v + 1)} />
    </div>
    {totalError && <p className="expense-error" role="alert">{totalError}</p>}
    {historyLoading ? <p role="status">Cargando gastos…</p>
      : historyError ? <p className="expense-error" role="alert">{historyError}</p>
      : !history?.items.length ? <p role="status">No hay gastos para mostrar con este filtro.</p>
      : !desktopView ? <div className="expense-table-scroll"><ul className="expense-mobile-cards" aria-label="Gastos">
        {history.items.map(item => <li key={item.idGasto}>
          <div className="expense-mobile-info">
            <strong className="expense-mobile-description" title={item.descripcion}>{item.descripcion}</strong>
            <strong className="expense-mobile-total">{new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' }).format(item.monto)}</strong>
          </div>
          <div className="expense-mobile-options">
            <span className="expense-mobile-person" title={item.encargado}>{item.encargado}</span>
            <RowDetails compact name={item.descripcion} type="gasto" disabled={saving}
              fields={[
                { label: 'Número de gasto', value: String(item.idGasto) },
                { label: 'Total', value: new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' }).format(item.monto) },
                { label: 'Encargado', value: item.encargado },
                { label: 'Fecha y hora', value: new Date(item.fecha).toLocaleString('es-GT') },
                { label: 'Observación', value: item.observacion || 'Sin observación' },
                { label: 'Sesión de caja', value: history.idSesionCaja === null ? 'No disponible' : String(history.idSesionCaja) },
              ]} />
            <time className="expense-mobile-time" dateTime={item.fecha}>{new Intl.DateTimeFormat('es-GT', { hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date(item.fecha))}</time>
          </div>
        </li>)}
      </ul></div>
      : <div className="expense-table-scroll"><table className="expense-table">
        <thead><tr><th>Descripción</th><th>Monto</th><th>Observación</th><th>Encargado</th><th>Fecha y hora</th></tr></thead>
        <tbody>{history.items.map(item => <tr key={item.idGasto}>
          <td data-label="Descripción">{item.descripcion}</td>
          <td data-label="Monto">{new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' }).format(item.monto)}</td>
          <td data-label="Observación" className="expense-muted">{item.observacion || '—'}</td><td data-label="Encargado" className="expense-muted">{titleCase(item.encargado)}</td>
          <td data-label="Fecha y hora" className="expense-time"><time dateTime={item.fecha}>{new Date(item.fecha).toLocaleString('es-GT')}</time></td>
        </tr>)}</tbody>
      </table></div>}
    {!historyLoading && !historyError && history && history.total > 25 && <nav className="expense-pagination" aria-label="Páginas de gastos">
      <button className="icon-btn icon-btn-outline" type="button" disabled={historyLoading || page === 1} aria-label="Página anterior" title="Página anterior" onClick={() => setPage(v => v - 1)}><span aria-hidden="true">←</span></button>
      <span>Página {page} de {Math.max(1, Math.ceil((history?.total ?? 0) / 25))}</span>
      <button className="icon-btn icon-btn-outline" type="button" disabled={historyLoading || !!historyError || !history || page * 25 >= history.total}
        aria-label="Página siguiente" title="Página siguiente" onClick={() => setPage(v => v + 1)}><span aria-hidden="true">→</span></button>
    </nav>}
    <button type="button" className="expense-create-floating" title="Registrar nuevo gasto"
      aria-label="Registrar nuevo gasto" aria-haspopup="dialog" aria-controls="expense-create-dialog"
      disabled={loading || saving || !cashOpen || !!cashError} onClick={() => setFormOpen(true)}>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
    </button>
    <dialog id="expense-filter-dialog" ref={filterDialog} className="expense-filter-dialog" aria-labelledby="expense-filter-title"
      onCancel={() => setFiltersOpen(false)}>
      <div className="expense-filter-grip" aria-hidden="true" />
      <div className="expense-filter-heading"><h2 id="expense-filter-title">Filtros</h2>
        <button className="icon-btn" type="button" aria-label="Cerrar filtros" onClick={() => setFiltersOpen(false)}>×</button>
      </div>
      <label>Usuario<select value={draftUser} disabled={usersLoading || !!usersError} onChange={e => setDraftUser(e.target.value)}>
        <option value="">Todos</option>
        {users.map(user => <option key={user.id_usuario} value={user.id_usuario}>{[user.nombre, user.apellido].filter(Boolean).join(' ')}</option>)}
      </select></label>
      {usersLoading && <p role="status">Cargando usuarios…</p>}
      {usersError && <div role="alert"><p>{usersError}</p><Button variant="secondary" onClick={() => setUsersRevision(v => v + 1)}>Reintentar</Button></div>}
      <div className="expense-filter-actions">
        <Button variant="secondary" onClick={() => { setUserFilter(''); setDraftUser(''); setPage(1); setFiltersOpen(false) }}>Limpiar</Button>
        <Button variant="primary" disabled={usersLoading || !!usersError} onClick={() => { setUserFilter(draftUser); setPage(1); setFiltersOpen(false) }}>Aplicar</Button>
      </div>
    </dialog>
    <dialog id="expense-create-dialog" ref={dialogRef} className="expense-create-dialog"
      aria-labelledby="expense-create-title" onCancel={event => { if (saving) event.preventDefault(); else setFormOpen(false) }}
>
      <div className="expense-heading"><h2 id="expense-create-title">Registrar gasto</h2>
        <button className="icon-btn" type="button" disabled={saving} aria-label="Cerrar formulario de gasto" onClick={() => setFormOpen(false)}>×</button>
      </div>
    <form onSubmit={submit} aria-busy={saving}>
      <fieldset disabled={loading || saving || !cashOpen || !!cashError || uncertain}>
        <legend className="expense-sr-only">Datos del gasto</legend>
        <label htmlFor="expense-description">Descripción</label>
        <input id="expense-description" value={description} maxLength={300} required
          placeholder="Ejemplo: transporte de mercadería" onChange={event => setDescription(event.target.value)} />
        <label htmlFor="expense-amount">Monto (Q)</label>
        <input id="expense-amount" value={amount} inputMode="decimal" maxLength={11} required
          placeholder="0.00" onChange={event => setAmount(event.target.value)} />
        <label htmlFor="expense-note">Observación (opcional)</label>
        <textarea id="expense-note" value={note} maxLength={500} rows={3}
          onChange={event => setNote(event.target.value)} />
        <Button variant="primary" className="expense-submit" type="submit">{saving ? 'Registrando…' : 'Registrar gasto'}</Button>
      </fieldset>
    </form>
    {error && <p role="alert" className="expense-error">{error}</p>}
    {uncertain && <Button variant="secondary" disabled={saving} onClick={() => void submit({ preventDefault() {} })}>
      Reintentar el mismo gasto
    </Button>}
    </dialog>
  </section>
}
