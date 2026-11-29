import { useEffect, useState } from 'react';
import { Dashboard } from './dashboard/Dashboard';
import { Editor } from './editor/Editor';
import { Toast } from './components/common';
import { requestPersistentStorage } from '../db/db';

function parseHash(): { view: 'dashboard' } | { view: 'editor'; projectId: string } {
  const m = location.hash.match(/^#\/p\/([\w-]+)/);
  return m ? { view: 'editor', projectId: m[1] } : { view: 'dashboard' };
}

export function navigate(path: string) {
  location.hash = path;
}

export function App() {
  const [route, setRoute] = useState(parseHash);
  useEffect(() => {
    const on = () => setRoute(parseHash());
    window.addEventListener('hashchange', on);
    void requestPersistentStorage();
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return (
    <>
      {route.view === 'editor' ? <Editor key={route.projectId} projectId={route.projectId} /> : <Dashboard />}
      <Toast />
    </>
  );
}
