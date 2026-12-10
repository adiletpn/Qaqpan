export type Lang = 'ru' | 'kk'

export interface Reason { code: string; text: string; spans?: [number, number][] }
export interface CheckResult {
  verdict: 'scam' | 'suspicious' | 'safe'
  score: number
  scheme: string | null
  scheme_name: string | null
  reasons: Reason[]
  advice: string
  source: 'rules' | 'llm' | 'cache'
  text: string | null
  tip?: string | null
}
export interface Question { id: number; text: string }
export interface TransferView {
  id: string
  ts?: number
  status: 'completed' | 'warning' | 'questions' | 'held' | 'awaiting_family' | 'cancelled' | 'escalated' | 'delayed'
  level: number
  score: number
  amount: number
  account: string
  holder: string
  title: string | null
  message: string | null
  questions: Question[]
  reasons: string[]
  guardian_name: string | null
  balance: number
  release_at?: number | null
  analysis?: DelayAnalysis | null
}
export interface DelayAnalysis { verdict: 'likely_scam' | 'unclear' | 'likely_ok'; title: string; advice: string; reasons: string[]; source: string }
export interface DropProfile { account: string; display: string; holder: string; bank: string; score: number; label: 'drop' | 'watch' | 'ok'; signals: string[]; senders: number; inflow: number; attempts: number; flows?: { name: string; amount: number }[] }
export interface BankItem {
  id: string; ts: number; status: TransferView['status']; score: number; amount: number
  client: { id: string; name: string; age: number; city: string }
  recipient: { display: string; holder: string; bank: string }
  reasons: string[]; unusual_x: number | null; drop: DropProfile; family: string | null; delay: string | null; release_at: number | null
  timeline: { ts: number; text: string }[]; note: { text: string; source: string }; decided_by_bank: string | null
}
export interface BankConsoleData { stats: { saved: number; stopped: number; queue: number; drops: number; checked: number }; queue: BankItem[]; history: BankItem[]; drops: DropProfile[] }
export interface RecipientCheck { status: 'complaints' | 'signals' | 'known' | 'own' | 'clean'; message: string }
export interface FamilyRequest {
  id: string
  ward_name: string
  ward_title: string
  ward_phone: string
  amount: number
  account: string
  holder: string
  headline: string
  explanation: string
  advice: string
  timeline: { ts: number; text: string }[]
  expires_in: number
}
export interface Notice { id: string; ts: number; kind: 'family_request' | 'shield_disable' | 'info'; title: string; body: string; ref: string | null }
export type Shield =
  | { role: 'ward'; guardian_name: string; guardian_title: string; limit: number; active: boolean; disable_at: number | null; codeword?: boolean }
  | { role: 'guardian'; wards: { ward_id: string; name: string; title: string; limit: number; active: boolean; disable_at: number | null }[]; codeword?: boolean }
  | { role: 'none'; codeword?: boolean }
export interface Sms { id: string; sender: string; text: string; sample_id: string | null; ts: number }
export type Purpose = 'family' | 'services' | 'ads' | 'invest' | 'official'
export interface Snapshot {
  epoch: number
  client: { id: string; name: string; short: string; lang: Lang; balance: number; avatar: string; guardian: string | null; phone: string }
  call: { number: string; label: string; answered: boolean; since: number } | null
  sms: Sms[]
  prefill: { account: string; amount: number; note?: string } | null
  nav: { screen: string; seq: number } | null
  transfers: TransferView[]
  family_requests: FamilyRequest[]
  notices: Notice[]
  shield: Shield
  history: { title: string; amount: number; ts: number }[]
  today?: { ts: number; text: string }[]
}
export interface CallVerify { status: 'bank' | 'not_bank' | 'no_call'; title: string; message: string; number: string | null; number_complaints: number }
export interface Sample { id: string; sender: string; text: string; label: Record<Lang, string>; image: string; based_on: string | null }
export interface SchemeCard { id: string; date: string; title: string; how: string; sign: string; source: string }
export interface VictimHelp { steps: string[]; statement: { title: string; body: string }; source: string }
export interface StageEvent { seq: number; ts: number; kind: string; client_id: string | null; text: string; step: string | null; stopped: boolean }
export interface Stage { steps: string[]; stopped: number; saved: number; events: StageEvent[] }

// Presenter key for a public deployment: open /stage?key=... once, it is remembered on this device.
const KEY_STORAGE = 'qaqpan.directorKey'
export function captureDirectorKey() {
  try {
    const k = new URLSearchParams(window.location.search).get('key')
    if (k) localStorage.setItem(KEY_STORAGE, k)
  } catch { /* storage may be unavailable */ }
}
function directorKey(): string | null {
  try { return localStorage.getItem(KEY_STORAGE) } catch { return null }
}

// Self-guided tour (/try): every visitor gets an own demo world on the server (X-Qaqpan-Session),
// so two jurors trying the link at the same time never see each other's transfers.
const SANDBOX = 'qaqpan.sandbox'
let sandbox: string | null = null
export function startSandbox(fresh = false): string {
  try { sandbox = fresh ? null : sessionStorage.getItem(SANDBOX) } catch { /* storage may be unavailable */ }
  if (!sandbox) {
    sandbox = Array.from(crypto.getRandomValues(new Uint8Array(10)), b => (b % 36).toString(36)).join('')
    try { sessionStorage.setItem(SANDBOX, sandbox) } catch { /* in-memory only */ }
  }
  return sandbox
}

async function req<T>(url: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  let r: Response
  const k = directorKey()  // a locked stand (QAQPAN_LOCK=1) accepts actions only from devices that know the key
  const common = { ...(k ? { 'X-Director-Key': k } : {}), ...(sandbox ? { 'X-Qaqpan-Session': sandbox } : {}), ...headers }
  try {
    r = await fetch(url, body === undefined ? { headers: common } : {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...common }, body: JSON.stringify(body),
    })
  } catch {
    throw new Error('Нет связи с сервером')
  }
  if (!r.ok) {
    const err = await r.json().catch(() => ({ detail: r.statusText }))
    throw new Error(typeof err.detail === 'string' ? err.detail : 'Проверьте введённые данные')
  }
  return r.json() as Promise<T>
}

// «Озвучить»: the server reads with one neural voice (Svetlana RU / Aigul KK) on every phone
export async function speechAudio(text: string, lang: Lang): Promise<Blob> {
  const k = directorKey()
  const r = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(k ? { 'X-Director-Key': k } : {}), ...(sandbox ? { 'X-Qaqpan-Session': sandbox } : {}) },
    body: JSON.stringify({ text, lang }),
  })
  if (!r.ok) throw new Error('voice unavailable')
  return r.blob()
}

export const api = {
  phone: (id: string) => req<Snapshot>(`/api/phone/${id}`),
  setLang: (id: string, lang: Lang) => req<{ lang: Lang }>(`/api/phone/${id}/lang/${lang}`, {}),
  answerCall: (id: string) => req(`/api/phone/${id}/call/answer`, {}),
  endCall: (id: string) => req(`/api/phone/${id}/call/end`, {}),
  check: (body: { client_id?: string; text?: string; image_b64?: string; media_type?: string; sample_id?: string; lang: Lang }) =>
    req<CheckResult>('/api/messages/check', body),
  verifyCall: (client_id: string) => req<CallVerify>('/api/calls/verify', { client_id }),
  transfer: (body: { client_id: string; account: string; amount: number; context: { pasted: boolean; app_switches: number; purpose?: Purpose } }) =>
    req<TransferView>('/api/transfers', body),
  answers: (id: string, answers: boolean[]) => req<TransferView>(`/api/transfers/${id}/answers`, { answers }),
  cancel: (id: string) => req<TransferView>(`/api/transfers/${id}/cancel`, {}),
  proceed: (id: string) => req<TransferView>(`/api/transfers/${id}/proceed`, {}),
  delay: (id: string) => req<TransferView>(`/api/transfers/${id}/delay`, {}),
  checkRecipient: (client_id: string, account: string) => req<RecipientCheck>('/api/recipients/check', { client_id, account }),
  health: () => req<{ telegram?: { enabled: boolean; username: string | null } }>('/api/health'),
  bankConsole: () => req<BankConsoleData>('/api/bank/console'),
  bankDecision: (id: string, action: 'release' | 'block') => req<{ status: string }>(`/api/bank/transfers/${id}/decision`, { action }),
  codeword: (client_id: string, agreed: boolean) => req<{ agreed: boolean }>(`/api/family/${client_id}/codeword`, { agreed }),
  family: (rid: string, client_id: string, approve: boolean) =>
    req<{ status: string }>(`/api/family/requests/${rid}/decision`, { client_id, approve }),
  shieldDisable: (wardId: string) => req<{ disable_at: number }>(`/api/family/${wardId}/disable`, {}),
  shieldKeep: (wardId: string) => req<{ disable_at: null }>(`/api/family/${wardId}/keep`, {}),
  noticeSeen: (id: string, nid: string) => req(`/api/phone/${id}/notices/${nid}/seen`, {}),
  complain: (client_id: string, transfer_id: string) => req<{ message: string }>('/api/complaints', { client_id, transfer_id }),
  victim: (client_id: string, lang: Lang, transfer_id?: string, story?: string) =>
    req<VictimHelp>('/api/victim/help', { client_id, lang, transfer_id, story: story || null }),
  schemes: (lang: Lang) => req<SchemeCard[]>(`/api/schemes?lang=${lang}`),
  samples: () => req<Sample[]>('/api/samples'),
  stage: () => req<Stage>('/api/stage'),
  assistant: (client_id: string, lang: Lang, messages: { role: 'user' | 'assistant'; content: string }[]) =>
    req<{ reply: string; source: string }>('/api/assistant', { client_id, lang, messages }),
  director: (action: string) => req(`/api/director/${action}`, {}),
  nativeCall: (id: string, on_call: boolean) => req(`/api/phone/${id}/native-call`, { on_call }),
}

export const money = (n: number) => `${Math.round(n).toLocaleString('ru-RU').replace(/,/g, ' ')} ₸`
