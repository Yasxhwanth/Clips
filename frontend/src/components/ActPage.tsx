import { useState, useEffect, useCallback } from 'react'
import { useStore } from '../store'
import { apiExtractClips, apiCompileReel, apiAsk, apiPublishToSocial, apiOAuthStatus, apiOAuthDisconnect } from '../api'
import { HlsPlayer } from './HlsPlayer'

import {
  Scissors, Film, Sparkles, Loader2, Play, Check,
  Trash2, AlertTriangle, MessageSquare, ChevronRight,
  Zap, PlusCircle, Search, X, Share2, Globe, Send,
  CheckCircle2, ExternalLink, Video, Radio, Clock, KeyRound, UserCheck,
  Youtube, Instagram, Smartphone, Link, Music, PlayCircle, Code
} from 'lucide-react'
import type { FootageEvent } from '../store'
import './ActPage.css'

function fmt(secs: number) {
  const m = Math.floor(secs / 60)
  const s = Math.floor(secs % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

export function ActPage() {
  const {
    events,
    selectedClips, toggleClip, clearSelectedClips,
    compiledReelUrl, setCompiledReelUrl,
    askAnswer, setAskAnswer,
    setActiveTab,
    videos,
    socialAccounts, setSocialAccount,
  } = useStore()

  const [compiling, setCompiling] = useState(false)
  const [compileError, setCompileError] = useState<string | null>(null)
  const [reelSource, setReelSource] = useState<string | null>(null)

  const [askQuestion, setAskQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const [askError, setAskError] = useState<string | null>(null)
  const [askSources, setAskSources] = useState<any[]>([])

  const [searchQ, setSearchQ] = useState('')
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [searchResults, setSearchResults] = useState<FootageEvent[]>([])

  const [activeMode, setActiveMode] = useState<'compose' | 'ask' | 'workflow'>('compose')

  // ── Social Publish Modal State ──
  const [showPublishModal, setShowPublishModal] = useState(false)
  const [targetPlatform, setTargetPlatform] = useState<'youtube_shorts' | 'youtube_video' | 'instagram_reels' | 'instagram_post' | 'tiktok'>('youtube_shorts')
  const [pubTitle, setPubTitle] = useState('')
  const [pubDesc, setPubDesc] = useState('')
  const [pubPrivacy, setPubPrivacy] = useState<'public' | 'unlisted' | 'private'>('private')
  const [publishing, setPublishing] = useState(false)
  const [publishResult, setPublishResult] = useState<any | null>(null)
  const [publishError, setPublishError] = useState<string | null>(null)
  const [pubVideoUrl, setPubVideoUrl] = useState('')

  // ── Real OAuth 2.0 Account Linking ──
  const [showConnectModal, setShowConnectModal] = useState(false)
  const [connectPlatform, setConnectPlatform] = useState<'youtube' | 'instagram' | 'tiktok'>('youtube')
  const [connecting, setConnecting] = useState(false)
  const [connectError, setConnectError] = useState<string | null>(null)

  // Fetch connected OAuth accounts from backend on mount
  const syncOAuthStatus = useCallback(async () => {
    try {
      const res = await apiOAuthStatus('anonymous')
      if (res.accounts) {
        for (const [p, acc] of Object.entries(res.accounts)) {
          if (acc.connected) {
            setSocialAccount(p as any, {
              connected: true,
              account_name: acc.account_name,
              handle: acc.handle,
              connected_at: acc.connected_at,
            })
          }
        }
      }
    } catch (e) {
      // Backend may not have tokens yet
    }
  }, [setSocialAccount])

  useEffect(() => {
    syncOAuthStatus()
  }, [syncOAuthStatus])

  // Listen for popup OAuth postMessage callbacks
  useEffect(() => {
    function handleOAuthMessage(event: MessageEvent) {
      if (!event.data || typeof event.data !== 'object') return
      const { type, platform, account_name, handle, message } = event.data

      if (type === 'oauth_success') {
        setSocialAccount(platform, {
          connected: true,
          account_name,
          handle,
          connected_at: new Date().toISOString(),
        })
        setConnecting(false)
        setShowConnectModal(false)
        setConnectError(null)
      } else if (type === 'oauth_error') {
        setConnectError(message || 'OAuth authorization failed')
        setConnecting(false)
      } else if (type === 'oauth_setup_required') {
        setConnecting(false)
      }
    }
    window.addEventListener('message', handleOAuthMessage)
    return () => window.removeEventListener('message', handleOAuthMessage)
  }, [setSocialAccount])

  function handleOpenConnect(platform: 'youtube' | 'instagram' | 'tiktok') {
    setConnectPlatform(platform)
    setConnectError(null)
    setShowConnectModal(true)
  }

  function handleStartOAuth() {
    setConnecting(true)
    setConnectError(null)
    const url = `/api/oauth/${connectPlatform}/start?user_id=anonymous`
    const width = 600
    const height = 700
    const left = window.screenX + (window.innerWidth - width) / 2
    const top = window.screenY + (window.innerHeight - height) / 2
    window.open(
      url,
      `oauth_${connectPlatform}`,
      `width=${width},height=${height},left=${left},top=${top},status=no,toolbar=no,menubar=no`
    )
  }

  async function handleDisconnect(platform: 'youtube' | 'instagram' | 'tiktok') {
    try {
      await apiOAuthDisconnect(platform, 'anonymous')
    } catch (e) {}
    setSocialAccount(platform, undefined)
  }


  const activePlatformKey: 'youtube' | 'instagram' | 'tiktok' =
    targetPlatform.includes('youtube') ? 'youtube' : targetPlatform.includes('instagram') ? 'instagram' : 'tiktok'
  const currentAccount = socialAccounts[activePlatformKey]

  function handleOpenPublish(videoUrl: string, defaultTitle = 'Highlights Reel') {
    setPubVideoUrl(videoUrl)
    setPubTitle(defaultTitle)
    setPubDesc(`Highlights generated using Clips.\n\n#Clips #AI #Shorts #Reels`)
    setPublishResult(null)
    setPublishError(null)
    setShowPublishModal(true)
  }

  async function handlePublishSubmit() {
    if (!pubTitle.trim() || !pubVideoUrl) return
    setPublishing(true)
    setPublishError(null)
    setPublishResult(null)

    try {
      const res = await apiPublishToSocial({
        platform: targetPlatform,
        video_url: pubVideoUrl,
        title: pubTitle,
        description: pubDesc,
        privacy: pubPrivacy,
      })
      setPublishResult(res)
    } catch (e: any) {
      setPublishError(e.message || 'Publishing failed')
    } finally {
      setPublishing(false)
    }
  }

  // ── Compile Reel ───────────────────────────────────────────────────────
  async function handleCompile() {
    if (!selectedClips.length) return
    setCompiling(true)
    setCompileError(null)
    setCompiledReelUrl(null)
    setReelSource(null)
    try {
      const res = await apiCompileReel(selectedClips)
      setCompiledReelUrl(res.stream_url)
      setReelSource((res as any).source || 'timeline')
    } catch (e: any) {
      setCompileError(e.message || 'Compile failed')
    } finally {
      setCompiling(false)
    }
  }

  // ── Ask ───────────────────────────────────────────────────────────
  async function handleAsk() {
    if (!askQuestion.trim()) return
    setAsking(true)
    setAskError(null)
    setAskAnswer(null)
    setAskSources([])
    try {
      const res = await apiAsk(askQuestion)
      setAskAnswer(res.answer)
      setAskSources(res.sources || [])
    } catch (e: any) {
      setAskError(e.message || 'Ask failed')
    } finally {
      setAsking(false)
    }
  }

  // ── Quick Search to add clips ────────────────────────────────────
  async function handleSearch() {
    if (!searchQ.trim()) return
    setSearching(true)
    setSearchError(null)
    try {
      const res = await apiExtractClips(searchQ)
      setSearchResults(res.clips ?? [])
    } catch (e: any) {
      setSearchError(e.message || 'Search failed')
    } finally {
      setSearching(false)
    }
  }

  const allClips = [
    // Normalize events from store: map clip_url correctly
    ...events.map(e => ({
      ...e,
      clip_url: e.clip_url || (e as any).stream_url || null,
    })),
    // Merge search results, deduplicating by id, normalizing stream_url→clip_url
    ...searchResults
      .filter(s => !events.some(e => e.id === s.id))
      .map(s => ({
        ...s,
        clip_url: s.clip_url || (s as any).stream_url || null,
      })),
  ]

  return (
    <div className="act-page">
      {/* Header */}
      <div className="act-header">
        <div className="act-header-left">
          <div className="act-title-row">
            <Scissors size={22} className="act-scissors-icon" />
            <div>
              <h1 className="act-title">Act — Programmable Editing & Publishing</h1>
              <p className="act-subtitle">Compose clips · Extract answers · Post to YouTube &amp; Instagram</p>
            </div>
          </div>
        </div>
        <div className="act-header-right">
          {selectedClips.length > 0 && (
            <span className="act-selected-badge">
              {selectedClips.length} clip{selectedClips.length !== 1 ? 's' : ''} selected
            </span>
          )}
          <button className="act-btn-ghost" onClick={() => setActiveTab('search')}>
            ← Back to Search
          </button>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="act-mode-tabs">
        <button
          className={`act-mode-tab ${activeMode === 'compose' ? 'active' : ''}`}
          onClick={() => setActiveMode('compose')}
        >
          <Film size={15} /> Compose Reel
        </button>
        <button
          className={`act-mode-tab ${activeMode === 'ask' ? 'active' : ''}`}
          onClick={() => setActiveMode('ask')}
        >
          <MessageSquare size={15} /> Extract Answers
        </button>
        <button
          className={`act-mode-tab ${activeMode === 'workflow' ? 'active' : ''}`}
          onClick={() => setActiveMode('workflow')}
        >
          <Zap size={15} /> Workflows &amp; Publish
        </button>
      </div>

      <div className="act-body">
        {/* ── LEFT: Clip Library ── */}
        <div className="act-clip-library">
          <div className="act-section-header">
            <span className="act-section-title">
              <PlusCircle size={14} /> Clip Library
            </span>
            {selectedClips.length > 0 && (
              <button className="act-clear-btn" onClick={clearSelectedClips}>
                <Trash2 size={12} /> Clear
              </button>
            )}
          </div>

          {/* Quick add search */}
          <div className="act-search-bar">
            <Search size={13} className="act-search-icon" />
            <input
              className="act-search-input"
              placeholder="Search footage to add clips…"
              value={searchQ}
              onChange={e => setSearchQ(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSearch()}
            />
            <button
              className="act-search-go"
              onClick={handleSearch}
              disabled={searching}
            >
              {searching ? <Loader2 size={13} className="spin" /> : <ChevronRight size={13} />}
            </button>
          </div>
          {searchError && <div className="act-inline-error"><AlertTriangle size={12}/> {searchError}</div>}

          {/* Clip grid */}
          <div className="act-clip-grid">
            {allClips.length === 0 ? (
              <div className="act-empty-clips">
                <Film size={28} />
                <p>Search for clips above,<br/>or go back to the search tab.</p>
              </div>
            ) : (
              allClips.map(clip => {
                const sel = selectedClips.some(c => c.id === clip.id)
                return (
                  <div
                    key={clip.id}
                    className={`act-clip-card ${sel ? 'selected' : ''}`}
                    onClick={() => toggleClip(clip)}
                  >
                    {/* Thumbnail */}
                    <div className="act-clip-thumb">
                      {clip.thumbnail_url ? (
                        <img src={clip.thumbnail_url} alt={clip.source_video_name} />
                      ) : (
                        <div className="act-clip-thumb-placeholder">
                          <Film size={16} />
                        </div>
                      )}
                      <div className="act-clip-duration">{fmt(clip.timestamp_start)}–{fmt(clip.timestamp_end)}</div>
                      {sel && (
                        <div className="act-clip-check">
                          <Check size={12} />
                        </div>
                      )}
                    </div>
                    <div className="act-clip-meta">
                      <div className="act-clip-title-row">
                        <span className="act-clip-name" title={clip.source_video_name}>{clip.source_video_name}</span>
                        {clip.clip_url && (
                          <button
                            className="act-clip-share-icon"
                            title="Publish clip to YouTube/Instagram"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleOpenPublish(clip.clip_url!, clip.scene_description?.slice(0, 40) || clip.source_video_name)
                            }}
                          >
                            <Share2 size={11} />
                          </button>
                        )}
                      </div>
                      <span className="act-clip-desc" title={clip.scene_description}>
                        {clip.scene_description?.slice(0, 60)}{clip.scene_description?.length > 60 ? '…' : ''}
                      </span>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>

        {/* ── RIGHT: Work Panel ── */}
        <div className="act-work-panel">
          {/* ── COMPOSE MODE ── */}
          {activeMode === 'compose' && (
            <div className="act-compose-panel">
              <h2 className="act-panel-title"><Film size={16} /> Compose Reel</h2>
              <p className="act-panel-desc">
                Select clips from the library, then compile them into a single playable reel using Timeline API.
              </p>

              {/* Selected clips queue */}
              <div className="act-queue">
                {selectedClips.length === 0 ? (
                  <div className="act-queue-empty">
                    <Scissors size={22} />
                    <span>Select clips from the library to build your reel</span>
                  </div>
                ) : (
                  <div className="act-queue-list">
                    {selectedClips.map((clip, i) => (
                      <div key={clip.id} className="act-queue-item">
                        <span className="act-queue-num">{i + 1}</span>
                        <div className="act-queue-thumb">
                          {clip.thumbnail_url
                            ? <img src={clip.thumbnail_url} alt="" />
                            : <Film size={14} />}
                        </div>
                        <div className="act-queue-info">
                          <span className="act-queue-vname">{clip.source_video_name}</span>
                          <span className="act-queue-ts">{fmt(clip.timestamp_start)} → {fmt(clip.timestamp_end)}</span>
                        </div>
                        <button className="act-queue-remove" onClick={e => { e.stopPropagation(); toggleClip(clip) }}>
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                className="act-compile-btn"
                onClick={handleCompile}
                disabled={compiling || selectedClips.length === 0}
              >
                {compiling
                  ? <><Loader2 size={15} className="spin" /> Compiling reel…</>
                  : <><Sparkles size={15} /> Compile {selectedClips.length > 0 ? `${selectedClips.length} clips` : 'Reel'}</>
                }
              </button>

              {compileError && (
                <div className="act-error-box">
                  <AlertTriangle size={14} /> {compileError}
                </div>
              )}

              {/* Compiled reel player & publish action */}
              {compiledReelUrl && (
                <div className="act-reel-player">
                  <div className="act-reel-header">
                    <Play size={14} className="act-play-icon" />
                    <span>Compiled Reel — {selectedClips.length} clips</span>
                    {reelSource === 'demo' && (
                      <span className="act-reel-source-badge demo">Demo stream</span>
                    )}
                    {reelSource === 'clip_fallback' && (
                      <span className="act-reel-source-badge fallback">First clip preview</span>
                    )}
                    {reelSource === 'timeline' && (
                      <span className="act-reel-source-badge timeline">Timeline compiled</span>
                    )}
                  </div>
                  <HlsPlayer src={compiledReelUrl} />
                  <div className="act-reel-actions">
                    <a
                      href={compiledReelUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="act-reel-link"
                    >
                      Open stream URL ↗
                    </a>
                    <button
                      className="act-publish-reel-btn"
                      onClick={() => handleOpenPublish(compiledReelUrl, `Highlights Reel (${selectedClips.length} Clips)`)}
                    >
                      <Share2 size={14} /> Post to YouTube / Instagram
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── ASK MODE ── */}
          {activeMode === 'ask' && (
            <div className="act-ask-panel">
              <h2 className="act-panel-title"><MessageSquare size={16} /> Extract Answers</h2>
              <p className="act-panel-desc">
                Ask any question about your footage. Clips searches the indexed transcripts and scenes to extract a precise answer.
              </p>

              <div className="act-ask-input-row">
                <input
                  className="act-ask-input"
                  placeholder="e.g. What did the speaker say about the product launch?"
                  value={askQuestion}
                  onChange={e => setAskQuestion(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleAsk()}
                  disabled={asking}
                />
                <button className="act-ask-btn" onClick={handleAsk} disabled={asking || !askQuestion.trim()}>
                  {asking ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
                  {asking ? 'Searching…' : 'Extract'}
                </button>
              </div>

              {askError && (
                <div className="act-error-box">
                  <AlertTriangle size={14} /> {askError}
                </div>
              )}

              {askAnswer && (
                <div className="act-answer-box">
                  <div className="act-answer-label">
                    <Sparkles size={13} /> AI Answer
                    <button
                      className="act-answer-copy-btn"
                      title="Copy answer"
                      onClick={() => { navigator.clipboard.writeText(askAnswer); }}
                    >
                      Copy
                    </button>
                  </div>
                  <p className="act-answer-text">{askAnswer}</p>

                  {askSources.length > 0 && (
                    <div className="act-sources">
                      <span className="act-sources-label">Source clips:</span>
                      <div className="act-sources-grid">
                        {askSources.map((src, i) => (
                          <div key={i} className="act-source-card">
                            {src.thumbnail_url
                              ? <img src={src.thumbnail_url} alt={src.video_name} className="act-source-thumb" />
                              : <div className="act-source-thumb-placeholder"><Film size={14}/></div>
                            }
                            <div className="act-source-info">
                              <span className="act-source-name">{src.video_name || 'Video'}</span>
                              {src.timestamp_start != null && (
                                <span className="act-source-ts">@ {fmt(src.timestamp_start)}</span>
                              )}
                            </div>
                            {src.clip_url && (
                              <button
                                className="act-source-share"
                                title="Post to YouTube/Instagram"
                                onClick={() => handleOpenPublish(src.clip_url, `Clip from ${src.video_name || 'Footage'}`)}
                              >
                                <Share2 size={11} />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Suggested questions */}
              {!askAnswer && (
                <div className="act-suggested">
                  <span className="act-suggested-label">Try asking:</span>
                  <div className="act-suggested-chips">
                    {[
                      'What are the key topics discussed?',
                      'Who are the main speakers?',
                      'What decisions were made?',
                      'Summarize this footage in 3 bullets.',
                      'What actions were recommended?',
                    ].map(q => (
                      <button key={q} className="act-suggested-chip" onClick={() => setAskQuestion(q)}>
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── WORKFLOW MODE ── */}
          {activeMode === 'workflow' && (
            <div className="act-workflow-panel">
              <h2 className="act-panel-title"><Zap size={16} /> Trigger Workflows &amp; Linked Accounts</h2>
              <p className="act-panel-desc">
                Manage your connected YouTube &amp; Instagram channels, post clips, and trigger automated editing reels.
              </p>

              {/* Connected Accounts Manager Box */}
              <div className="act-accounts-manager-card">
                <div className="act-acc-header">
                  <UserCheck size={16} className="act-acc-ic" />
                  <span>Linked Social Channels (OAuth 2.0)</span>
                </div>
                <div className="act-acc-list">
                  <div className="act-acc-row">
                    <span className="act-acc-platform">
                      <Youtube size={16} style={{ color: '#FF0000', flexShrink: 0 }} /> YouTube Shorts &amp; Videos
                    </span>
                    {socialAccounts.youtube?.connected ? (
                      <div className="act-acc-status connected">
                        <span>{socialAccounts.youtube.handle}</span>
                        <button className="act-unlink-sm-btn" onClick={() => handleDisconnect('youtube')}>Unlink</button>
                      </div>
                    ) : (
                      <button className="act-link-sm-btn" onClick={() => handleOpenConnect('youtube')}>
                        + Connect YouTube
                      </button>
                    )}
                  </div>

                  <div className="act-acc-row">
                    <span className="act-acc-platform">
                      <Instagram size={16} style={{ color: '#E4405F', flexShrink: 0 }} /> Instagram Reels &amp; Posts
                    </span>
                    {socialAccounts.instagram?.connected ? (
                      <div className="act-acc-status connected">
                        <span>{socialAccounts.instagram.handle}</span>
                        <button className="act-unlink-sm-btn" onClick={() => handleDisconnect('instagram')}>Unlink</button>
                      </div>
                    ) : (
                      <button className="act-link-sm-btn" onClick={() => handleOpenConnect('instagram')}>
                        + Connect Instagram
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="act-workflow-grid">
                <WorkflowCard
                  icon={<Smartphone size={20} style={{ color: '#000' }} />}
                  title="Post to YouTube / Instagram"
                  desc="Publish compiled video clips to YouTube Shorts or Instagram Reels with AI captions"
                  action="Publish Video"
                  onClick={() => {
                    if (compiledReelUrl) {
                      handleOpenPublish(compiledReelUrl, 'Compiled Reel')
                    } else if (allClips.length > 0) {
                      // Find first clip with a URL
                      const clipWithUrl = allClips.find(c => c.clip_url)
                      if (clipWithUrl?.clip_url) {
                        handleOpenPublish(clipWithUrl.clip_url, clipWithUrl.scene_description?.slice(0, 40) || 'Video Clip')
                      } else {
                        setActiveMode('compose')
                      }
                    } else {
                      setActiveMode('compose')
                    }
                  }}
                />
                <WorkflowCard
                  icon={<Film size={20} style={{ color: '#000' }} />}
                  title="Build Highlight Reel"
                  desc="Select clips → compile into a shareable HLS reel"
                  action="Compose Reel"
                  onClick={() => setActiveMode('compose')}
                />
                <WorkflowCard
                  icon={<Search size={20} style={{ color: '#000' }} />}
                  title="Answer Extraction"
                  desc="Ask questions, get precise answers from indexed footage"
                  action="Ask Footage"
                  onClick={() => setActiveMode('ask')}
                />
                <WorkflowCard
                  icon={<Link size={20} style={{ color: '#000' }} />}
                  title="Export Clip URLs"
                  desc="Get direct stream URLs for selected clips to embed in your app"
                  action="Copy URLs"
                  onClick={() => {
                    const urls = selectedClips.map(c => c.clip_url).filter(Boolean).join('\n')
                    if (urls) {
                      navigator.clipboard.writeText(urls)
                      alert(`Copied ${selectedClips.length} clip URLs to clipboard!`)
                    } else {
                      alert('Select clips first to copy their stream URLs.')
                    }
                  }}
                />
              </div>

              <div className="act-api-box">
                <div className="act-api-header">
                  <span className="act-api-label"><Code size={14} /> Publish API Request</span>
                </div>
                <pre className="act-api-code">{`POST /api/publish
{
  "platform": "youtube_shorts", // or "instagram_reels"
  "video_url": "https://stream.videodb.io/...",
  "title": "Highlight Scene",
  "description": "#Shorts #AI #Clips",
  "privacy": "public"
}`}</pre>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Social Publishing Modal ── */}
      {showPublishModal && (
        <div className="act-modal-overlay" onClick={() => setShowPublishModal(false)}>
          <div className="act-modal-card" onClick={e => e.stopPropagation()}>
            <div className="act-modal-header">
              <div className="act-modal-title">
                <Share2 size={18} className="act-modal-icon" />
                <span>Post to Social Media</span>
              </div>
              <button className="act-modal-close" onClick={() => setShowPublishModal(false)}>
                <X size={16} />
              </button>
            </div>

            {/* Platform Select */}
            <div className="act-platform-grid">
              <button
                className={`act-platform-btn ${targetPlatform === 'youtube_shorts' ? 'active youtube' : ''}`}
                onClick={() => setTargetPlatform('youtube_shorts')}
              >
                <div className="act-platform-badge">9:16</div>
                <span className="act-platform-icon"><Youtube size={18} style={{ color: '#FF0000' }} /></span>
                <span className="act-platform-name">YouTube Shorts</span>
              </button>

              <button
                className={`act-platform-btn ${targetPlatform === 'instagram_reels' ? 'active instagram' : ''}`}
                onClick={() => setTargetPlatform('instagram_reels')}
              >
                <div className="act-platform-badge">9:16</div>
                <span className="act-platform-icon"><Instagram size={18} style={{ color: '#E4405F' }} /></span>
                <span className="act-platform-name">Instagram Reels</span>
              </button>

              <button
                className={`act-platform-btn ${targetPlatform === 'tiktok' ? 'active tiktok' : ''}`}
                onClick={() => setTargetPlatform('tiktok')}
              >
                <div className="act-platform-badge">9:16</div>
                <span className="act-platform-icon"><Music size={18} style={{ color: '#000000' }} /></span>
                <span className="act-platform-name">TikTok</span>
              </button>

              <button
                className={`act-platform-btn ${targetPlatform === 'youtube_video' ? 'active youtube' : ''}`}
                onClick={() => setTargetPlatform('youtube_video')}
              >
                <div className="act-platform-badge">16:9</div>
                <span className="act-platform-icon"><PlayCircle size={18} style={{ color: '#FF0000' }} /></span>
                <span className="act-platform-name">YouTube Video</span>
              </button>
            </div>

            {/* Account Link Status Banner */}
            {currentAccount?.connected ? (
              <div className="act-account-status-box connected">
                <div className="act-acc-info">
                  <CheckCircle2 size={15} className="act-acc-ic" />
                  <span>Linked Channel: <strong>{currentAccount.handle}</strong> ({currentAccount.account_name})</span>
                </div>
                <button className="act-acc-unlink-btn" onClick={() => handleDisconnect(activePlatformKey)}>
                  Unlink
                </button>
              </div>
            ) : (
              <div className="act-account-status-box unlinked">
                <div className="act-acc-info">
                  <AlertTriangle size={14} style={{ color: '#f59e0b' }} />
                  <span>No {activePlatformKey === 'youtube' ? 'YouTube' : activePlatformKey === 'instagram' ? 'Instagram' : 'TikTok'} account linked yet.</span>
                </div>
                <button className="act-acc-link-btn" onClick={() => handleOpenConnect(activePlatformKey)}>
                  + Link Account (OAuth 2.0)
                </button>
              </div>
            )}

            {/* Form Fields */}
            <div className="act-pub-form">
              <div className="act-form-group">
                <label className="act-form-label">Video Title / Caption</label>
                <input
                  className="act-form-input"
                  placeholder="Enter title…"
                  value={pubTitle}
                  onChange={e => setPubTitle(e.target.value)}
                />
              </div>

              <div className="act-form-group">
                <label className="act-form-label">Description &amp; Hashtags</label>
                <textarea
                  className="act-form-textarea"
                  rows={3}
                  placeholder="Write description..."
                  value={pubDesc}
                  onChange={e => setPubDesc(e.target.value)}
                />
                <div className="act-hashtag-chips">
                  {['#Clips', '#AI', '#Viral', '#Shorts', '#Reels', '#Highlights'].map(tag => (
                    <button
                      key={tag}
                      className="act-hashtag-chip"
                      onClick={() => {
                        if (!pubDesc.includes(tag)) {
                          setPubDesc(prev => `${prev.trim()} ${tag}`)
                        }
                      }}
                    >
                      + {tag}
                    </button>
                  ))}
                </div>
              </div>

              <div className="act-form-group">
                <label className="act-form-label">Privacy Setting</label>
                <select
                  className="act-form-select"
                  value={pubPrivacy}
                  onChange={e => setPubPrivacy(e.target.value as any)}
                >
                  <option value="public">🌐 Public (Instant Publish)</option>
                  <option value="unlisted">🔗 Unlisted (Shareable link)</option>
                  <option value="private">🔒 Private (Draft)</option>
                </select>
              </div>

              {publishError && (
                <div className="act-error-box">
                  <AlertTriangle size={14} /> {publishError}
                </div>
              )}

              {publishResult && (
                <div className="act-pub-success-box">
                  <CheckCircle2 size={20} className="act-success-ic" />
                  <div className="act-success-info">
                    <span className="act-success-title">{publishResult.message}</span>
                    <a
                      href={publishResult.post_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="act-success-link"
                    >
                      View on {publishResult.platform_name} <ExternalLink size={12} />
                    </a>
                  </div>
                </div>
              )}

              <div className="act-modal-actions">
                <button className="act-btn-ghost" onClick={() => setShowPublishModal(false)}>
                  Cancel
                </button>
                <button
                  className="act-publish-submit-btn"
                  onClick={handlePublishSubmit}
                  disabled={publishing || !pubTitle.trim()}
                >
                  {publishing ? (
                    <><Loader2 size={15} className="spin" /> Publishing to {targetPlatform.includes('youtube') ? 'YouTube' : 'Instagram'}…</>
                  ) : (
                    <><Send size={15} /> Publish Now</>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── OAuth Account Connect Modal ── */}
      {showConnectModal && (
        <div className="act-modal-overlay" onClick={() => setShowConnectModal(false)}>
          <div className="act-modal-card act-connect-card" onClick={e => e.stopPropagation()}>
            <div className="act-modal-header">
              <div className="act-modal-title">
                <KeyRound size={18} className="act-modal-icon" />
                <span>Link {connectPlatform === 'youtube' ? 'YouTube' : connectPlatform === 'instagram' ? 'Instagram' : 'TikTok'} OAuth</span>
              </div>
              <button className="act-modal-close" onClick={() => setShowConnectModal(false)}>
                <X size={16} />
              </button>
            </div>

            <div className="act-oauth-body">
              {connectError && (
                <div className="act-demo-notice" style={{ background: '#fef2f2', borderColor: '#ef4444' }}>
                  <AlertTriangle size={14} style={{ color: '#dc2626', flexShrink: 0 }} />
                  <span>{connectError}</span>
                </div>
              )}

              <p className="act-oauth-desc">
                Click below to authorize <strong>VidDB / Clips</strong> with your {connectPlatform === 'youtube' ? 'YouTube / Google' : connectPlatform === 'instagram' ? 'Instagram / Meta' : 'TikTok'} account via OAuth 2.0.
              </p>

              <div className="act-oauth-steps">
                <span className="act-oauth-steps-label">OAuth Setup &amp; Requirements:</span>
                <ol className="act-oauth-steps-list">
                  <li>
                    {connectPlatform === 'youtube'
                      ? 'Requires YOUTUBE_CLIENT_ID & YOUTUBE_CLIENT_SECRET in backend/.env'
                      : connectPlatform === 'instagram'
                      ? 'Requires INSTAGRAM_APP_ID & INSTAGRAM_APP_SECRET in backend/.env'
                      : 'TikTok Developer app required'}
                  </li>
                  <li>Clicking authorize opens the official {connectPlatform.toUpperCase()} login popup</li>
                  <li>Tokens are stored securely in SQLite and used for direct video publishing</li>
                </ol>
              </div>

              <button
                className="act-oauth-authorize-btn"
                onClick={handleStartOAuth}
                disabled={connecting}
              >
                {connecting ? (
                  <><Loader2 size={15} className="spin" /> Opening {connectPlatform.toUpperCase()} Sign-in…</>
                ) : (
                  <><Globe size={15} /> Authorize with {connectPlatform === 'youtube' ? 'Google / YouTube' : connectPlatform === 'instagram' ? 'Meta / Instagram' : 'TikTok'} ↗</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}

function WorkflowCard({ icon, title, desc, action, onClick }: {
  icon: React.ReactNode; title: string; desc: string; action: string; onClick: () => void
}) {
  return (
    <div className="act-wf-card">
      <span className="act-wf-icon">{icon}</span>
      <div className="act-wf-content">
        <h3 className="act-wf-title">{title}</h3>
        <p className="act-wf-desc">{desc}</p>
      </div>
      <button className="act-wf-btn" onClick={onClick}>
        {action} <ChevronRight size={13} />
      </button>
    </div>
  )
}
