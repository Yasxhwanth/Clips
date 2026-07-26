import { useState, useRef } from 'react'
import { useStore } from '../store'
import { apiUpload, apiIndex } from '../api'
import {
  Upload, Link2 as LinkIcon, Film, CheckCircle2, Loader2, AlertTriangle,
  FolderPlus, Layers, Shield, Eye, Settings2, Code, ArrowRight, Plus
} from 'lucide-react'
import './UploadPage.css'
import { nanoid } from '../utils'

export function UploadPage() {
  const { videos, addVideo, updateVideo, setSelectedVideoId, collectionName } = useStore()
  const [activeTab, setActiveTab] = useState<'url' | 'file'>('url')
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [facility, setFacility] = useState('')
  const [category, setCategory] = useState<'Safety Walkthrough' | 'Drone Thermal' | 'Meeting Archive' | 'Security CCTV' | 'Inspection'>('Inspection')
  const [camId, setCamId] = useState('')

  const [indexSpoken, setIndexSpoken] = useState(true)
  const [indexScenes, setIndexScenes] = useState(true)
  const [indexOcr, setIndexOcr] = useState(false)

  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [filterQuery, setFilterQuery] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  async function upload(videoUrl: string, videoName: string, demoMeta?: any) {
    if (!videoUrl.trim() || uploading) {
      setError('Please provide a valid video URL or select a video file.')
      return
    }
    setError(null)
    setUploading(true)

    const tempId = nanoid()
    addVideo({
      id: tempId,
      name: videoName || demoMeta?.name || 'Uploaded Video',
      url: videoUrl,
      indexed: false,
      indexing: false,
      upload_time: new Date().toISOString(),
      category: demoMeta?.category || category,
      facility: demoMeta?.facility || facility || undefined,
      camera_id: demoMeta?.cam || camId || undefined,
      indexes: { spoken_words: indexSpoken, scenes: indexScenes, ocr: indexOcr },
      resolution: '1080p',
      file_size: 'N/A',
    })

    try {
      const result = await apiUpload(videoName || 'Uploaded Video', videoUrl)
      const realId = result.video_id ?? tempId
      updateVideo(tempId, {
        id: realId,
        name: result.name ?? videoName ?? 'Uploaded Video',
        indexing: true,
      })

      // Indexing step — pass OCR flag through to the backend
      await apiIndex(realId, indexOcr)
      updateVideo(realId, { indexed: true, indexing: false })
    } catch (e: any) {
      setError(e.message ?? 'Upload failed')
      updateVideo(tempId, { indexing: false })
    } finally {
      setUploading(false)
      setUrl('')
      setName('')
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const objectUrl = URL.createObjectURL(file)
    const fileName = file.name.replace(/\.[^/.]+$/, '')
    setName(fileName)
    setUrl(objectUrl)
    void upload(objectUrl, fileName)
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault()
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    const objectUrl = URL.createObjectURL(file)
    const fileName = file.name.replace(/\.[^/.]+$/, '')
    setName(fileName)
    setUrl(objectUrl)
    void upload(objectUrl, fileName)
  }

  const filteredVideos = videos.filter(v =>
    v.name.toLowerCase().includes(filterQuery.toLowerCase()) ||
    v.id.toLowerCase().includes(filterQuery.toLowerCase())
  )

  const DEMO_PRESETS = [
    {
      name: '3 Idiots — Full College Drama Movie Clip',
      url: 'https://static.videodb.io/demo/3idiots.mp4',
      category: 'Meeting Archive',
    },
    {
      name: 'Big Buck Bunny — Open Source Animation',
      url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
      category: 'Inspection',
    },
  ]

  return (
    <div className="upload-page">
      {/* Header Banner */}
      <div className="upload-header">
        <div className="up-title-block">
          <div className="up-icon-badge">
            <Film size={22} />
          </div>
          <div>
            <h1 className="upload-title">Media Library &amp; VideoDB Asset Index</h1>
            <p className="upload-subtitle">
              Ingest, index, and manage multimodal video assets for instant semantic search.
            </p>
          </div>
        </div>

        <div className="up-stats-bar">
          <div className="up-stat-pill">
            <span className="up-stat-num">{videos.length}</span>
            <span className="up-stat-lbl">Videos Indexed</span>
          </div>
          <div className="up-stat-pill up-stat-pill--cyan">
            <span className="up-stat-num">{collectionName || 'default'}</span>
            <span className="up-stat-lbl">VideoDB Collection</span>
          </div>
        </div>
      </div>

      {/* Main Ingestion Box */}
      <div className="upload-form">
        <div className="up-card-header">
          <FolderPlus size={16} />
          <span>Ingest New Video Asset</span>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="ingest-tabs">
          <button
            className={`ingest-tab ${activeTab === 'url' ? 'active' : ''}`}
            onClick={() => setActiveTab('url')}
          >
            <LinkIcon size={14} />
            Paste Video URL
          </button>
          <button
            className={`ingest-tab ${activeTab === 'file' ? 'active' : ''}`}
            onClick={() => setActiveTab('file')}
          >
            <FolderPlus size={14} />
            Upload Local File
          </button>
        </div>

        {/* Form Controls */}
        {activeTab === 'url' ? (
          <div className="upload-form-row">
            <div className="upload-field">
              <label className="upload-label">Video Title</label>
              <input
                className="input"
                placeholder="e.g. 3 Idiots Movie / Demo Clip"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="upload-field upload-field--grow">
              <label className="upload-label">Video URL (YouTube / Direct MP4 / HLS Link)</label>
              <input
                className="input"
                placeholder="https://www.youtube.com/watch?v=..."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && upload(url, name)}
              />
            </div>
          </div>
        ) : (
          <div
            className="dropzone-box"
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
          >
            <input
              type="file"
              ref={fileInputRef}
              accept="video/*"
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
            <FolderPlus size={32} className="dropzone-icon" />
            <p className="dropzone-title">Drop video file here or click to browse</p>
            <p className="dropzone-sub">Supports .mp4, .mov, .mkv</p>
          </div>
        )}

        {/* Quick Add Demo Preset Buttons */}
        <div className="preset-quick-add">
          <span className="preset-label">Sample Presets:</span>
          {DEMO_PRESETS.map((preset, idx) => (
            <button
              key={idx}
              className="btn btn--secondary btn--sm"
              onClick={() => upload(preset.url, preset.name, { category: preset.category })}
              disabled={uploading}
            >
              <Plus size={12} /> Add "{preset.name.split('—')[0].trim()}"
            </button>
          ))}
        </div>

        {/* Indexing Settings Panel */}
        <div className="ingest-config-panel">
          <div className="ingest-config-title">
            <Settings2 size={13} />
            VideoDB Perception Indexing Tiers
          </div>

          <div className="perception-tiers">
            <label className="checkbox-label">
              <input type="checkbox" checked={indexSpoken} onChange={(e) => setIndexSpoken(e.target.checked)} />
              <span>Audio &amp; Spoken Words (Search dialogue &amp; spoken words)</span>
            </label>
            <label className="checkbox-label">
              <input type="checkbox" checked={indexScenes} onChange={(e) => setIndexScenes(e.target.checked)} />
              <span>Visual Scenes (Search visual actions, objects &amp; scene frames)</span>
            </label>
            <label className="checkbox-label">
              <input type="checkbox" checked={indexOcr} onChange={(e) => setIndexOcr(e.target.checked)} />
              <span>On-Screen Text / OCR (Search signs, text &amp; captions shown in video)</span>
            </label>
          </div>
        </div>

        {/* Submit Action */}
        <div className="ingest-action-row">
          {error && (
            <div className="upload-error">
              <AlertTriangle size={13} />
              {error}
            </div>
          )}
          <button className="btn btn--primary upload-btn" onClick={() => upload(url, name)} disabled={uploading}>
            {uploading ? <Loader2 size={14} className="spin" /> : <ArrowRight size={14} />}
            {uploading ? 'Uploading & Indexing Video…' : 'Upload & Index Video'}
          </button>
        </div>
      </div>

      {/* Media Asset Explorer Section */}
      <div className="asset-library-section">
        <div className="asset-library-header">
          <div className="asset-library-header-left">
            <Layers size={16} />
            <span>VideoDB Asset Store ({videos.length})</span>
          </div>
          {videos.length > 0 && (
            <input
              className="input asset-search-input"
              placeholder="Search assets by name or ID…"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
            />
          )}
        </div>

        {filteredVideos.length > 0 ? (
          <div className="asset-grid">
            {filteredVideos.map((v) => (
              <div key={v.id} className="asset-card">
                <div className="asset-card-top">
                  <div className="asset-card-icon">
                    <Film size={18} />
                  </div>
                  <div className="asset-card-info">
                    <p className="asset-name-text" title={v.name}>{v.name}</p>
                    <p className="asset-id-text mono">{v.id}</p>
                  </div>
                </div>

                <div className="asset-card-meta">
                  <span className="badge badge--yellow">{v.category || 'Video'}</span>
                  <div className="asset-index-badges">
                    <span className="badge badge--lime">Spoken</span>
                    <span className="badge badge--lime">Scenes</span>
                  </div>
                </div>

                <div className="asset-card-bottom">
                  {v.indexing ? (
                    <span className="badge badge--amber">
                      <Loader2 size={10} className="spin" /> Indexing
                    </span>
                  ) : (
                    <span className="badge badge--lime">
                      <CheckCircle2 size={10} /> Ready
                    </span>
                  )}
                  <button className="btn btn--secondary btn--sm" onClick={() => setSelectedVideoId(v.id)}>
                    <Eye size={12} /> Inspect Asset
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="asset-empty">
            <Film size={28} style={{ color: '#000000', marginBottom: 8 }} />
            <p style={{ fontSize: 14, fontWeight: 900, textTransform: 'uppercase' }}>No video assets found</p>
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Use the form above to upload or add a demo video dataset.</p>
          </div>
        )}
      </div>
    </div>
  )
}
