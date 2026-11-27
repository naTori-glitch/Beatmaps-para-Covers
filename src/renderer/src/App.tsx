import { useEffect, useState } from 'react'
import type { AppInfo } from '@shared/ipc'
import { EditorView } from './components/EditorView'
import { LibraryView } from './components/LibraryView'
import { useEditor } from './editor/editorStore'

type View = { kind: 'library' } | { kind: 'editor'; songId: string; beatmapId: string }

function Toast() {
  const toast = useEditor((s) => s.toast)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!toast) return
    setVisible(true)
    const t = setTimeout(() => setVisible(false), 3500)
    return () => clearTimeout(t)
  }, [toast])
  if (!toast || !visible) return null
  return <div className="toast" data-testid="toast">{toast.text}</div>
}

export function App() {
  const [view, setView] = useState<View>({ kind: 'library' })
  const [info, setInfo] = useState<AppInfo | null>(null)
  useEffect(() => {
    void window.api.appInfo().then(setInfo)
  }, [])

  return (
    <div className="app">
      {view.kind === 'library' ? (
        <LibraryView onOpen={(songId, beatmapId) => setView({ kind: 'editor', songId, beatmapId })} />
      ) : (
        <EditorView key={view.beatmapId} songId={view.songId} beatmapId={view.beatmapId} onBack={() => setView({ kind: 'library' })} />
      )}
      <Toast />
      {info && (
        <footer className="status-bar">
          v{info.version} · Base de datos: {info.database === 'pglite' ? 'PostgreSQL embebido' : 'servidor PostgreSQL'}
        </footer>
      )}
    </div>
  )
}
