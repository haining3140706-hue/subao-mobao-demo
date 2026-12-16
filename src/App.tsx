import { useRef } from 'react'
import { useLocation, useNavigate } from 'react-router'
import Dashboard from './pages/Dashboard'
import Workspace from './pages/Workspace'
import Reader from './pages/Reader'
import Toast from './components/Toast'
import { DemoProvider } from '@/store/demo'
import { parseReaderChapter, parseShareRoute, parseWork, readerPath, sharePath, workPath } from '@/router'
import type { StepId } from '@/types'

export default function App() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const readerOrigin = useRef('/work/produce')

  const openReader = () => {
    if (pathname.startsWith('/work')) readerOrigin.current = pathname
    navigate(readerPath())
  }

  const shareRoute = pathname.startsWith('/share') ? parseShareRoute(pathname) : null

  return (
    <DemoProvider>
      {shareRoute?.shareCode ? (
        <Reader
          shareCode={shareRoute.shareCode}
          chapter={shareRoute.chapter}
          onSelectChapter={(chapterId) => navigate(sharePath(shareRoute.shareCode!, chapterId))}
          onBack={() => navigate('/')}
        />
      ) : pathname.startsWith('/reader') ? (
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
