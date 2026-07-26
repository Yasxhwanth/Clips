import './App.css'
import { useEffect, useState } from 'react'
import { useStore } from './store'
import { apiListVideos, apiGetMe, apiGetCollection } from './api'
import { SearchPage } from './components/SearchPage'
import { UploadPage } from './components/UploadPage'
import { ActPage } from './components/ActPage'
import { VideoDetailModal } from './components/VideoDetailModal'
import { AuthModal } from './components/AuthModal'
import {
  Home, Film, Plus, Folder, ChevronUp, ChevronDown,
  User, LogOut, Circle, LayoutGrid, Scissors, Clapperboard, Link2, MessageSquare, Trash2,
  PanelLeftClose, PanelLeftOpen
} from 'lucide-react'

const DEMO_ITEMS = [
  {
    icon: Link2,
    title: 'Demo Chat 1',
    query: '',
    chatId: 'chat_1785088055584',
  },
  {
    icon: Link2,
    title: 'Demo Chat 2',
    query: '',
    chatId: 'chat_1785089525523',
  },
]

export default function App() {
  const {
    activeTab, setActiveTab, videos, agentState, setAgentState,
    addVideo, currentUser, setAuth, logout, setAuthModalOpen,
    recentChats, savedChats, activeChatId, setActiveChatId, setCurrentQuery, collectionName, setCollectionName,
    setEvents, loadSavedChat, deleteSavedChat, clearLog,
  } = useStore()

  const [demosOpen, setDemosOpen] = useState(true)
  const [chatsOpen, setChatsOpen] = useState(true)
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    return localStorage.getItem('clips_sidebar_collapsed') === 'true'
  })

  function toggleSidebar() {
    setSidebarCollapsed(prev => {
      const next = !prev
      localStorage.setItem('clips_sidebar_collapsed', String(next))
      return next
    })
  }

  function handleNavigateTab(tab: 'search' | 'act' | 'upload') {
    setActiveTab(tab)
    if (tab === 'act') {
      window.location.hash = '#/act'
    } else if (tab === 'upload') {
      window.location.hash = '#/library'
    } else if (tab === 'search') {
      if (activeChatId) {
        window.location.hash = `#/c/${activeChatId}`
      } else {
        window.location.hash = '#/'
      }
    }
  }

  function handleNewChat() {
    setCurrentQuery('')
    setEvents([])
    setAgentState('idle')
    setActiveChatId(null)
    clearLog()
    setActiveTab('search')
    window.location.hash = '#/'
  }

  function handleSelectChat(chatIdOrQuery: string) {
    loadSavedChat(chatIdOrQuery)
  }

  useEffect(() => {
    const syncHashRoute = () => {
      const hash = window.location.hash
      const matchChat = hash.match(/^#\/c\/(chat_[a-zA-Z0-9_-]+)/) || hash.match(/^#\/c\/(.+)/)
      if (matchChat && matchChat[1]) {
        loadSavedChat(matchChat[1])
        return
      }
      if (hash === '#/act') {
        setActiveTab('act')
        return
      }
      if (hash === '#/library' || hash === '#/upload') {
        setActiveTab('upload')
        return
      }
      if (hash === '#/home' || hash === '#/' || hash === '') {
        setActiveTab('search')
        return
      }
    }
    syncHashRoute()
    window.addEventListener('hashchange', syncHashRoute)
    return () => window.removeEventListener('hashchange', syncHashRoute)
  }, [loadSavedChat, setActiveTab])

  useEffect(() => {
    // Validate user session
    apiGetMe()
      .then(res => {
        if (res.authenticated) setAuth(res.user, localStorage.getItem('footageos_token'))
      })
      .catch(() => {})

    apiGetCollection()
      .then(res => {
        if (res.name) setCollectionName(res.name)
      })
      .catch(() => {})

    apiListVideos()
      .then((videosResult) => {
        for (const video of videosResult.videos ?? []) {
          addVideo({
            id: video.id, name: video.name, url: '',
            indexed: true, indexing: false,
            upload_time: new Date().toISOString(),
          })
        }
      })
      .catch(() => {})
  }, [addVideo, setAuth, setCollectionName])

  function handleRunQuery(queryText: string) {
    setCurrentQuery(queryText)
    setActiveTab('search')
  }

  function handleDemoClick(demo: typeof DEMO_ITEMS[number]) {
    if (demo.chatId) {
      // Navigate to pinned chat by hash — the hashchange listener will load it
      window.location.hash = `#/c/${demo.chatId}`
      setActiveTab('search')
    } else {
      handleRunQuery(demo.query)
    }
  }

  return (
    <div className="app-shell">
      {/* Sidebar */}
      <aside className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''}`}>
        {/* Logo */}
        <div className="vdb-brand-header">
          <div className="vdb-brand-logo">
            <div className="vdb-v-mark" style={{ background: 'linear-gradient(135deg, #ea580c, #f97316)' }}>
              <Clapperboard size={17} color="#ffffff" />
            </div>
            {!sidebarCollapsed && <span className="vdb-brand-text">Clips</span>}
          </div>
          <button
            className="vdb-sidebar-toggle-btn"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </div>

        {/* Nav list */}
        <div className="sidebar-scrollable-content">
          <nav className="sidebar-main-nav">
            <button
              className="vdb-nav-item vdb-new-chat-item"
              onClick={handleNewChat}
              title="New Chat"
            >
              <Plus size={17} />
              {!sidebarCollapsed && <span>New Chat</span>}
            </button>
            <button
              className={`vdb-nav-item ${activeTab === 'search' ? 'active' : ''}`}
              onClick={() => handleNavigateTab('search')}
              title="Home"
            >
              <Home size={17} />
              {!sidebarCollapsed && <span>Home</span>}
            </button>
            <button
              className={`vdb-nav-item ${activeTab === 'act' ? 'active' : ''}`}
              onClick={() => handleNavigateTab('act')}
              title="Act (Editing & Publishing)"
            >
              <Scissors size={17} />
              {!sidebarCollapsed && <span>Act</span>}
            </button>
            <button
              className={`vdb-nav-item ${activeTab === 'upload' ? 'active' : ''}`}
              onClick={() => handleNavigateTab('upload')}
              title="Media Library"
            >
              <Film size={17} />
              {!sidebarCollapsed && <span>Media Library</span>}
            </button>
          </nav>

          {/* Your collections Section */}
          <div className="vdb-sidebar-section">
            <div className="vdb-section-header">
              <span className="vdb-section-title">Your collections</span>
              <button
                className="vdb-section-add-btn"
                title="Upload media to collection"
                onClick={() => setActiveTab('upload')}
              >
                <Plus size={15} />
              </button>
            </div>
            <div
              className={`vdb-collection-item ${activeTab === 'upload' ? 'active' : ''}`}
              onClick={() => setActiveTab('upload')}
            >
              <Folder size={16} className="vdb-folder-ic" />
              <span className="vdb-collection-item-name">{collectionName}</span>
              {videos.length > 0 && (
                <span className="vdb-coll-count">{videos.length}</span>
              )}
            </div>
          </div>

          {/* Demos Section */}
          <div className="vdb-sidebar-section">
            <button
              className="vdb-section-header vdb-section-toggle"
              onClick={() => setDemosOpen(!demosOpen)}
            >
              <span className="vdb-section-title">Demos</span>
              {demosOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>
            {demosOpen && (
              <div className="vdb-section-list">
                {DEMO_ITEMS.map((demo, idx) => {
                  const DemoIcon = demo.icon
                  return (
                    <button
                      key={idx}
                      className={`vdb-subnav-item${demo.chatId ? ' vdb-subnav-item--pinned' : ''}`}
                      title={demo.chatId ? `Open live demo: #/c/${demo.chatId}` : demo.title}
                      onClick={() => handleDemoClick(demo)}
                    >
                      <DemoIcon size={14} className="vdb-demo-ic" />
                      <span className="vdb-subnav-text">{demo.title}</span>
                      {demo.chatId && (
                        <span className="vdb-demo-link-badge">LIVE</span>
                      )}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Your chats Section */}
          <div className="vdb-sidebar-section">
            <div className="vdb-section-header">
              <button
                className="vdb-section-toggle"
                onClick={() => setChatsOpen(!chatsOpen)}
                style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 0 }}
              >
                <span className="vdb-section-title">Your chats</span>
                {chatsOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>
              <button
                className="vdb-section-add-btn"
                title="Start new chat"
                onClick={handleNewChat}
                style={{ marginLeft: 6 }}
              >
                <Plus size={15} />
              </button>
            </div>
            {chatsOpen && (
              <div className="vdb-section-list">
                {savedChats.length > 0 ? (
                  savedChats.map((chat) => (
                    <div key={chat.id} className="vdb-chat-row">
                      <button
                        className={`vdb-subnav-item vdb-chat-row__btn${activeChatId === chat.id ? ' vdb-chat-row__btn--active' : ''}`}
                        title={chat.query}
                        onClick={() => handleSelectChat(chat.id)}
                      >
                        <MessageSquare size={13} className="vdb-chat-ic" />
                        <span className="vdb-subnav-text">{chat.query}</span>
                      </button>
                      <button
                        className="vdb-chat-row__delete"
                        title="Delete chat"
                        onClick={(e) => { e.stopPropagation(); deleteSavedChat(chat.id) }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))
                ) : (
                  <div className="vdb-empty-chats">No recent chats</div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* User profile / Login Widget */}
        <div className="sidebar-user-widget">
          {currentUser ? (
            <div className="user-profile-box">
              <div className="user-profile-info">
                <p className="user-profile-name">{currentUser.name}</p>
              </div>
              <button className="btn btn--icon btn--sm" title="Log Out" onClick={logout}>
                <LogOut size={13} />
              </button>
            </div>
          ) : (
            <button className="btn btn--secondary btn--sm" style={{ width: '100%', justifyContent: 'center' }} onClick={() => setAuthModalOpen(true)}>
              <User size={13} /> Sign In
            </button>
          )}
        </div>

        {/* Agent status */}
        <div className="sidebar-agent">
          <div className={`status-dot ${
            agentState !== 'idle' && agentState !== 'done'
              ? 'status-dot--violet status-dot--pulse'
              : 'status-dot--green'
          }`} />
          <div>
            <p className="sidebar-agent-label">Clips Engine</p>
            <p className="sidebar-agent-state">{agentState.replace(/_/g, ' ')}</p>
          </div>
        </div>
      </aside>

      {/* Main */}
      <div className="app-main">
        {/* Top bar */}
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="vdb-topbar-sidebar-toggle"
              onClick={toggleSidebar}
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
            <LayoutGrid size={14} className="topbar-grid-icon" />
            <span className="topbar-crumb">Clips Studio</span>
            <span className="topbar-sep">/</span>
            <span className="topbar-crumb topbar-crumb--active">
              {activeTab === 'search' ? 'Home' : activeTab === 'act' ? 'Act — Programmable Editing' : activeTab === 'upload' ? 'Media Library' : 'Console'}
            </span>
          </div>
          <div className="topbar-right">
            {activeChatId && activeTab === 'search' && (
              <span
                className="badge badge--yellow"
                style={{ cursor: 'pointer', fontFamily: 'monospace', textTransform: 'lowercase' }}
                title="Click to copy unique chat address"
                onClick={() => {
                  const fullUrl = `${window.location.origin}${window.location.pathname}#/c/${activeChatId}`
                  navigator.clipboard.writeText(fullUrl)
                  alert(`Copied unique chat address to clipboard:\n${fullUrl}`)
                }}
              >
                🔗 #/c/{activeChatId}
              </span>
            )}
            <button className="btn btn--ghost btn--sm" onClick={() => setAuthModalOpen(true)}>
              <User size={12} />
              {currentUser ? currentUser.name : 'Sign In'}
            </button>
            <span className="badge badge--blue">
              <Circle size={7} style={{ fill: 'currentColor' }} />
              Clips
            </span>
          </div>
        </header>

        {/* Page content */}
        <main className="app-content">
          {activeTab === 'search' && <SearchPage />}
          {activeTab === 'act' && <ActPage />}
          {activeTab === 'upload' && <UploadPage />}
        </main>
      </div>
      <VideoDetailModal />
      <AuthModal />
    </div>
  )
}
