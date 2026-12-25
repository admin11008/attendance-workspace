import { X, Calendar, CheckCircle2, MinusCircle } from 'lucide-react';
import {
  findEntityAcrossMonths,
  formatCellValue,
  extractColumns,
} from '../utils/matching';

export default function EntityDrawer({
  entityValue,
  keyColumn,
  sheetData,
  yearName,
  managementName,
  onClose,
}) {
  if (!entityValue) return null;

  const timeline = findEntityAcrossMonths(sheetData, keyColumn, entityValue);
  const presentMonths = timeline.filter((t) => t.found).length;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="drawer-panel"
        onClick={(e) => e.stopPropagation()}
        aria-label="Cross-month record history"
      >
        <div className="drawer-header">
          <div>
            <span className="drawer-eyebrow">
              {managementName} &middot; {yearName}
            </span>
            <h2>{String(entityValue).trim()}</h2>
            <p className="drawer-meta">
              Matched across <strong>{presentMonths}</strong> of{' '}
              <strong>{timeline.length}</strong> tabs by{' '}
              <code>{keyColumn}</code> (case-insensitive &amp; trimmed)
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close details"
          >
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          {timeline.map((item) => {
            const cols = item.found
              ? extractColumns(item.records).filter(
                  (c) => c.toLowerCase() !== keyColumn.toLowerCase()
                )
              : [];
            return (
              <div
                key={item.month}
                className={`timeline-card ${item.found ? '' : 'timeline-missing'}`}
              >
                <div className="timeline-card-head">
                  <div className="timeline-month">
                    <Calendar size={14} />
                    <span>{item.month}</span>
                  </div>
                  {item.found ? (
                    <span className="badge badge-success">
                      <CheckCircle2 size={12} />
                      {item.records.length > 1
                        ? `${item.records.length} rows`
                        : 'Matched'}
                    </span>
                  ) : (
                    <span className="badge badge-muted">
                      <MinusCircle size={12} />
                      No entry
                    </span>
                  )}
                </div>

                {item.found &&
                  item.records.map((rec, idx) => (
                    <div key={idx} className="timeline-kv-grid">
                      {cols.map((col) => (
                        <div key={col} className="kv-item">
                          <span className="kv-label">{col}</span>
                          <span className="kv-value">
                            {formatCellValue(rec[col])}
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}
