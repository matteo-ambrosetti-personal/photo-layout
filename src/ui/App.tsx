import { lazy, Suspense, useEffect, useState } from 'react';
import { Dashboard } from './dashboard/Dashboard';
import { ProjectView } from './project/ProjectView';
import { isStep, type Step } from './project/steps';
import { Toast } from './components/common';
import { requestPersistentStorage } from '../db/db';

const GuideView = lazy(() => import('./guide/GuideView'));

type Route = { view: 'dashboard' } | { view: 'project'; projectId: string; step: Step | null } | { view: 'guide'; projectId: string | null; techniqueId: string | null };

function parseHash(): Route {
  const g = location.hash.match(/^#\/(?:p\/([\w-]+)\/)?guide(?:\/([\w-]+))?/);
  if (g) return { view: 'guide', projectId: g[1] ?? null, techniqueId: g[2] ?? null };
  const m = location.hash.match(/^#\/p\/([\w-]+)(?:\/([\w-]+))?/);
  return m ? { view: 'project', projectId: m[1], step: isStep(m[2]) ? m[2] : null } : { view: 'dashboard' };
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
      {route.view === 'project' ? (
        <ProjectView key={route.projectId} projectId={route.projectId} step={route.step} />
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
