import { useEffect, useRef } from 'react'
import Hls from 'hls.js'
import { Film } from 'lucide-react'

interface HlsPlayerProps {
  src?: string | null
  poster?: string
  autoPlay?: boolean
  controls?: boolean
  className?: string
  placeholderText?: string
  startTime?: number
}

function getEmbedUrl(url: string, startTime?: number): string {
  try {
    const startSec = startTime && startTime > 0 ? Math.floor(startTime) : 0
    const startParam = startSec > 0 ? `&start=${startSec}&autoplay=1` : '?autoplay=1'

    if (url.includes('youtube.com/watch')) {
      const v = new URL(url).searchParams.get('v')
      return `https://www.youtube.com/embed/${v}${url.includes('?') ? '&' : '?'}${startParam}`
    }
    if (url.includes('youtu.be/')) {
      const id = url.split('youtu.be/')[1]?.split('?')[0]
      return `https://www.youtube.com/embed/${id}?${startParam}`
    }
  } catch {
    // fallback
  }
  return url
}

export function HlsPlayer({
  src,
  poster,
  autoPlay = false,
  controls = true,
  className = '',
  placeholderText = 'No video stream available',
  startTime = 0,
}: HlsPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)

  const isYouTube = src ? (src.includes('youtube.com') || src.includes('youtu.be')) : false
  const isHls = src ? (src.includes('.m3u8') || src.includes('videodb.io')) : false

  useEffect(() => {
    const video = videoRef.current
    if (!video || !src || isYouTube) return

    let hls: Hls | null = null

    if (isHls && Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
      })
      hls.loadSource(src)
      hls.attachMedia(video)
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (startTime > 0) {
          video.currentTime = startTime
        }
        if (autoPlay) {
          video.play().catch(() => {})
        }
      })
    } else if (video.canPlayType('application/vnd.apple.mpegurl') || !isHls) {
      video.src = src
      if (startTime > 0) {
        video.currentTime = startTime
      }
      if (autoPlay) {
        video.play().catch(() => {})
      }
    }

    return () => {
      if (hls) {
        hls.destroy()
      }
    }
  }, [src, isHls, isYouTube, autoPlay, startTime])

  if (!src) {
    return (
      <div className={`vmodal-no-url ${className}`}>
        <Film size={32} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
        <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-secondary)' }}>{placeholderText}</p>
        <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Asset indexed in VideoDB Cloud.</p>
      </div>
    )
  }

  if (isYouTube) {
    return (
      <iframe
        src={getEmbedUrl(src, startTime)}
        className={className || 'vmodal-iframe'}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        title="Video DB Stream"
      />
    )
  }

  return (
    <video
      ref={videoRef}
      poster={poster}
      controls={controls}
      playsInline
      className={className || 'vmodal-video'}
      style={{ width: '100%', height: '100%', objectFit: 'contain' }}
    />
  )
}
