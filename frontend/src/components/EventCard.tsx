import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../store'
import type { FootageEvent } from '../store'
import { Maximize2, Play, Video, Clock, Scissors, Check, Share2, ArrowRight } from 'lucide-react'
import { HlsPlayer } from './HlsPlayer'
import './EventCard.css'

function fmtDuration(event: FootageEvent): string {
  if (event.duration_fmt) return event.duration_fmt
  const secs = Math.max(1, Math.round(event.timestamp_end - event.timestamp_start))
  const m = Math.floor(secs / 60)
  const s = secs % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function fmtTimestamp(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function EventCard({ event }: { event: FootageEvent }) {
  const { selectedClips, toggleClip, setActiveTab } = useStore()
  const [playing, setPlaying] = useState(false)
  const [imgError, setImgError] = useState(false)
  const durationStr = fmtDuration(event)
  const videoTitle = event.source_video_name || 'Video Clip'
  const isSelected = selectedClips.some(c => c.id === event.id)

  const hasThumb = event.thumbnail_url && !imgError

  return (
    <>
      <div className={`vdb-clip-card ${isSelected ? 'vdb-clip-card--selected' : ''}`} onClick={() => setPlaying(true)}>
        {/* Thumbnail Container */}
        <div className="vdb-thumb-wrap">
          {hasThumb ? (
            <img
              src={event.thumbnail_url!}
              alt={videoTitle}
              className="vdb-thumb-img"
              onError={() => setImgError(true)}
            />
          ) : (
            <div className="vdb-thumb-placeholder">
              <div className="vdb-thumb-placeholder-inner">
                <Video size={28} />
                <span className="vdb-thumb-placeholder-title">{videoTitle}</span>
                {event.timestamp_start > 0 && (
                  <span className="vdb-thumb-placeholder-ts">
                    <Clock size={10} /> @ {fmtTimestamp(event.timestamp_start)}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Hover play overlay */}
          <div className="vdb-thumb-overlay">
            <div className="vdb-play-btn">
              <Play size={20} fill="currentColor" />
            </div>
          </div>

          {/* Duration badge bottom-left */}
          <div className="vdb-duration-badge mono">
            {durationStr}
          </div>

          {/* Select for Reel button top-right */}
          <button
            className={`vdb-reel-select-btn ${isSelected ? 'selected' : ''}`}
            title={isSelected ? "Remove from Reel" : "Add to Reel"}
            onClick={(e) => {
              e.stopPropagation()
              toggleClip(event)
            }}
          >
            {isSelected ? <Check size={12} /> : <Scissors size={12} />}
          </button>

          {/* Expand / Stream button bottom-right */}
          <button
            className="vdb-expand-btn"
            title="Play VideoDB Scene Clip"
            onClick={(e) => {
              e.stopPropagation()
              setPlaying(true)
            }}
          >
            <Maximize2 size={13} />
          </button>
        </div>

        {/* Title & Info below thumbnail */}
        <div className="vdb-clip-info">
          <div className="vdb-clip-title-row">
            <span className="vdb-clip-title">{videoTitle}</span>
          </div>
          {event.scene_description && (
            <span className="vdb-clip-desc" title={event.scene_description}>
              {event.scene_description}
            </span>
          )}
          {event.timestamp_start > 0 && (
            <span className="vdb-clip-ts mono">
              <Clock size={10} /> {fmtTimestamp(event.timestamp_start)} → {fmtTimestamp(event.timestamp_end)}
            </span>
          )}
        </div>
      </div>

      {/* Standalone Player Modal */}
      {playing && createPortal(
        <div className="vmodal-backdrop" onClick={(e) => { e.stopPropagation(); setPlaying(false) }}>
          <div className="vmodal-card vdb-clip-modal" onClick={(e) => e.stopPropagation()}>
            <div className="vmodal-header">
              <h3 className="vmodal-title">
                {videoTitle} <span className="mono text-muted">({durationStr})</span>
              </h3>
              <button className="vmodal-close btn btn--icon" onClick={() => setPlaying(false)}>
                ✕
              </button>
            </div>
            <div className="vdb-modal-player">
              <HlsPlayer
                src={event.clip_url}
                autoPlay
                startTime={event.timestamp_start}
                placeholderText={`Streaming ${videoTitle} scene clip`}
              />
            </div>
            {event.scene_description && (
              <p className="vdb-modal-caption">{event.scene_description}</p>
            )}
            <div className="vdb-modal-meta">
              <span className="mono">⏱ {fmtTimestamp(event.timestamp_start)} → {fmtTimestamp(event.timestamp_end)}</span>
              {event.confidence > 0 && (
                <span className="vdb-modal-conf">
                  {Math.round(event.confidence * 100)}% match
                </span>
              )}
            </div>

            {/* Modal Actions Row */}
            <div className="vdb-modal-actions-row">
              <button
                className={`btn ${isSelected ? 'btn--lime' : 'btn--secondary'} btn--sm`}
                onClick={() => toggleClip(event)}
              >
                {isSelected ? <Check size={12} /> : <Scissors size={12} />}
                {isSelected ? 'Added to Reel' : 'Add to Reel'}
              </button>
              <button
                className="btn btn--primary btn--sm"
                onClick={() => {
                  if (!isSelected) toggleClip(event)
                  setPlaying(false)
                  setActiveTab('act')
                  window.location.hash = '#/act'
                }}
              >
                Open in Act Editor <ArrowRight size={12} />
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  )
}
