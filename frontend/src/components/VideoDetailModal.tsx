import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { apiGetTranscript, apiGetVideoStream } from '../api'
import { HlsPlayer } from './HlsPlayer'
import { X, Film, Clock, Code, CheckCircle2, Shield, Layers } from 'lucide-react'
import './VideoDetailModal.css'

export function VideoDetailModal() {
  const { selectedVideoId, setSelectedVideoId, videos, updateVideo } = useStore()
  const [loadingTranscript, setLoadingTranscript] = useState(false)
  const [streamUrl, setStreamUrl] = useState<string | null>(null)

  const video = videos.find((v) => v.id === selectedVideoId)

  useEffect(() => {
    if (selectedVideoId) {
      setStreamUrl(video?.url || null)
      apiGetVideoStream(selectedVideoId)
        .then((res) => {
          if (res.stream_url) {
            setStreamUrl(res.stream_url)
          }
        })
        .catch(() => {})
    }
  }, [selectedVideoId, video?.url])

  useEffect(() => {
    if (selectedVideoId && video && !video.transcript) {
      setLoadingTranscript(true)
      apiGetTranscript(selectedVideoId)
        .then((res) => {
          if (res.transcript && res.transcript.length > 0) {
            updateVideo(selectedVideoId, { transcript: res.transcript })
          }
        })
        .catch(() => {})
        .finally(() => setLoadingTranscript(false))
    }
  }, [selectedVideoId, video])

  if (!selectedVideoId || !video) return null

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60)
    const s = Math.floor(secs % 60)
    return `${m}:${String(s).padStart(2, '0')}`
  }

  const transcript = video.transcript || []

  return (
    <div className="vmodal-backdrop" onClick={() => setSelectedVideoId(null)}>
      <div className="vmodal-card" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="vmodal-header">
          <div className="vmodal-header-left">
            <div className="vmodal-icon">
              <Film size={18} />
            </div>
            <div>
              <h2 className="vmodal-title">{video.name}</h2>
              <div className="vmodal-meta-row">
                <span className="mono text-muted">ID: {video.id}</span>
                <span className="badge badge--yellow">{video.category || 'Video Asset'}</span>
              </div>
            </div>
          </div>
          <button className="vmodal-close btn btn--icon" onClick={() => setSelectedVideoId(null)}>
            <X size={16} />
          </button>
        </div>

        {/* Content Body */}
        <div className="vmodal-body">
          {/* Main Video & Transcript */}
          <div className="vmodal-main">
            {/* Embedded Player */}
            <div className="vmodal-player-wrap">
              <HlsPlayer
                src={streamUrl || video.url}
                placeholderText="VideoDB Stream Initializing"
                className="vmodal-video"
              />
            </div>


            {/* Structured Metadata Grid */}
            <div className="vmodal-grid">
              <div className="vmodal-info-box">
                <span className="vmodal-box-title">
                  <Shield size={12} /> Source Info
                </span>
                <p className="vmodal-box-val">{video.facility || 'Standard Collection'}</p>
                <span className="vmodal-box-sub">Asset: {video.name}</span>
              </div>

              <div className="vmodal-info-box">
                <span className="vmodal-box-title">
                  <Layers size={12} /> Stream Spec
                </span>
                <p className="vmodal-box-val">{video.resolution || '1080p'}</p>
                <span className="vmodal-box-sub">Size: {video.file_size || 'N/A'}</span>
              </div>

              <div className="vmodal-info-box">
                <span className="vmodal-box-title">
                  <CheckCircle2 size={12} /> VideoDB Indexes
                </span>
                <div className="vmodal-index-tags">
                  <span className={`badge ${video.indexes?.spoken_words !== false ? 'badge--lime' : 'badge--gray'}`}>
                    Spoken Words
                  </span>
                  <span className={`badge ${video.indexes?.scenes !== false ? 'badge--lime' : 'badge--gray'}`}>
                    Scene Index
                  </span>
                </div>

              </div>
            </div>

            {/* Timeline Scrubber */}
            <div className="vmodal-section">
              <div className="vmodal-section-header">
                <Clock size={14} />
                <span>Timeline Scrubber — click markers for context</span>
              </div>

              {transcript.length > 0 ? (
                <>
                  <div className="vmodal-timeline">
                    <div className="timeline-track" />
                    {transcript.map((t, idx, arr) => {
                      const totalDuration = arr[arr.length - 1].timestamp + 30
                      const pct = (t.timestamp / Math.max(totalDuration, 1)) * 100
                      return (
                        <div
                          key={idx}
                          className="timeline-segment"
                          style={{ left: `${pct}%` }}
                          title={`${formatTime(t.timestamp)} — ${t.text.slice(0, 60)}`}
                        >
                          <div className="timeline-tick" />
                          <span className="timeline-stamp mono">{formatTime(t.timestamp)}</span>
                        </div>
                      )
                    })}
                  </div>
                  <div className="vmodal-transcript-list">
                    {transcript.map((t, idx) => (
                      <div key={idx} className="vmodal-transcript-row">
                        <span className="vmodal-t-stamp mono">{formatTime(t.timestamp)}</span>
                        <span className="vmodal-t-text">{t.text}</span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div style={{ padding: '16px 0', color: 'var(--text-muted)', fontSize: 12 }}>
                  {loadingTranscript
                    ? 'Loading transcript from VideoDB…'
                    : 'No transcript or timeline events extracted for this asset yet.'}
                </div>
              )}
            </div>

          </div>

          {/* Sidebar Raw JSON Schema */}
          <div className="vmodal-sidebar">
            <div className="vmodal-section-header">
              <Code size={14} />
              <span>VideoDB Asset JSON Payload</span>
            </div>
            <pre className="vmodal-json mono">
              {JSON.stringify(
                {
                  asset_id: video.id,
                  name: video.name,
                  source_url: video.url,
                  collection: 'default_archive',
                  status: video.indexed ? 'INDEXED' : 'UPLOADING',
                  metadata: {
                    facility: video.facility || 'Unspecified',
                    camera_id: video.camera_id || 'CAM-01',
                    classification: video.classification || 'UNCLASSIFIED',
                    category: video.category || 'Footage Asset',
                    fps: video.fps || 30,
                    resolution: video.resolution || '1920x1080',
                  },
                  indexes: {
                    spoken_word_index: video.indexes?.spoken_words !== false,
                    scene_index: video.indexes?.scenes !== false,
                    ocr_index: video.indexes?.ocr || false,
                  },
                  created_at: video.upload_time,
                },
                null,
                2
              )}
            </pre>
          </div>
        </div>
      </div>
    </div>
  )
}

function getEmbedUrl(url: string): string {
  if (url.includes('watch?v=')) {
    return url.replace('watch?v=', 'embed/')
  }
  if (url.includes('youtu.be/')) {
    return url.replace('youtu.be/', 'youtube.com/embed/')
  }
  return url
}
