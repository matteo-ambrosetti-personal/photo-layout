import { navigate } from '../App';

export default function GuideView({ projectId, techniqueId }: { projectId: string | null; techniqueId: string | null }) {
  return (
    <div className="dashboard">
      <div className="dash-inner">
        <button className="btn" onClick={() => navigate(projectId ? `/p/${projectId}` : '/')}>
          Back
        </button>
        <p className="muted">Guide for {techniqueId ?? 'all techniques'}.</p>
      </div>
    </div>
  );
}
