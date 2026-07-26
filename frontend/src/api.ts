const API = import.meta.env.VITE_API_URL || 'http://localhost:8000'

async function req<T = any>(path: string, init?: RequestInit, retries = 1): Promise<T> {
  const token = localStorage.getItem('footageos_token')
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string> || {}),
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }
  try {
    const res = await fetch(`${API}${path}`, { ...init, headers })
    if (!res.ok) {
      const errText = await res.text()
      try {
        const parsed = JSON.parse(errText)
        const msg = typeof parsed.detail === 'string'
          ? parsed.detail
          : Array.isArray(parsed.detail)
            ? parsed.detail.map((e: any) => e.msg || JSON.stringify(e)).join(', ')
            : (parsed.detail ? JSON.stringify(parsed.detail) : errText)
        throw new Error(msg)
      } catch (e: any) {
        if (e instanceof Error && e.message && e.message !== errText) throw e
        throw new Error(errText)
      }
    }
    return res.json()
  } catch (err: any) {
    if (retries > 0 && err.name === 'TypeError') {
      await new Promise(r => setTimeout(r, 500))
      return req<T>(path, init, retries - 1)
    }
    throw err
  }
}

// ── Auth ────────────────────────────────────────────────────────────────────

export async function apiLogin(email: string, password: string) {
  return req<{ access_token: string; token_type: string; user: any }>('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
}

export async function apiGetMe() {
  return req<{ authenticated: boolean; user: any }>('/api/auth/me')
}

export async function apiGetCollection() {
  return req<{ id: string; name: string; description?: string }>('/api/collection')
}

// ── Videos ──────────────────────────────────────────────────────────────────

export async function apiListVideos() {
  return req<{ videos: any[] }>('/api/videos')
}

export async function apiUpload(name: string, url: string) {
  return req('/api/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, url }),
  })
}

export async function apiIndex(video_id: string, ocr = false) {
  return req(`/api/index/${video_id}?ocr=${ocr}`, { method: 'POST' })
}

export async function apiGetTranscript(video_id: string) {
  return req<{ video_id: string; transcript: { timestamp: number; text: string }[] }>(`/api/videos/${video_id}/transcript`)
}

export async function apiGetVideoStream(video_id: string) {
  return req<{ video_id: string; stream_url: string | null }>(`/api/videos/${video_id}/stream`)
}

export async function apiGetVideoThumbnail(video_id: string, time = 0) {
  return req<{ video_id: string; thumbnail_url: string | null; time: number }>(
    `/api/videos/${video_id}/thumbnail?time=${time}`
  )
}

// ── Search ───────────────────────────────────────────────────────────────────


export async function apiSearch(query: string, video_ids?: string[], taxonomy_tags?: string[]) {
  return req('/api/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, video_ids, taxonomy_tags }),
  })
}

/** Direct clip extraction — bypasses agent pipeline, calls VideoDB search directly */
export async function apiExtractClips(query: string, video_ids?: string[]) {
  const params = new URLSearchParams({ query })
  if (video_ids?.length) params.set('video_ids', video_ids.join(','))
  return req<{ clips: any[]; count: number }>(`/api/clips?${params}`)
}

/** Compile selected clips into a single reel using VideoDB Timeline */
export async function apiCompileReel(clips: any[]) {
  return req<{ stream_url: string; clip_count: number }>('/api/compile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clips }),
  })
}

/** Ask a natural language question about footage */
export async function apiAsk(question: string, video_ids?: string[]) {
  return req<{ question: string; answer: string; sources: any[] }>('/api/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, video_ids }),
  })
}

/** Publish clip or compiled reel to YouTube Shorts, Instagram Reels, or TikTok */
export async function apiPublishToSocial(body: {
  platform: 'youtube_shorts' | 'youtube_video' | 'instagram_reels' | 'instagram_post' | 'tiktok';
  video_url: string;
  title: string;
  description?: string;
  hashtags?: string[];
  privacy?: string;
}) {
  return req<{
    success: boolean;
    post_id: string;
    platform: string;
    platform_name: string;
    post_url: string;
    title: string;
    published_at: string;
    status: string;
    message: string;
  }>('/api/publish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** Returns the SSE URL for streaming search. Use with EventSource. */
export function getSearchStreamUrl(query: string, video_ids?: string[], taxonomy_tags?: string[]): string {
  const params = new URLSearchParams({ query })
  if (video_ids?.length) params.set('video_ids', video_ids.join(','))
  if (taxonomy_tags?.length) params.set('taxonomy_tags', taxonomy_tags.join(','))
  return `${API}/api/search/stream?${params}`
}

// ── Proposals ────────────────────────────────────────────────────────────────

export async function apiListProposals() {
  return req<{ proposals: any[] }>('/api/proposals')
}

export async function apiApprove(proposal_id: string) {
  return req(`/api/proposals/${proposal_id}/approve`, { method: 'POST' })
}

export async function apiReject(proposal_id: string) {
  return req(`/api/proposals/${proposal_id}/reject`, { method: 'POST' })
}

export async function apiReviewerVote(
  proposal_id: string,
  reviewer_id: string,
  decision: 'approved' | 'rejected',
  comment = ''
) {
  return req(`/api/proposals/${proposal_id}/vote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reviewer_id, decision, comment }),
  })
}

export function getReportUrl(proposal_id: string): string {
  return `${API}/api/proposals/${proposal_id}/report`
}

// ── Comments ─────────────────────────────────────────────────────────────────

export async function apiListComments(proposal_id: string) {
  return req<{ comments: any[] }>(`/api/proposals/${proposal_id}/comments`)
}

export async function apiAddComment(proposal_id: string, text: string, author = 'Operator') {
  return req(`/api/proposals/${proposal_id}/comments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, author }),
  })
}

// ── Schedules ────────────────────────────────────────────────────────────────

export async function apiGetSchedules() {
  return req<{ schedules: any[] }>('/api/schedules')
}

export async function apiCreateSchedule(body: {
  name: string; query: string; cron_expr: string; video_ids?: string[]
}) {
  return req('/api/schedules', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export async function apiDeleteSchedule(schedule_id: string) {
  return req(`/api/schedules/${schedule_id}`, { method: 'DELETE' })
}

export async function apiToggleSchedule(schedule_id: string, active: boolean) {
  return req(`/api/schedules/${schedule_id}?active=${active}`, { method: 'PATCH' })
}

// ── Settings ─────────────────────────────────────────────────────────────────

export async function apiGetSettings() {
  return req<Record<string, any>>('/api/settings')
}

export async function apiSaveSettings(settings: Record<string, any>) {
  return req('/api/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  })
}

export async function apiTestSlack() {
  return req<{ success: boolean; message: string }>('/api/settings/test-slack', { method: 'POST' })
}

// ── Analytics ────────────────────────────────────────────────────────────────

export async function apiGetAnalytics() {
  return req<any>('/api/analytics')
}

// ── OAuth ────────────────────────────────────────────────────────────────────

export async function apiOAuthStatus(user_id = 'anonymous') {
  return req<{ accounts: Record<string, { connected: boolean; account_name: string; handle: string; connected_at: string }> }>(
    `/api/oauth/status?user_id=${user_id}`
  )
}

export async function apiOAuthDisconnect(platform: 'youtube' | 'instagram' | 'tiktok', user_id = 'anonymous') {
  return req<{ disconnected: boolean; platform: string }>(
    `/api/oauth/${platform}/disconnect?user_id=${user_id}`,
    { method: 'DELETE' }
  )
}

