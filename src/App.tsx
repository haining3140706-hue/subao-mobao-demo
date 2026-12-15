import { useRef } from 'react'
import { useLocation, useNavigate } from 'react-router'
import Dashboard from './pages/Dashboard'
import Workspace from './pages/Workspace'
import Reader from './pages/Reader'
import Toast from './components/Toast'
import { DemoProvider } from '@/store/demo'
import { parseReaderChapter, parseWork, readerPath, workPath } from '@/router'
import type { StepId } from '@/types'

/* ────────────────────────────────────────────────────────────
   路由即导航状态：步骤、章节、阅读端位置全部落在 URL 上，
   所以浏览器后退可用，刷新页面也能回到原处（数据由 DemoStore 重置）。
   ──────────────────────────────────────────────────────────── */

export default function App() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  /** 打开阅读端的位置：返回工作台时回到这里，而不是退回阅读端的上一屏 */
  const readerOrigin = useRef('/work/produce')

  const openReader = () => {
    if (pathname.startsWith('/work')) readerOrigin.current = pathname
    navigate(readerPath())
  }

  return (
    <DemoProvider>
      {pathname.startsWith('/reader') ? (
        <Reader
          chapter={parseReaderChapter(pathname)}
          onSelectChapter={(chapterId) => navigate(readerPath(chapterId))}
          onBack={() => navigate(readerOrigin.current)}
        />
      ) : pathname.startsWith('/work') ? (
        <WorkspaceBridge pathname={pathname} navigate={navigate} onOpenReader={openReader} />
      ) : (
        <Dashboard onOpenStep={(step: StepId) => navigate(workPath(step))} />
      )}
      <Toast />
    </DemoProvider>
  )
}

/** 拆一层，避免 App 里出现太多解构噪声 */
function WorkspaceBridge({
  pathname, navigate, onOpenReader,
}: {
  pathname: string
  navigate: (to: string) => void
  onOpenReader: () => void
}) {
  const { step, chapter } = parseWork(pathname)
  return (
    <Workspace
      step={step}
      chapter={chapter}
      onNavigate={(nextStep, nextChapter) => navigate(workPath(nextStep, nextChapter))}
      onHome={() => navigate('/')}
      onOpenReader={onOpenReader}
    />
  )
}
