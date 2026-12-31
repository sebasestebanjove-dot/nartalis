'use client'

import { useState } from 'react'

type Props = {
  email: string
  primaryProvider: 'email' | 'google' | 'apple'
  hasPassword?: boolean
  onDeleted?: () => void
}

type Msg = { kind: 'ok' | 'error'; text: string } | null

const box: React.CSSProperties = {
  border: '1px solid #DCEAE7',
  borderRadius: 16,
  background: '#FFFFFF',
  padding: 20,
}
const label: React.CSSProperties = { display: 'block', fontSize: 13, color: '#134E4A', fontWeight: 600, marginBottom: 6 }
const input: React.CSSProperties = {
  width: '100%', border: '1px solid #CFE0DC', borderRadius: 10, padding: '10px 12px', fontSize: 14, color: '#1F2937', background: '#fff',
}
const btn: React.CSSProperties = {
  border: '1px solid #0F766E', background: '#0F766E', color: '#fff', borderRadius: 10, padding: '10px 14px', fontSize: 14, fontWeight: 600, cursor: 'pointer',
}
const btnSecondary: React.CSSProperties = { ...btn, background: '#fff', color: '#0F766E' }
const danger: React.CSSProperties = { ...btn, background: '#B42318', borderColor: '#B42318' }
const muted: React.CSSProperties = { fontSize: 13, color: '#526160', lineHeight: 1.6 }
const err: React.CSSProperties = { fontSize: 13, color: '#B42318', lineHeight: 1.5 }
const ok: React.CSSProperties = { fontSize: 13, color: '#166534', lineHeight: 1.5 }

async function postPrivacy(path: string, body: unknown) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Nartalis-Privacy-Action': '1' },
    body: JSON.stringify(body),
    credentials: 'same-origin',
  })
  return res
}

export default function EspacioAccountActions({ email, primaryProvider, hasPassword, onDeleted }: Props) {
  const [exportPassword, setExportPassword] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [exporting, setExporting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  const [exportMsg, setExportMsg] = useState<Msg>(null)
  const [deleteMsg, setDeleteMsg] = useState<Msg>(null)
  const [passwordLinkMsg, setPasswordLinkMsg] = useState<Msg>(null)
  const [sendingPasswordLink, setSendingPasswordLink] = useState(false)

  const oauthHint = true

  async function onCreatePassword() {
    setPasswordLinkMsg(null); setSendingPasswordLink(true)
    try {
      await fetch('/api/auth/forgot-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, website: '' }) })
      setPasswordLinkMsg({ kind: 'ok', text: 'Te hemos enviado un enlace seguro para crear tu contraseña de Nartalis. Revisa tu correo.' })
    } catch { setPasswordLinkMsg({ kind: 'error', text: 'No se pudo enviar el enlace. Inténtalo de nuevo.' }) } finally { setSendingPasswordLink(false) }
  }

  async function onExport(e: React.FormEvent) {
    e.preventDefault()
    setExportMsg(null)
    setExporting(true)
    try {
      const res = await postPrivacy('/api/espacio/account/export', { password: exportPassword })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        setExportMsg({ kind: 'error', text: data?.message || 'No se pudo exportar tus datos.' })
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      const name = res.headers.get('content-disposition')?.match(/filename=\"([^\"]+)\"/)?.[1] || 'nartalis-datos.json'
      a.href = url
      a.download = name
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      setExportPassword('')
      setExportMsg({ kind: 'ok', text: 'Datos exportados. El archivo JSON se ha descargado en tu dispositivo.' })
    } catch {
      setExportMsg({ kind: 'error', text: 'No se pudo exportar tus datos en este momento.' })
    } finally {
      setExporting(false)
    }
  }

  async function onDelete(e: React.FormEvent) {
    e.preventDefault()
    setDeleteMsg(null)
    if (confirmation !== 'BORRAR') {
      setDeleteMsg({ kind: 'error', text: 'Escribe BORRAR para confirmar la eliminación.' })
      return
    }
    const confirmDelete = window.confirm('Esta acción eliminará tu cuenta de Nartalis y no se puede deshacer. ¿Quieres continuar?')
    if (!confirmDelete) return
    setDeleting(true)
    try {
      const res = await postPrivacy('/api/espacio/account/delete', { password: deletePassword, confirmation })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        setDeleteMsg({ kind: 'error', text: data?.message || 'No se pudo eliminar la cuenta.' })
        return
      }
      setExportPassword('')
      setDeletePassword('')
      setConfirmation('')
      setDeleteMsg(null)
      setShowDelete(false)
      onDeleted?.()
    } catch {
      setDeleteMsg({ kind: 'error', text: 'No se pudo eliminar la cuenta en este momento.' })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div style={box}>
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 16, fontWeight: 700, color: '#134E4A' }}>Cuenta y privacidad</div>
        <p style={{ ...muted, marginTop: 6, marginBottom: 0 }}>
          Gestiona tus datos de Nartalis. Los avisos de Nartalis-Vigila se gestionan por separado en{' '}
          <a href="/privacidad/derechos" style={{ color: '#0F766E', textDecoration: 'underline', textUnderlineOffset: 2 }}>Privacidad y derechos</a>.
        </p>
      </div>

      <div style={{ display: 'grid', gap: 16 }}>
        <form onSubmit={onExport} style={{ borderTop: '1px solid #EDF4F2', paddingTop: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#134E4A', marginBottom: 4 }}>Exportar mis datos</div>
          <p style={{ ...muted, marginTop: 0, marginBottom: 10 }}>
            Descarga un archivo JSON con los datos de tu cuenta de Nartalis, tus medicamentos guardados y tu historial de consultas.
          </p>
          {oauthHint && (<div style={{ marginBottom: 12 }}><p style={{ ...muted, marginTop: 0, marginBottom: 8 }}>{hasPassword ? 'Si no recuerdas tu contraseña, restablécela por correo.' : 'Tu cuenta usa Google. Para exportar o eliminar, crea primero una contraseña de Nartalis.'}</p><button type="button" style={btnSecondary} onClick={onCreatePassword} disabled={sendingPasswordLink}>{sendingPasswordLink ? 'Enviando...' : (hasPassword ? 'Restablecer contraseña' : 'Crear contraseña de Nartalis')}</button>{passwordLinkMsg && <p style={{ ...(passwordLinkMsg.kind === 'error' ? err : ok), marginTop: 8, marginBottom: 0 }}>{passwordLinkMsg.text}</p>}</div>)}
          <label style={label} htmlFor="export-password">Contraseña actual</label>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <input id="export-password" type="password" value={exportPassword} onChange={(e) => setExportPassword(e.target.value)} autoComplete="current-password" style={{ ...input, maxWidth: 320 }} required />
            <button type="submit" style={{ ...btnSecondary, opacity: exporting ? 0.7 : 1 }} disabled={exporting}>{exporting ? 'Exportando...' : 'Exportar datos'}</button>
          </div>
          {exportMsg && <p style={{ ...(exportMsg.kind === 'error' ? err : ok), marginTop: 10, marginBottom: 0 }}>{exportMsg.text}</p>}
        </form>

        <div style={{ borderTop: '1px solid #EDF4F2', paddingTop: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#7A1F17', marginBottom: 4 }}>Eliminar cuenta</div>
          <p style={{ ...muted, marginTop: 0, marginBottom: 10 }}>
            Elimina tu cuenta de Nartalis, tus medicamentos guardados y tu historial de consultas. Esta acción no se puede deshacer.
            No elimina avisos de Nartalis-Vigila ni copias de seguridad técnicas o registros técnicos que puedan existir.
          </p>
          {!showDelete ? (
            <button type="button" style={{ ...btnSecondary, borderColor: '#B42318', color: '#B42318' }} onClick={() => setShowDelete(true)}>Quiero eliminar mi cuenta</button>
          ) : (
            <form onSubmit={onDelete} style={{ display: 'grid', gap: 10, maxWidth: 420 }}>
              <p style={{ ...muted, margin: 0 }}>Cuenta: <strong style={{ color: '#134E4A' }}>{email}</strong></p>
              <div>
                <label style={label} htmlFor="delete-password">Contraseña actual</label>
                <input id="delete-password" type="password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} autoComplete="current-password" style={input} required />
              </div>
              <div>
                <label style={label} htmlFor="delete-confirmation">Escribe BORRAR para confirmar</label>
                <input id="delete-confirmation" type="text" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} style={input} placeholder="BORRAR" required />
              </div>
              {deleteMsg && <p style={{ ...(deleteMsg.kind === 'error' ? err : ok), margin: 0 }}>{deleteMsg.text}</p>}
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="submit" style={{ ...danger, opacity: deleting ? 0.7 : 1 }} disabled={deleting}>{deleting ? 'Eliminando...' : 'Eliminar mi cuenta'}</button>
                <button type="button" style={btnSecondary} onClick={() => { setShowDelete(false); setDeleteMsg(null); setConfirmation(''); setDeletePassword('') }} disabled={deleting}>Cancelar</button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
