/** Use only on a trusted server. One client represents one website. */
export interface CloudyOptions {
  apiKey: string
  websiteId: string
  /** Per request, including reading the response. Defaults to 15 seconds. */
  timeoutMs?: number
}
export type Mode = 'test' | 'live'
export type Purpose = 'marketing' | 'transactional'
export type KeyInfo = {website: string; mode: Mode; scope: 'auth:check'}
export type Message = {
  from: string
  to: string
  subject: string
  /** Stable business event ID. Reuse only for identical retries. */
  idempotencyKey: string
} & ({text: string; html?: string} | {html: string; text?: string})
export type LiveMessage = Message & {fromName?: string}
export type Queued = {id: string; state: 'queued'}
export type Simulation = {id: string; status: 'simulated'; replayed: boolean; credits_used: 0}
export type Contact = {email: string; firstName?: string}
export type ContactImport = {
  listId: string
  purpose: Purpose
  contacts: readonly Contact[]
}
export type Membership = {
  listId: string
  purpose: Purpose
  emails: readonly string[]
  idempotencyKey: string
}
export type ListInfo = {listId: string; name: string; purpose: Purpose}
export type ListPage = {lists: (ListInfo & {createdAt: string})[]; next: string | null}
export type ImportResult = {
  received: number; added: number; duplicates: number; suppressed?: number
  validationPending?: boolean; creditsUsed: 0
}
export type MembershipResult = {
  received: number; added: number; removed: number; skipped: number
  validationPending: boolean; creditsUsed: 0
}
export type ErrorCode = 'invalid_input' | 'wrong_mode' | 'timeout' | 'network' |
  'api_error' | 'unexpected_response'

/** Does not retain request headers, message bodies or raw provider errors. */
export class CloudyError extends Error {
  constructor(readonly code: ErrorCode, message: string, readonly status?: number) {
    super(message)
    this.name = 'CloudyError'
  }
}

const origin = 'https://griqkhbqqutrixxlmrts.supabase.co/functions/v1/cloudy-email-'
type Route = 'key-check' | 'transactional' | 'send' | 'contacts'
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
function input(ok: unknown, message: string): asserts ok {
  if (!ok) throw new CloudyError('invalid_input', message)
}
function filled(s: unknown): s is string {
  return typeof s === 'string' && s.trim().length > 0
}
function checkId(id: string) {
  input(filled(id) && uuid.test(id), 'Expected a lowercase UUID')
  return id
}
function ticket(key: string) {
  input(filled(key) && /^[a-zA-Z0-9_.:-]{1,128}$/.test(key), 'Invalid or missing idempotencyKey')
  return key
}
function purpose(p: Purpose) {
  input(p === 'marketing' || p === 'transactional', 'Choose a list purpose')
  return p
}
function batch<T>(items: readonly T[]) {
  input(Array.isArray(items) && items.length >= 1 && items.length <= 500, 'Use 1 to 500 contacts')
  return Array.from(items)
}
function address(s: string) {
  input(filled(s) && s.length <= 254 && /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+\.[a-zA-Z0-9-]+$/.test(s), 'Expected one email address')
  return s
}
function message(m: LiveMessage, live: boolean) {
  input(m && filled(m.subject) && m.subject.length <= 255 && !/[\x00-\x1f\x7f]/.test(m.subject), 'Invalid subject')
  input((filled(m.text) || filled(m.html)) && (m.text === undefined || filled(m.text)) &&
    (m.html === undefined || filled(m.html)), 'Provide non-empty text or HTML')
  const {from, to, subject, text, html, fromName} = m
  address(from)
  address(to)
  if (live) input([from,to].every(s => /^[a-z0-9._+-]+@[a-z0-9.-]+$/.test(s)), 'Use lowercase production addresses')
  if (fromName !== undefined) {
    input(live && filled(fromName) && fromName.length <= 120 &&
      !/[\x00-\x1f\x7f-\x9f<>\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u.test(fromName), 'Invalid or unsupported fromName')
  }
  return {from, to, subject, text, html, fromName}
}
const errors: Record<number,string> = {
  400: 'Check request fields and idempotency key', 401: 'Check credentials, website ID and request limits',
  403: 'Check plan, domain and website permissions', 409: 'Idempotency conflict',
  413: 'Request too large', 415: 'JSON required', 422: 'Check input fields',
  429: 'Request limit reached', 503: 'Service unavailable. Check logs before retrying'
}
type Result = Record<string,unknown>
const isList = (v: unknown) => {
  const x = v as Result | null
  return !!x && filled(x.listId) && filled(x.name) && (x.purpose === 'marketing' || x.purpose === 'transactional')
}
const counts = (x: Result, ...keys: string[]) => keys.every(k => Number.isSafeInteger(x[k]) && Number(x[k]) >= 0)

export class Cloudy {
  readonly #key: string
  readonly #site: string
  readonly #mode: Mode
  readonly #timeout: number

  constructor(options: CloudyOptions) {
    input(typeof window === 'undefined', 'Use Cloudy on a server only')
    input(options && filled(options.apiKey) && /^ce_(live|test)_[a-f0-9]{96}$/.test(options.apiKey), 'Invalid Cloudy API key')
    this.#key = options.apiKey
    this.#site = checkId(options.websiteId)
    this.#mode = this.#key.startsWith('ce_live_') ? 'live' : 'test'
    this.#timeout = options.timeoutMs ?? 15000
    input(Number.isInteger(this.#timeout) && this.#timeout > 0 && this.#timeout <= 2147483647, 'Invalid timeoutMs')
  }

  async #request<T>(route: Route, valid: (x: Result) => boolean, payload?: object, key?: string): Promise<T> {
    if (route !== 'key-check' && this.#mode !== (route === 'transactional' ? 'test' : 'live')) {
      throw new CloudyError('wrong_mode', 'Use a matching key for this operation')
    }
    const headers: Record<string,string> = {
      Authorization: 'Bearer ' + this.#key,
      'X-Cloudy-Website': this.#site
    }
    const body = payload && JSON.stringify(payload)
    if (body) {
      headers['Content-Type'] = 'application/json'
      input(new TextEncoder().encode(body).length <= (route === 'contacts' ? 524288 : 65536), 'Request exceeds byte limit')
    }
    if (key) headers['Idempotency-Key'] = key
    const signal = AbortSignal.timeout(this.#timeout)
    try {
      const response = await fetch(origin + route, {
        method: 'POST', headers, body, signal, redirect: 'error', credentials: 'omit', cache: 'no-store'
      })
      const status = response.status
      if (!response.ok) {
        await response.body?.cancel().catch(() => {})
        throw new CloudyError('api_error', errors[status] ?? 'API request failed', status)
      }
      const result = await response.json().catch(() => null)
      if (signal.aborted) throw signal.reason
      if (status !== (route === 'send' ? 202 : 200) || !result || !valid(result)) {
        throw new CloudyError('unexpected_response', 'Unexpected response. Check logs before retrying', status)
      }
      return result as T
    } catch (e) {
      if (e instanceof CloudyError) throw e
      throw new CloudyError(signal.aborted ? 'timeout' : 'network', 'Outcome unknown. Check logs before retrying')
    }
  }

  readonly keys = {
    check: async () => this.#request<KeyInfo>('key-check',
      x => x.website === this.#site && x.mode === this.#mode && x.scope === 'auth:check')
  }
  readonly emails = {
    simulate: async (m: Message) => this.#request<Simulation>('transactional',
      x => filled(x.id) && x.status === 'simulated' && x.credits_used === 0 && typeof x.replayed === 'boolean',
      message(m, false), ticket(m.idempotencyKey)),
    /** Sends a real message with a production key. Queued does not mean delivered. */
    send: async (m: LiveMessage) => this.#request<Queued>('send',
      x => filled(x.id) && x.state === 'queued', message(m, true), ticket(m.idempotencyKey))
  }
  readonly lists = {
    list: async (filter: {after?: string; purpose?: Purpose} = {}) => this.#request<ListPage>('contacts',
      x => Array.isArray(x.lists) && x.lists.every((v: Result) => isList(v) && filled(v.createdAt)) && (x.next === null || filled(x.next)),
      {action:'list', after:filter.after === undefined ? undefined : checkId(filter.after),
        purpose:filter.purpose === undefined ? undefined : purpose(filter.purpose)}),
    get: async (listId: string) => this.#request<ListInfo & {createdAt: string; count: number}>('contacts',
      x => isList(x) && filled(x.createdAt) && x.listId === listId && counts(x,'count'), {action:'get',listId:checkId(listId)}),
    create: async (data: {name: string; purpose: Purpose; idempotencyKey: string}) => {
      input(filled(data.name) && data.name.length <= 100, 'Invalid list name')
      return this.#request<ListInfo & {creditsUsed: 0}>('contacts', x => isList(x) && x.creditsUsed === 0,
        {action:'create',name:data.name,purpose:purpose(data.purpose)},ticket(data.idempotencyKey))
    }
  }
  readonly contacts = {
    import: async (data: ContactImport) => {
      const contacts = batch(data.contacts).map(c => {
        input(c && (c.firstName === undefined || (typeof c.firstName === 'string' && c.firstName.length <= 160)), 'Invalid contact')
        return {email:address(c.email),firstName:c.firstName}
      })
      return this.#request<ImportResult>('contacts', x => x.creditsUsed === 0 && x.received === contacts.length &&
        counts(x,'added','duplicates'), {listId:checkId(data.listId),contacts,
          purpose:purpose(data.purpose) === 'transactional' ? 'transactional' : undefined})
    },
    move: async (data: Membership & {destinationListId: string}) => {
      input(data.listId !== data.destinationListId, 'Choose a different destination')
      return this.#membership('move',data,checkId(data.destinationListId))
    },
    remove: async (data: Membership) => this.#membership('remove',data)
  }
  #membership(action: 'move' | 'remove', data: Membership, destinationListId?: string) {
    const contacts = batch(data.emails).map(email => ({email:address(email)}))
    return this.#request<MembershipResult>('contacts', x => x.creditsUsed === 0 && x.received === contacts.length &&
      counts(x,'added','removed','skipped') && typeof x.validationPending === 'boolean',
      {action, listId:checkId(data.listId), purpose:purpose(data.purpose), contacts, destinationListId},
      ticket(data.idempotencyKey))
  }
}
