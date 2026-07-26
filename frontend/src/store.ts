import { create } from 'zustand'

export type AgentState =
  | 'idle' | 'searching' | 'extracting' | 'consensus'
  | 'proposing' | 'awaiting_hitl' | 'executing' | 'done' | 'error'

export interface FootageEvent {
  id: string
  timestamp_start: number
  timestamp_end: number
  duration_fmt?: string
  scene_description: string
  transcript_snippet: string
  confidence: number
  severity: 'low' | 'medium' | 'high' | 'critical'
  source_video_id: string
  source_video_name: string
  clip_url: string | null
  thumbnail_url: string | null
  tags: string[]
}


export interface Proposal {
  id: string
  query: string
  events: FootageEvent[]
  compiled_clip_url: string | null
  ai_summary: string
  consensus_votes: { model: string; agreed: boolean; reasoning: string }[]
  consensus_result: 'agreed' | 'locked' | 'pending'
  status: 'pending' | 'approved' | 'rejected'
  created_at: string
  approved_by?: string
  incident_report?: IncidentReport
  workflow_run?: WorkflowRun
  reviewer_votes?: ReviewerVote[]
  requires_reviewers?: number
}

export interface ReviewerVote {
  reviewer_id: string
  decision: 'approved' | 'rejected'
  comment: string
  voted_at: string
}

export interface WorkflowRun {
  id: string
  started_at: string
  completed_at?: string
  steps: { name: string; status: 'completed'; detail: string; completed_at: string }[]
}

export interface IncidentReport {
  id: string
  proposal_id: string
  status: 'created'
  created_at: string
  event_count: number
  highest_severity: FootageEvent['severity'] | null
  evidence_clip_url: string | null
}

export interface UploadedVideo {
  id: string
  name: string
  url: string
  duration?: number
  indexed: boolean
  indexing: boolean
  thumbnail_url?: string
  upload_time: string
  category?: 'Safety Walkthrough' | 'Drone Thermal' | 'Meeting Archive' | 'Security CCTV' | 'Inspection'
  facility?: string
  camera_id?: string
  classification?: 'UNCLASSIFIED' | 'CONFIDENTIAL' | 'RESTRICTED'
  indexes?: { spoken_words: boolean; scenes: boolean; ocr: boolean }
  file_size?: string
  fps?: number
  resolution?: string
  transcript?: { timestamp: number; text: string }[]
}

export interface Comment {
  id: string
  proposal_id: string
  author: string
  text: string
  created_at: string
}

export interface ScheduledScan {
  id: string
  name: string
  query: string
  cron_expr: string
  active: boolean
  created_at: string
  last_run?: string | null
  video_ids?: string[] | null
  last_result?: string | null
}

export interface NotificationSettings {
  slack_webhook_url?: string
  notify_on_created?: boolean
  notify_on_approved?: boolean
  notify_on_rejected?: boolean
  requires_reviewers?: number
}

export interface ConnectedAccount {
  connected: boolean
  account_name: string
  handle: string
  connected_at: string
}

export interface SocialAccounts {
  youtube?: ConnectedAccount
  instagram?: ConnectedAccount
  tiktok?: ConnectedAccount
}

export interface AnalyticsSummary {
  total_proposals: number
  total_events: number
  avg_confidence: number
  approval_rate: number
  severity_breakdown: Record<string, number>
  status_breakdown: Record<string, number>
  top_tags: { tag: string; count: number }[]
  top_videos: { video_id: string; name: string; count: number }[]
  timeline: { date: string; count: number }[]
  recent_proposals: {
    id: string; query: string; status: string; events: number; created_at: string
  }[]
}

export interface SavedChat {
  id: string
  query: string
  events: FootageEvent[]
  agentLog: string[]
  created_at: string
}

export interface User {
  id: string
  email: string
  name: string
  role: 'admin' | 'reviewer' | 'viewer'
  created_at?: string
}

interface AppState {
  /* Auth */
  currentUser: User | null
  token: string | null
  isAuthModalOpen: boolean
  setAuth: (user: User | null, token: string | null) => void
  logout: () => void
  setAuthModalOpen: (open: boolean) => void

  /* Videos */
  videos: UploadedVideo[]
  selectedVideoId: string | null
  setSelectedVideoId: (id: string | null) => void
  addVideo: (v: UploadedVideo) => void
  updateVideo: (id: string, patch: Partial<UploadedVideo>) => void

  /* Agent */
  agentState: AgentState
  agentLog: string[]
  setAgentState: (s: AgentState) => void
  addLog: (msg: string) => void
  clearLog: () => void

  /* Search & Chats */
  currentQuery: string
  setCurrentQuery: (q: string) => void
  activeChatId: string | null
  setActiveChatId: (id: string | null) => void
  recentChats: string[]
  savedChats: SavedChat[]
  addChat: (q: string) => void
  saveChat: (query: string, events: FootageEvent[], agentLog: string[]) => SavedChat
  loadSavedChat: (chatId: string) => void
  deleteSavedChat: (chatId: string) => void

  /* Events */
  events: FootageEvent[]
  setEvents: (e: FootageEvent[]) => void

  /* Proposals */
  proposals: Proposal[]
  addProposal: (p: Proposal) => void
  updateProposal: (id: string, patch: Partial<Proposal>) => void

  /* Comments */
  comments: Record<string, Comment[]>
  setComments: (proposalId: string, comments: Comment[]) => void
  addComment: (comment: Comment) => void

  /* Schedules */
  schedules: ScheduledScan[]
  setSchedules: (s: ScheduledScan[]) => void

  /* Analytics */
  analytics: AnalyticsSummary | null
  setAnalytics: (a: AnalyticsSummary) => void

  /* Act — Clip editing & Social Accounts */
  selectedClips: FootageEvent[]
  toggleClip: (clip: FootageEvent) => void
  clearSelectedClips: () => void
  compiledReelUrl: string | null
  setCompiledReelUrl: (url: string | null) => void
  askAnswer: string | null
  setAskAnswer: (ans: string | null) => void
  socialAccounts: SocialAccounts
  setSocialAccount: (platform: keyof SocialAccounts, account: ConnectedAccount | undefined) => void

  /* UI & Collection */
  collectionName: string
  setCollectionName: (name: string) => void
  activeTab: 'search' | 'proposals' | 'ontology' | 'upload' | 'analytics' | 'settings' | 'audit' | 'act'
  setActiveTab: (t: AppState['activeTab']) => void
  selectedProposal: string | null
  setSelectedProposal: (id: string | null) => void
}

export const useStore = create<AppState>((set) => ({
  currentUser: JSON.parse(localStorage.getItem('footageos_user') || 'null'),
  token: localStorage.getItem('footageos_token'),
  isAuthModalOpen: false,
  setAuth: (user, token) => {
    if (user && token) {
      localStorage.setItem('footageos_user', JSON.stringify(user))
      localStorage.setItem('footageos_token', token)
    } else {
      localStorage.removeItem('footageos_user')
      localStorage.removeItem('footageos_token')
    }
    set({ currentUser: user, token })
  },
  logout: () => {
    localStorage.removeItem('footageos_user')
    localStorage.removeItem('footageos_token')
    set({ currentUser: null, token: null })
  },
  setAuthModalOpen: (open) => set({ isAuthModalOpen: open }),
  videos: [],
  selectedVideoId: null,
  setSelectedVideoId: (id) => set({ selectedVideoId: id }),
  addVideo: (v) => set((s) => ({
    videos: s.videos.some((x) => x.id === v.id) ? s.videos : [...s.videos, v],
  })),
  updateVideo: (id, patch) =>
    set((s) => ({ videos: s.videos.map((v) => (v.id === id ? { ...v, ...patch } : v)) })),

  agentState: 'idle',
  agentLog: [],
  setAgentState: (s) => set({ agentState: s }),
  addLog: (msg) => set((s) => ({ agentLog: [...s.agentLog, msg] })),
  clearLog: () => set({ agentLog: [] }),

  currentQuery: '',
  setCurrentQuery: (q) => set({ currentQuery: q }),
  activeChatId: null,
  setActiveChatId: (id) => set({ activeChatId: id }),
  recentChats: JSON.parse(localStorage.getItem('viddb_chats') || '[]'),
  savedChats: JSON.parse(localStorage.getItem('clips_saved_chats') || '[]'),

  addChat: (q) => set((s) => {
    const trimmed = q.trim()
    if (!trimmed) return s
    const updated = [trimmed, ...s.recentChats.filter(c => c !== trimmed)].slice(0, 10)
    localStorage.setItem('viddb_chats', JSON.stringify(updated))
    return { recentChats: updated }
  }),

  saveChat: (query, events, agentLog) => {
    const trimmed = query.trim()
    const chatId = `chat_${Date.now()}`
    const newChat: SavedChat = {
      id: chatId,
      query: trimmed,
      events,
      agentLog,
      created_at: new Date().toISOString(),
    }
    set((s) => {
      const updated = [newChat, ...s.savedChats.filter(c => c.query.toLowerCase() !== trimmed.toLowerCase())].slice(0, 30)
      localStorage.setItem('clips_saved_chats', JSON.stringify(updated))
      const titles = updated.map(c => c.query)
      localStorage.setItem('viddb_chats', JSON.stringify(titles))
      return { savedChats: updated, recentChats: titles, activeChatId: chatId }
    })
    window.location.hash = `#/c/${chatId}`
    return newChat
  },

  loadSavedChat: (chatIdOrQuery) => set((s) => {
    const target = s.savedChats.find(c => c.id === chatIdOrQuery || c.query === chatIdOrQuery || c.id.endsWith(chatIdOrQuery))
    if (!target) {
      return { currentQuery: chatIdOrQuery, activeTab: 'search' }
    }
    window.location.hash = `#/c/${target.id}`
    return {
      activeChatId: target.id,
      currentQuery: target.query,
      events: target.events || [],
      agentLog: target.agentLog || [],
      agentState: 'done',
      activeTab: 'search',
    }
  }),

  deleteSavedChat: (chatId) => set((s) => {
    const updated = s.savedChats.filter(c => c.id !== chatId && c.query !== chatId)
    localStorage.setItem('clips_saved_chats', JSON.stringify(updated))
    const titles = updated.map(c => c.query)
    localStorage.setItem('viddb_chats', JSON.stringify(titles))
    const nextActive = s.activeChatId === chatId ? null : s.activeChatId
    if (!nextActive) window.location.hash = '#/'
    return { savedChats: updated, recentChats: titles, activeChatId: nextActive }
  }),

  events: [],
  setEvents: (e) => set({ events: e }),

  selectedClips: [],
  toggleClip: (clip) => set((s) => {
    const exists = s.selectedClips.some(c => c.id === clip.id)
    return { selectedClips: exists ? s.selectedClips.filter(c => c.id !== clip.id) : [...s.selectedClips, clip] }
  }),
  clearSelectedClips: () => set({ selectedClips: [] }),
  compiledReelUrl: null,
  setCompiledReelUrl: (url) => set({ compiledReelUrl: url }),
  askAnswer: null,
  setAskAnswer: (ans) => set({ askAnswer: ans }),
  socialAccounts: JSON.parse(localStorage.getItem('clips_social_accounts') || '{}'),
  setSocialAccount: (platform, account) => set((s) => {
    const updated = { ...s.socialAccounts, [platform]: account }
    localStorage.setItem('clips_social_accounts', JSON.stringify(updated))
    return { socialAccounts: updated }
  }),

  proposals: [],
  addProposal: (p) => set((s) => ({
    proposals: s.proposals.some((x) => x.id === p.id) ? s.proposals : [p, ...s.proposals],
  })),
  updateProposal: (id, patch) =>
    set((s) => ({
      proposals: s.proposals.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    })),

  comments: {},
  setComments: (proposalId, comments) =>
    set((s) => ({ comments: { ...s.comments, [proposalId]: comments } })),
  addComment: (comment) =>
    set((s) => ({
      comments: {
        ...s.comments,
        [comment.proposal_id]: [...(s.comments[comment.proposal_id] ?? []), comment],
      },
    })),

  schedules: [],
  setSchedules: (schedules) => set({ schedules }),

  analytics: null,
  setAnalytics: (analytics) => set({ analytics }),

  collectionName: 'Your Collections',
  setCollectionName: (collectionName) => set({ collectionName }),

  activeTab: 'search',
  setActiveTab: (t) => set({ activeTab: t }),
  selectedProposal: null,
  setSelectedProposal: (id) => set({ selectedProposal: id }),
}))
