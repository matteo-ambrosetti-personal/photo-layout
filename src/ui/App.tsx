import { lazy, Suspense, useEffect, useState } from 'react';
import { Dashboard } from './dashboard/Dashboard';
import { Editor } from './editor/Editor';
import { Toast } from './components/common';
import { requestPersistentStorage } from '../db/db';

const GuideView = lazy(() => import('./guide/GuideView'));

type Route = { view: 'dashboard' } | { view: 'editor'; projectId: string } | { view: 'guide'; projectId: string | null; techniqueId: string | null };

function parseHash(): Route {
  const g = location.hash.match(/^#\/(?:p\/([\w-]+)\/)?guide(?:\/([\w-]+))?/);
  if (g) return { view: 'guide', projectId: g[1] ?? null, techniqueId: g[2] ?? null };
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
      {route.view === 'editor' ? (
        <Editor key={route.projectId} projectId={route.projectId} />
      ) : route.view === 'guide' ? (
        <Suspense fallback={<div className="muted" style={{ padding: 40 }}>Loading guide...</div>}>
          <GuideView projectId={route.projectId} techniqueId={route.techniqueId} />
        </Suspense>
      ) : (
        <Dashboard />
      )}
      <Toast />
    </>
  );
}
