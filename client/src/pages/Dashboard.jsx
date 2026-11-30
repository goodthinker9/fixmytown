import '../dashboard.css';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus, FileText, AlertTriangle, CheckCircle2, ThumbsUp, FileSearch,
} from 'lucide-react';
import useAuth from '../hooks/useAuth';
import { listReports } from '../api/reports.js';
import { relativeTime } from '../utils/relativeTime.js';
import { CategoryIcon } from '../utils/categoryIcons.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import PriorityBadge from '../components/PriorityBadge.jsx';
import EmptyState from '../components/EmptyState.jsx';

const FILTERS = [
  { value: 'all',         label: 'All' },
  { value: 'reported',    label: 'Reported' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'resolved',    label: 'Resolved' },
];

export default function Dashboard() {
  const { user } = useAuth();

  const [myReports, setMyReports] = useState([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState('');
  const [filter, setFilter]       = useState('all');

  useEffect(() => {
    if (!user) return;
    listReports({ user_id: user.id, limit: 50 })
      .then((data) => setMyReports(data.reports))
      .catch((err) => setError(err.response?.data?.error || 'Could not load reports.'))
      .finally(() => setLoading(false));
  }, [user]);

  const stats = useMemo(() => ({
    total:       myReports.length,
    in_progress: myReports.filter((r) => r.status === 'in_progress').length,
    resolved:    myReports.filter((r) => r.status === 'resolved').length,
    upvotes:     myReports.reduce((sum, r) => sum + (r.upvote_count || 0), 0),
  }), [myReports]);

  const visible = useMemo(
    () => (filter === 'all' ? myReports : myReports.filter((r) => r.status === filter)),
    [myReports, filter]
  );

  const firstName = user?.name ? user.name.split(' ')[0] : '';

  return (
    <div className="page db">
      <header className="db-banner">
        <div className="db-banner__text">
          <span className="db-banner__label">Your dashboard</span>
          <h1 className="db-banner__title">Welcome, {firstName}</h1>
          <p className="db-banner__sub">
            Track the reports you have submitted and see how your town responds.
          </p>
        </div>
        <Link to="/reports/new" className="db-banner__cta">
          <Plus size={15} aria-hidden="true" />
          New report
        </Link>
      </header>

      <div className="db-stats">
        <div className="db-stat">
          <div className="db-stat__icon db-stat__icon--blue" aria-hidden="true">
            <FileText size={20} />
          </div>
          <div>
            <div className="db-stat__value">{loading ? '...' : stats.total}</div>
            <div className="db-stat__label">My reports</div>
          </div>
        </div>
        <div className="db-stat">
          <div className="db-stat__icon db-stat__icon--amber" aria-hidden="true">
            <AlertTriangle size={20} />
          </div>
          <div>
            <div className="db-stat__value">{loading ? '...' : stats.in_progress}</div>
            <div className="db-stat__label">In progress</div>
          </div>
        </div>
        <div className="db-stat">
          <div className="db-stat__icon db-stat__icon--green" aria-hidden="true">
            <CheckCircle2 size={20} />
          </div>
          <div>
            <div className="db-stat__value">{loading ? '...' : stats.resolved}</div>
            <div className="db-stat__label">Resolved</div>
          </div>
        </div>
        <div className="db-stat">
          <div className="db-stat__icon db-stat__icon--accent" aria-hidden="true">
            <ThumbsUp size={20} />
          </div>
          <div>
            <div className="db-stat__value">{loading ? '...' : stats.upvotes}</div>
            <div className="db-stat__label">Upvotes received</div>
          </div>
        </div>
      </div>

      <section aria-labelledby="my-reports-heading">
        <h2 id="my-reports-heading" className="db-section-title">My reports</h2>

        <div className="db-tabs" role="tablist" aria-label="Filter reports by status">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              role="tab"
              aria-selected={filter === f.value}
              className={`db-tab${filter === f.value ? ' db-tab--active' : ''}`}
              onClick={() => setFilter(f.value)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {error && <div className="alert alert--error">{error}</div>}

        {loading ? (
          <div className="loading">Loading your reports…</div>
        ) : myReports.length === 0 ? (
          <EmptyState
            icon={FileSearch}
            title="No reports yet"
            desc="When you submit a report it will appear here."
            action={
              <Link to="/reports/new" className="btn btn--primary btn--sm btn--icon">
                <Plus size={14} aria-hidden="true" /> Submit your first report
              </Link>
            }
          />
        ) : visible.length === 0 ? (
          <p className="db-empty-filter">No reports with this status.</p>
        ) : (
          <ul className="db-list">
            {visible.map((r) => (
              <li key={r.id}>
                <Link to={`/reports/${r.id}`} className="db-card">
                  <div className="db-card__thumb">
                    {r.image_url ? (
                      <img
                        src={r.image_url}
                        alt=""
                        className="db-card__img"
                        width="64"
                        height="64"
                        loading="lazy"
                      />
                    ) : (
                      <CategoryIcon category={r.category} size={26} />
                    )}
                  </div>

                  <div className="db-card__body">
                    <h3 className="db-card__title">{r.title}</h3>
                    <div className="db-card__meta">
                      <span className="db-card__cat">
                        <CategoryIcon category={r.category} size={12} />
                        {r.category}
                      </span>
                      <span className="db-card__coords">
                        {Number(r.latitude).toFixed(3)}, {Number(r.longitude).toFixed(3)}
                      </span>
                      <time
                        className="db-card__time"
                        dateTime={r.created_at}
                        title={new Date(r.created_at).toLocaleString()}
                      >
                        {relativeTime(r.created_at)}
                      </time>
                    </div>
                  </div>

                  <div className="db-card__side">
                    <StatusBadge status={r.status} />
                    <PriorityBadge priority={r.priority} />
                    <span
                      className="db-card__votes"
                      aria-label={`${r.upvote_count} upvote${r.upvote_count !== 1 ? 's' : ''}`}
                    >
                      <ThumbsUp size={12} aria-hidden="true" />
                      {r.upvote_count}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
