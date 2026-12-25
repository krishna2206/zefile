import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { CircleNotch, DeviceMobile, Monitor } from '@phosphor-icons/react'
import { toDataURL } from 'qrcode'

import { api, ApiError, type SessionInfo, type User } from '@/api'
import { formatRelativeTime } from '@/lib/files'
import { Button } from '@/components/ui/button'
import { MenuButton } from '@/components/app-sidebar'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { TokensSection } from '@/components/tokens-section'

/** deviceLabel turns a user-agent into a short, human name. It is best-effort:
 *  a hint about which session is which, not a precise fingerprint. */
function deviceLabel(ua?: string): string {
  if (!ua) return 'Unknown device'
  const browser =
    /Edg\//.test(ua) ? 'Edge'
    : /OPR\/|Opera/.test(ua) ? 'Opera'
    : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome'
    : /Safari\//.test(ua) ? 'Safari'
    : 'Browser'
  const os =
    /iPhone|iPad|iOS/.test(ua) ? 'iOS'
    : /Android/.test(ua) ? 'Android'
    : /Mac OS X|Macintosh/.test(ua) ? 'macOS'
    : /Windows/.test(ua) ? 'Windows'
    : /Linux/.test(ua) ? 'Linux'
    : ''
  return os ? `${browser} on ${os}` : browser
}

function isMobile(ua?: string): boolean {
  return !!ua && /iPhone|Android|Mobile/.test(ua)
}

/**
 * SettingsScreen is the account's own page: change the password, and see or end
 * the sessions signed in to it. Everything here is scoped to the caller — there
 * is no way to reach another account from it.
 */
export function SettingsScreen({ me, onSignedOut }: { me: User; onSignedOut: () => void }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b px-4">
        <MenuButton />
        <h1 className="font-serif text-xl font-semibold tracking-tight">Settings</h1>
      </header>

      <div className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto max-w-3xl space-y-6 p-4">
          <section>
            <SectionLabel>Account</SectionLabel>
            <div className="flex h-14 items-center gap-3 rounded-lg border px-4">
              <div className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-sm font-medium text-primary-foreground">
                {me.username.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{me.username}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {me.is_admin ? 'Administrator' : 'Member'}
                </p>
              </div>
            </div>
          </section>

          <PasswordSection />
          <TwoFactorSection initiallyEnabled={!!me.totp_enabled} />
          <RecoveryCodesSection />
          <TokensSection />
          {me.is_admin && <RetentionSection />}
          <SessionsSection onSignedOut={onSignedOut} />
        </div>
      </div>
    </div>
  )
}

/** SectionLabel is the small uppercase header each settings section carries, with
 *  an optional action on the right — the same language as the Members screen. */
function SectionLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 flex min-h-8 items-center justify-between gap-3 px-1">
      <h2 className="text-base font-semibold text-foreground">{children}</h2>
      {action}
    </div>
  )
}

type FieldErrors = Partial<Record<'current_password' | 'password' | 'confirm', string>>

function TwoFactorSection({ initiallyEnabled }: { initiallyEnabled: boolean }) {
  const [enabled, setEnabled] = useState(initiallyEnabled)
  const [enroll, setEnroll] = useState<{ secret: string; qr: string } | null>(null)
  const [disabling, setDisabling] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  async function begin() {
    setBusy(true)
    try {
      const { secret, uri } = await api.enrollTOTP()
      const qr = await toDataURL(uri, { margin: 1, width: 200 })
      setEnroll({ secret, qr })
      setCode('')
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not start setup.')
    } finally {
      setBusy(false)
    }
  }

  async function confirmEnable() {
    if (!enroll) return
    setBusy(true)
    try {
      await api.enableTOTP(enroll.secret, code.trim())
      setEnabled(true)
      setEnroll(null)
      setCode('')
      toast.success('Two-factor authentication enabled')
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not enable two-factor.')
    } finally {
      setBusy(false)
    }
  }

  async function confirmDisable() {
    setBusy(true)
    try {
      await api.disableTOTP(code.trim())
      setEnabled(false)
      setDisabling(false)
      setCode('')
      toast.success('Two-factor authentication disabled')
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not disable two-factor.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Two-factor authentication</h2>
          <p className="text-sm text-muted-foreground">
            {enabled
              ? 'On — an authenticator code is required at sign-in.'
              : 'Require a code from an authenticator app on top of your password.'}
          </p>
        </div>
        {!enabled && !enroll && (
          <Button variant="outline" size="sm" className="ml-auto shrink-0" onClick={begin} disabled={busy}>
            {busy ? 'Starting…' : 'Enable'}
          </Button>
        )}
        {enabled && !disabling && (
          <Button
            variant="destructiveOutline"
            size="sm"
            className="ml-auto shrink-0"
            onClick={() => {
              setDisabling(true)
              setCode('')
            }}
          >
            Disable
          </Button>
        )}
      </div>

      {enroll && (
        <div className="space-y-3 rounded-md border p-3">
          <p className="text-xs text-muted-foreground">
            Scan this in your authenticator app (or enter the key by hand), then type the code it shows.
          </p>
          <img src={enroll.qr} alt="" width={180} height={180} className="rounded bg-white p-2" />
          <p className="break-all font-mono text-xs text-muted-foreground">{enroll.secret}</p>
          <div className="flex items-center gap-2">
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="6-digit code"
              value={code}
              onChange={(e) => setCode(e.currentTarget.value)}
              className="max-w-40"
            />
            <Button size="sm" onClick={confirmEnable} disabled={busy}>
              {busy ? 'Confirming…' : 'Confirm'}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEnroll(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {disabling && (
        <div className="flex items-center gap-2 rounded-md border p-3">
          <Input
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="Current code"
            value={code}
            onChange={(e) => setCode(e.currentTarget.value)}
            className="max-w-40"
          />
          <Button
            size="sm"
            className="bg-destructive text-white hover:bg-destructive/90"
            onClick={confirmDisable}
            disabled={busy}
          >
            {busy ? 'Disabling…' : 'Turn off'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setDisabling(false)}>
            Cancel
          </Button>
        </div>
      )}
    </section>
  )
}

function RecoveryCodesSection() {
  const [remaining, setRemaining] = useState<number | null>(null)
  const [codes, setCodes] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api
      .recoveryStatus()
      .then((r) => setRemaining(r.remaining))
      .catch(() => setRemaining(null))
  }, [])

  async function regenerate() {
    setBusy(true)
    try {
      const result = await api.regenerateRecoveryCodes()
      setCodes(result.codes)
      setRemaining(result.codes.length)
      toast.success('New recovery codes generated')
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not generate codes.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Recovery codes</h2>
          <p className="text-sm text-muted-foreground">
            Use one to reset a forgotten password — there is no email recovery.
            {remaining !== null && ` ${remaining} left.`}
          </p>
        </div>
        <Button variant="outline" size="sm" className="ml-auto shrink-0" onClick={regenerate} disabled={busy}>
          {busy ? 'Generating…' : 'Regenerate'}
        </Button>
      </div>
      {codes && (
        <div className="space-y-2 rounded-md border p-3">
          <p className="text-xs text-muted-foreground">
            Save these now — they are shown only once, and regenerating replaced any previous set.
          </p>
          <div className="grid grid-cols-2 gap-1.5 font-mono text-sm">
            {codes.map((code) => (
              <span key={code}>{code}</span>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

function PasswordSection() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const found: FieldErrors = {}
    if (!current) found.current_password = 'Enter your current password.'
    if ([...next].length < 12) found.password = 'Use at least 12 characters.'
    if (confirm !== next) found.confirm = 'These do not match.'
    setErrors(found)
    if (Object.values(found).some(Boolean)) return

    setBusy(true)
    try {
      await api.changePassword(current, next)
      toast.success('Password changed. Other devices were signed out.')
      setCurrent('')
      setNext('')
      setConfirm('')
    } catch (err) {
      if (err instanceof ApiError && err.problem.errors) {
        setErrors(err.problem.errors as FieldErrors)
      } else {
        toast.error(err instanceof ApiError ? err.message : 'Could not change the password.')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-base font-semibold text-foreground">Change password</h2>
        <p className="text-sm text-muted-foreground">Changing it signs out every other device.</p>
      </div>
      <form onSubmit={submit} noValidate className="max-w-sm space-y-3">
        <Field label="Current password" error={errors.current_password}>
          <Input
            type="password"
            autoComplete="current-password"
            value={current}
            aria-invalid={!!errors.current_password}
            onChange={(e) => setCurrent(e.currentTarget.value)}
          />
        </Field>
        <Field label="New password" error={errors.password}>
          <Input
            type="password"
            autoComplete="new-password"
            value={next}
            aria-invalid={!!errors.password}
            onChange={(e) => setNext(e.currentTarget.value)}
          />
        </Field>
        <Field label="Confirm new password" error={errors.confirm}>
          <Input
            type="password"
            autoComplete="new-password"
            value={confirm}
            aria-invalid={!!errors.confirm}
            onChange={(e) => setConfirm(e.currentTarget.value)}
          />
        </Field>
        <Button type="submit" disabled={busy}>
          {busy ? 'Changing…' : 'Change password'}
        </Button>
      </form>
    </section>
  )
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

const countryNames = new Intl.DisplayNames(['en'], { type: 'region' })

/** Flag draws a country as its emoji, which is its two letters shifted into the
 *  regional indicator block. Windows has no flag glyphs, so there a browser that
 *  does not bring its own shows the letters instead. */
function Flag({ country }: { country: string }) {
  if (!/^[A-Z]{2}$/.test(country)) return null
  const emoji = String.fromCodePoint(...[...country].map((c) => c.charCodeAt(0) - 0x41 + 0x1f1e6))
  return (
    <span role="img" aria-label={countryNames.of(country)} className="mr-0.5">
      {emoji}
    </span>
  )
}

function SessionsSection({ onSignedOut }: { onSignedOut: () => void }) {
  const [sessions, setSessions] = useState<SessionInfo[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setSessions((await api.listSessions()).sessions)
    } catch {
      toast.error('Could not load your sessions.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function revoke(session: SessionInfo) {
    try {
      await api.revokeSession(session.id)
      if (session.current) {
        onSignedOut() // ended the session we are on
        return
      }
      toast.success('Session ended')
      await load()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not end this session.')
    }
  }

  async function revokeOthers() {
    try {
      await api.revokeOtherSessions()
      toast.success('Other devices were signed out')
      await load()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not sign out other devices.')
    }
  }

  const others = sessions.filter((s) => !s.current).length

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Active sessions</h2>
          <p className="text-sm text-muted-foreground">Devices signed in to your account.</p>
        </div>
        {others > 0 && (
          <Button variant="outline" size="sm" className="ml-auto" onClick={revokeOthers}>
            Sign out other devices
          </Button>
        )}
      </div>

      {loading ? (
        <div className="grid place-items-center py-6">
          <CircleNotch className="size-5 animate-spin text-muted-foreground" aria-label="Loading" />
        </div>
      ) : (
        <ul className="divide-y rounded-md border">
          {sessions.map((session) => {
            const Icon = isMobile(session.user_agent) ? DeviceMobile : Monitor
            return (
              <li key={session.id} className="flex items-center gap-3 px-3 py-2.5">
                <Icon className="size-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-1.5 text-sm">
                    {deviceLabel(session.user_agent)}
                    {session.current && (
                      <span className="rounded bg-primary/10 px-1.5 py-0.5 text-xs text-primary">This device</span>
                    )}
                  </p>
                  <p className="truncate text-xs text-muted-foreground" title={session.ip}>
                    {session.country && <Flag country={session.country} />}
                    {session.location && `${session.location} · `}active {formatRelativeTime(session.last_seen_at)}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="shrink-0 text-muted-foreground hover:text-destructive"
                  onClick={() => revoke(session)}
                >
                  {session.current ? 'Sign out' : 'End'}
                </Button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

const RETENTION_OPTIONS = [
  { label: 'Keep forever', days: 0 },
  { label: '7 days', days: 7 },
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
  { label: '180 days', days: 180 },
  { label: '1 year', days: 365 },
]

const retentionSelectClass =
  'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]'

function RetentionSection() {
  const [audit, setAudit] = useState('0')
  const [trash, setTrash] = useState('0')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api
      .getRetention()
      .then((r) => {
        setAudit(String(r.audit_days))
        setTrash(String(r.trash_days))
      })
      .catch(() => toast.error('Could not load retention settings.'))
      .finally(() => setLoading(false))
  }, [])

  async function save() {
    setBusy(true)
    try {
      await api.setRetention({ audit_days: Number(audit) || 0, trash_days: Number(trash) || 0 })
      toast.success('Retention saved')
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not save retention settings.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-base font-semibold text-foreground">Retention</h2>
        <p className="text-sm text-muted-foreground">
          Automatically purge old data. Use 0 to keep it indefinitely.
        </p>
      </div>
      {loading ? (
        <div className="grid place-items-center py-6">
          <CircleNotch className="size-5 animate-spin text-muted-foreground" aria-label="Loading" />
        </div>
      ) : (
        <div className="max-w-sm space-y-3">
          <Field label="Audit log">
            <select
              className={retentionSelectClass}
              value={audit}
              onChange={(e) => setAudit(e.currentTarget.value)}
            >
              {RETENTION_OPTIONS.map((o) => (
                <option key={o.days} value={String(o.days)}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Trash">
            <select
              className={retentionSelectClass}
              value={trash}
              onChange={(e) => setTrash(e.currentTarget.value)}
            >
              {RETENTION_OPTIONS.map((o) => (
                <option key={o.days} value={String(o.days)}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          <Button onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </div>
      )}
    </section>
  )
}
