import { useState, useRef, useEffect, useCallback } from 'react'
import { useStore } from '../store'
import { apiExtractClips, apiUpload, apiIndex } from '../api'
import { AgentPipeline } from './AgentPipeline'
import { EventCard } from './EventCard'
import {
  Search, Sparkles, ArrowRight, AlertTriangle,
  Share2, Plus, ChevronDown, ChevronUp, Film, Loader2,
  Paperclip, Link2, X, Upload, FolderPlus, Scissors,
  User, Clapperboard, Volume2, Eye, FileText
} from 'lucide-react'
import type { FootageEvent } from '../store'
import { nanoid } from '../utils'
import './SearchPage.css'

const SEARCH_MODES = [
  {
    id: 'audio',
    label: 'Audio & Spoken Words',
    sublabel: 'Search dialogue & spoken words',
    icon: Volume2,
  },
  {
    id: 'visual',
    label: 'Visual Scenes',
    sublabel: 'Search visual actions, objects & scene frames',
    icon: Eye,
  },
  {
    id: 'ocr',
    label: 'On-Screen Text / OCR',
    sublabel: 'Search signs, text & captions shown in video',
    icon: FileText,
  },
]

export function SearchPage() {
  const {
    agentState, setAgentState, addLog, clearLog, agentLog,
    setEvents, events, videos, setActiveTab, currentUser,
    addVideo, updateVideo, currentQuery, setCurrentQuery, activeChatId, addChat, saveChat, collectionName,
    selectedClips, clearSelectedClips,
  } = useStore()

  const [query, setQuery] = useState(currentQuery || '')
  const [activeQueryTitle, setActiveQueryTitle] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [showLog, setShowLog] = useState(true)
  const isRunningRef = useRef(false)
  // Track the last query we actually ran a search for, to avoid double-firing
  const lastSearchedQueryRef = useRef<string>('')
  const [activeModes, setActiveModes] = useState<string[]>(['audio', 'visual', 'ocr'])

  function toggleMode(id: string) {
    setActiveModes(prev =>
      prev.includes(id)
        ? (prev.length > 1 ? prev.filter(m => m !== id) : prev)
        : [...prev, id]
    )
  }

  const runSearch = useCallback(async (q: string) => {
    if (!q.trim() || isRunningRef.current) return
    isRunningRef.current = true
    lastSearchedQueryRef.current = q
    setError(null)
    clearLog()
    setEvents([])
    setShowLog(true) // Auto-open Execution Trace accordion
    setAgentState('searching')
    setActiveQueryTitle(q)
    addChat(q)

    const logList: string[] = []
    const log = (msg: string) => {
      const ts = new Date().toLocaleTimeString('en-US', { hour12: false, minute: '2-digit', second: '2-digit' })
      const line = `[${ts}] ${msg}`
      logList.push(line)
      addLog(line)
    }

    log(`🔍 Initializing semantic search engine for: "${q}"`)
    log(`⚡ Querying Spoken Word & Multimodal Scene Indexes...`)

    try {
      setAgentState('extracting')
      const data = await apiExtractClips(q)
      const clips: FootageEvent[] = data.clips ?? []
      setEvents(clips)
      log(`🎬 Extracted ${clips.length} clip segments matching query`)
      log(`✅ Search complete. Playable HLS stream URLs generated.`)
      setAgentState('done')

      // Save queried clips and execution trace into user chats
      saveChat(q, clips, logList)
    } catch (err: any) {
      setAgentState('error')
      setError(err.message || 'Failed to extract clips')
      log(`❌ Error: ${err.message}`)
    } finally {
      isRunningRef.current = false
    }
  }, [addChat, addLog, clearLog, saveChat, setAgentState, setEvents])

  useEffect(() => {
    if (!currentQuery) return
    // If a saved chat is already loaded (activeChatId set + events already in store),
    // just restore the UI state — do NOT re-run the search.
    if (activeChatId && events.length > 0) {
      setQuery(currentQuery)
      setActiveQueryTitle(currentQuery)
      lastSearchedQueryRef.current = currentQuery
      return
    }
    // Only fire a new search if this is genuinely a new query
    if (currentQuery !== lastSearchedQueryRef.current) {
      setQuery(currentQuery)
      void runSearch(currentQuery)
    }
  }, [currentQuery, activeChatId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Reset local state when New Chat is triggered (store clears query + activeChatId)
  useEffect(() => {
    if (!currentQuery && !activeChatId) {
      setQuery('')
      setActiveQueryTitle('')
      setError(null)
      lastSearchedQueryRef.current = ''
    }
  }, [currentQuery, activeChatId])

  // Inline upload panel state
  const [showUploadPanel, setShowUploadPanel] = useState(false)
  const [uploadMode, setUploadMode] = useState<'url' | 'file'>('url')
  const [uploadUrl, setUploadUrl] = useState('')
  const [uploadName, setUploadName] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const isRunning = agentState === 'searching' || agentState === 'extracting'

  async function handleInlineUpload(videoUrl: string, videoName: string) {
    if (!videoUrl.trim() || uploading) {
      setUploadError('Please provide a valid video URL.')
      return
    }
    setUploadError(null)
    setUploadSuccess(null)
    setUploading(true)

    const tempId = nanoid()
    addVideo({
      id: tempId,
      name: videoName || 'Uploaded Video',
      url: videoUrl,
      indexed: false,
      indexing: false,
      upload_time: new Date().toISOString(),
    })

    try {
      const result = await apiUpload(videoName || 'Uploaded Video', videoUrl)
      const realId = result.video_id ?? tempId
      updateVideo(tempId, { id: realId, name: result.name ?? videoName ?? 'Uploaded Video', indexing: true })
      await apiIndex(realId, false)
      updateVideo(realId, { indexed: true, indexing: false })
      setUploadSuccess(`"${videoName || 'Video'}" uploaded & indexed! Ready to query.`)
      setUploadUrl('')
      setUploadName('')
      setTimeout(() => {
        setShowUploadPanel(false)
        setUploadSuccess(null)
      }, 2500)
    } catch (e: any) {
      setUploadError(e.message ?? 'Upload failed')
      updateVideo(tempId, { indexing: false })
    } finally {
      setUploading(false)
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const objectUrl = URL.createObjectURL(file)
    const fileName = file.name.replace(/\.[^/.]+$/, '')
    void handleInlineUpload(objectUrl, fileName)
  }

  const collectionOwner = "Your Collections"

  return (
    <div className="search-page vdb-console-page">
      {/* Top Console Bar */}
      <div className="vdb-console-topbar">
        <div className="vdb-collection-name">
          <span>{collectionName}</span>
          {videos.length > 0 && (
            <span className="vdb-video-count-badge">{videos.length} videos</span>
          )}
        </div>
        <div className="vdb-topbar-actions">
          <button
            className="vdb-btn-secondary"
            onClick={() => {
              const url = activeChatId ? `${window.location.origin}${window.location.pathname}#/c/${activeChatId}` : window.location.href
              navigator.clipboard.writeText(url)
              alert(`Copied unique chat link to clipboard:\n${url}`)
            }}
          >
            <Share2 size={14} /> Share
          </button>
          <button className="vdb-btn-primary-orange" onClick={() => setActiveTab('upload')}>
            <Plus size={14} /> Upload media
          </button>
        </div>
      </div>

      {/* Chat-style Query + Upload Bar */}
      <div className="vdb-chat-bar-container">
        <div className={`vdb-chat-bar ${showUploadPanel ? 'panel-open' : ''}`}>
          {/* Inline Upload Panel */}
          {showUploadPanel && (
            <div className="vdb-inline-upload-panel">
              <div className="vdb-upload-panel-header">
                <div className="vdb-upload-mode-tabs">
                  <button
                    className={`vdb-upload-mode-tab ${uploadMode === 'url' ? 'active' : ''}`}
                    onClick={() => setUploadMode('url')}
                  >
                    <Link2 size={13} /> Paste URL
                  </button>
                  <button
                    className={`vdb-upload-mode-tab ${uploadMode === 'file' ? 'active' : ''}`}
                    onClick={() => setUploadMode('file')}
                  >
                    <FolderPlus size={13} /> Upload File
                  </button>
                </div>
                <button className="vdb-close-panel-btn" onClick={() => { setShowUploadPanel(false); setUploadError(null); setUploadSuccess(null) }}>
                  <X size={14} />
                </button>
              </div>

              {uploadMode === 'url' ? (
                <div className="vdb-upload-url-row">
                  <input
                    className="vdb-upload-url-input"
                    placeholder="Paste YouTube, MP4, or HLS URL here…"
                    value={uploadUrl}
                    onChange={(e) => setUploadUrl(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleInlineUpload(uploadUrl, uploadName)}
                    disabled={uploading}
                    autoFocus
                  />
                  <input
                    className="vdb-upload-name-input"
                    placeholder="Video title (optional)"
                    value={uploadName}
                    onChange={(e) => setUploadName(e.target.value)}
                    disabled={uploading}
                  />
                  <button
                    className="vdb-upload-go-btn"
                    onClick={() => handleInlineUpload(uploadUrl, uploadName)}
                    disabled={uploading || !uploadUrl.trim()}
                  >
                    {uploading ? <Loader2 size={14} className="spin" /> : <Upload size={14} />}
                    {uploading ? 'Uploading…' : 'Add Video'}
                  </button>
                </div>
              ) : (
                <div className="vdb-upload-file-zone" onClick={() => fileInputRef.current?.click()}>
                  <input
                    type="file"
                    ref={fileInputRef}
                    accept="video/*"
                    style={{ display: 'none' }}
                    onChange={handleFileChange}
                  />
                  {uploading ? (
                    <>
                      <Loader2 size={24} className="spin" style={{ color: '#ea580c' }} />
                      <span>Uploading & indexing…</span>
                    </>
                  ) : (
                    <>
                      <FolderPlus size={24} style={{ color: '#ea580c' }} />
                      <span>Click to browse or drag a video file</span>
                      <small>.mp4, .mov, .mkv</small>
                    </>
                  )}
                </div>
              )}

              {uploadError && (
                <div className="vdb-upload-feedback vdb-upload-feedback--error">
                  <AlertTriangle size={13} /> {uploadError}
                </div>
              )}
              {uploadSuccess && (
                <div className="vdb-upload-feedback vdb-upload-feedback--success">
                  <Sparkles size={13} /> {uploadSuccess}
                </div>
              )}
            </div>
          )}

          {/* Main Query Input Row */}
          <div className="vdb-query-input-row">
            <button
              className={`vdb-paperclip-btn ${showUploadPanel ? 'active' : ''}`}
              title="Add video to query"
              onClick={() => setShowUploadPanel(v => !v)}
            >
              <Paperclip size={17} />
            </button>

            <Search size={15} className="vdb-search-icon-inner" />

            <input
              className="vdb-chat-input"
              placeholder="Ask anything — e.g. 'find emotional scenes', 'show moments with laughter', 'highlight action sequences'…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && runSearch(query)}
              disabled={isRunning}
            />

            <button
              className={`vdb-send-btn ${isRunning ? 'loading' : ''}`}
              onClick={() => runSearch(query)}
              disabled={isRunning || !query.trim()}
            >
              {isRunning ? (
                <><Loader2 size={14} className="spin" /> Extracting…</>
              ) : (
                <>Extract Clips <ArrowRight size={14} /></>
              )}
            </button>
          </div>

          {/* Multimodal Search Modes Row */}
          <div className="vdb-search-modes-row">
            {SEARCH_MODES.map(mode => {
              const Icon = mode.icon
              const isActive = activeModes.includes(mode.id)
              return (
                <div
                  key={mode.id}
                  className={`vdb-search-mode-pill ${isActive ? 'active' : ''}`}
                  onClick={() => toggleMode(mode.id)}
                  title={`Toggle ${mode.label}`}
                >
                  <div className="vdb-mode-icon-box">
                    <Icon size={14} />
                  </div>
                  <div className="vdb-mode-text">
                    <span className="vdb-mode-title">{mode.label}</span>
                    <span className="vdb-mode-desc">{mode.sublabel}</span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Hint row */}
        <div className="vdb-chat-hint-row">
          <span className="vdb-hint-chip" onClick={() => setQuery('find emotional or touching scenes')}>🎭 Emotional scenes</span>
          <span className="vdb-hint-chip" onClick={() => setQuery('show action sequences')}>⚡ Action sequences</span>
          <span className="vdb-hint-chip" onClick={() => setQuery('highlight funny moments')}>😂 Funny moments</span>
          <span className="vdb-hint-chip" onClick={() => setQuery('show dialogue-heavy scenes')}>💬 Dialogue</span>
          <span className="vdb-hint-chip" onClick={() => { setShowUploadPanel(true); setUploadMode('url') }}>
            <Paperclip size={11} /> Add video URL
          </span>
        </div>
      </div>

      {/* ── ChatGPT Conversational Thread ── */}
      {activeQueryTitle && (
        <div className="vdb-chat-thread">
          {/* User Message Bubble */}
          <div className="vdb-chat-msg vdb-chat-msg--user">
            <div className="vdb-chat-avatar vdb-chat-avatar--user">
              <User size={15} />
            </div>
            <div className="vdb-chat-body">
              <div className="vdb-chat-author-row">
                <span className="vdb-chat-author">YOU</span>
                {activeChatId && (
                  <span
                    className="vdb-chat-address-chip"
                    title="Click to copy unique chat URL address"
                    onClick={() => {
                      const fullUrl = `${window.location.origin}${window.location.pathname}#/c/${activeChatId}`
                      navigator.clipboard.writeText(fullUrl)
                      alert(`Copied unique chat address to clipboard:\n${fullUrl}`)
                    }}
                  >
                    <Link2 size={10} /> #/c/{activeChatId}
                  </span>
                )}
              </div>
              <p className="vdb-chat-text">{activeQueryTitle}</p>
            </div>
          </div>

          {/* AI Agent Response Bubble */}
          <div className="vdb-chat-msg vdb-chat-msg--assistant">
            <div className="vdb-chat-avatar vdb-chat-avatar--assistant">
              <Clapperboard size={15} color="#FFE600" />
            </div>
            <div className="vdb-chat-body">
              <div className="vdb-chat-author-row">
                <span className="vdb-chat-author">CLIPS ENGINE AI</span>
                <span className="vdb-chat-model-badge">Multimodal Agent</span>
              </div>

              {isRunning ? (
                <p className="vdb-chat-text loading">
                  <Loader2 size={14} className="spin" style={{ display: 'inline-block', marginRight: 6 }} />
                  Extracting spoken transcripts and visual scene clips for <strong>"{activeQueryTitle}"</strong>…
                </p>
              ) : error ? (
                <div className="search-error">
                  <AlertTriangle size={14} />
                  <span>{error}</span>
                </div>
              ) : (
                <p className="vdb-chat-text">
                  I analyzed your video collection for <strong>"{activeQueryTitle}"</strong> and extracted{' '}
                  <strong>{events.length} matching clip segment{events.length !== 1 ? 's' : ''}</strong> based on spoken word transcripts and frame-by-frame scene indexing.
                </p>
              )}

              {/* Execution Trace Accordion */}
              <div className="vdb-directors-log-accordion">
                <button className="vdb-log-toggle" onClick={() => setShowLog(!showLog)}>
                  {showLog ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  <span>Execution Trace</span>
                </button>
                {showLog && (
                  <div className="vdb-log-content">
                    <AgentPipeline />
                  </div>
                )}
              </div>

              {/* Extracted Clip Results Grid */}
              {events.length > 0 && (
                <div className="vdb-results-container">
                  <div className="vdb-found-banner">
                    <Sparkles size={16} className="vdb-sparkle-icon" />
                    <span>Extracted {events.length} clips</span>
                    <button
                      className="vdb-act-clips-btn"
                      onClick={() => setActiveTab('act')}
                      title="Open Act editor to compile and edit these clips"
                    >
                      <Scissors size={14} /> Act with clips →
                    </button>
                  </div>

                  <div className="vdb-clips-grid">
                    {events.map((e) => (
                      <EventCard key={e.id} event={e} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Empty state when no clips found */}
      {agentState === 'done' && events.length === 0 && (
        <div className="vdb-empty-state">
          <div className="vdb-empty-inner">
            <Film size={36} className="vdb-empty-icon" />
            <h3>No clips found</h3>
            <p>Make sure your video is uploaded and indexed before searching. Try a different query or check your VideoDB API key.</p>
            <button className="vdb-btn-primary-orange" style={{ marginTop: 16 }} onClick={() => setShowUploadPanel(true)}>
              <Paperclip size={14} /> Add a video to search
            </button>
          </div>
        </div>
      )}

      {/* Footer Banner */}
      <div className="vdb-footer-banner">
        <span>Make magic happen with Clips. <button className="vdb-footer-link" onClick={() => setActiveTab('upload')}>Open full upload page →</button></span>
      </div>

      {/* ── Floating Send-to-Act Banner (shows when clips are selected) ── */}
      {selectedClips.length > 0 && (
        <div className="vdb-send-to-act-bar">
          <Scissors size={16} className="vdb-send-to-act-icon" />
          <span>
            <strong>{selectedClips.length}</strong> clip{selectedClips.length !== 1 ? 's' : ''} selected
          </span>
          <button
            className="vdb-send-to-act-clear"
            onClick={clearSelectedClips}
            title="Clear selection"
          >
            ✕ Clear
          </button>
          <button
            className="vdb-send-to-act-btn"
            onClick={() => {
              setActiveTab('act')
              window.location.hash = '#/act'
            }}
          >
            Compile in Act →
          </button>
        </div>
      )}
    </div>
  )
}
