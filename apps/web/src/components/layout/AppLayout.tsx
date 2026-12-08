import { useState } from 'react'
import { Outlet, Navigate, useLocation } from 'react-router-dom'
import { motion } from 'motion/react'
import { useAuthStore } from '../../store/authStore'
import Sidebar from './Sidebar'
import TopBar from './TopBar'
import MobileNav from './MobileNav'
import ToastStack from '../ui/Toast'
import FocusMonitor from '../focus/FocusMonitor'
import FeedbackLayer from '../ui/FeedbackLayer'
import { useFeedWebSocket } from '../../hooks/useFeedWebSocket'

export default function AppLayout() {
  const { isAuthenticated, isLoading } = useAuthStore()
  const location = useLocation()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  useFeedWebSocket()

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-screen bg-(--color-bg)">
        <div className="w-8 h-8 border-2 border-(--color-accent) border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  return (
    <div className="flex h-screen overflow-hidden bg-(--color-bg)">
      <ToastStack />
      <FocusMonitor />
      <FeedbackLayer />
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
      />

      <MobileNav />
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <TopBar onMenuToggle={() => setMobileOpen((o) => !o)} />

        <main
          className={`flex-1 ${
            location.pathname.startsWith('/problems') ||
            location.pathname.startsWith('/battles/') ||
            location.pathname.startsWith('/chat')
              ? 'overflow-hidden pb-16 lg:pb-0'
              : 'overflow-y-auto px-4 pt-4 pb-20 md:px-6 md:pt-6 lg:pb-6'
          }`}
        >
          {/* Enter-only page transition. An exit animation (AnimatePresence
              mode="wait") could stall: <Outlet> inside the exiting wrapper
              already renders the new route, which then stayed at opacity 0
              until clicked. Remounting by key with a short fade-in can't stick. */}
          <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className={
                location.pathname.startsWith('/problems') ||
                location.pathname.startsWith('/battles/') ||
                location.pathname.startsWith('/chat')
                  ? 'h-full'
                  : undefined
              }
            >
              <Outlet />
          </motion.div>
        </main>
      </div>
    </div>
  )
}
