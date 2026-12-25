export default function CircularProgress({
  percentage = 0,
  size = 84,
  strokeWidth = 7,
  label = '',
  sublabel = '',
  color,
}) {
  const clamped = Math.max(0, Math.min(100, Number(percentage) || 0));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  const autoColor =
    color ||
    (clamped >= 90
      ? '#10b981'
      : clamped >= 75
        ? '#6366f1'
        : clamped >= 50
          ? '#f59e0b'
          : '#ef4444');

  return (
    <div className="circle-gauge" style={{ width: size }}>
      <div className="circle-svg-wrap" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle
            className="circle-track"
            cx={size / 2}
            cy={size / 2}
            r={radius}
            strokeWidth={strokeWidth}
          />
          <circle
            className="circle-indicator"
            cx={size / 2}
            cy={size / 2}
            r={radius}
            strokeWidth={strokeWidth}
            stroke={autoColor}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        </svg>
        <div className="circle-center">
          <span className="circle-pct">{Math.round(clamped)}%</span>
        </div>
      </div>
      {label && <div className="circle-label" title={label}>{label}</div>}
      {sublabel && <div className="circle-sublabel">{sublabel}</div>}
    </div>
  );
}
