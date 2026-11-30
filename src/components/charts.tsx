import { useId, type ReactNode } from "react";
import "../styles/charts.css";

/*
 * Hand-built chart primitives (no chart library). Every chart prints its values as text,
 * names itself through a <figure> caption and ships a text alternative, so identity and
 * magnitude never depend on color alone. Colors come from the validated --chart-* slots
 * in styles/charts.css (light and dark).
 */

export type ChartSlot = 1 | 2 | 3 | 4;

const percent = (value: number, total: number) =>
  total > 0 ? Math.round((value / total) * 100) : 0;

function ChartFigure({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <figure className="chart" aria-labelledby={id}>
      <figcaption id={id} className="chart-title">
        {title}
      </figcaption>
      {description && <p className="chart-description">{description}</p>}
      {children}
    </figure>
  );
}

function DataTable({
  title,
  rows,
}: {
  title: string;
  rows: { label: string; value: string }[];
}) {
  return (
    <table className="sr-only">
      <caption>{title}</caption>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label}>
            <th scope="row">{row.label}</th>
            <td>{row.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export type MeterItem = {
  label: string;
  value: number;
  /** Text printed next to the bar, e.g. "6 empresas" or "75 %". */
  display: string;
  hint?: ReactNode;
};

/** Ranked horizontal bars on one baseline: one name, one bar and one printed value per row. */
export function MeterList({
  title,
  description,
  items,
  max,
  slot = 1,
}: {
  title: string;
  description?: ReactNode;
  items: MeterItem[];
  /** Scale end; defaults to the largest value. Use 1 or 100 for ratios. */
  max?: number;
  slot?: ChartSlot;
}) {
  const scale = max ?? Math.max(0, ...items.map((item) => item.value));
  return (
    <ChartFigure title={title} description={description}>
      {items.length === 0 ? (
        <p className="chart-empty">Sin datos todavía.</p>
      ) : (
        <ul className="meter-list">
          {items.map((item) => (
            <li key={item.label} className="meter-row">
              <span className="meter-label">
                {item.label}
                {item.hint && <small>{item.hint}</small>}
              </span>
              <span
                className="meter-track"
                role="img"
                aria-label={`${item.label}: ${item.display}`}
                title={`${item.label}: ${item.display}`}
              >
                <span
                  className={`meter-fill chart-slot-${slot}`}
                  style={{
                    width: `${scale > 0 ? Math.min(100, (item.value / scale) * 100) : 0}%`,
                  }}
                />
              </span>
              <span className="meter-value">{item.display}</span>
            </li>
          ))}
        </ul>
      )}
    </ChartFigure>
  );
}

export type SegmentPart = { label: string; value: number; slot?: ChartSlot };

/** One whole split into a few parts (<= 4), read at a glance, with a legend carrying the figures. */
export function SegmentedBar({
  title,
  description,
  parts,
}: {
  title: string;
  description?: ReactNode;
  parts: SegmentPart[];
}) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const slotOf = (part: SegmentPart, index: number) =>
    part.slot ?? (((index % 4) + 1) as ChartSlot);
  return (
    <ChartFigure title={title} description={description}>
      {total === 0 ? (
        <p className="chart-empty">Sin datos todavía.</p>
      ) : (
        <>
          <div className="segmented-bar" aria-hidden="true">
            {parts.map((part, index) =>
              part.value > 0 ? (
                <span
                  key={part.label}
                  className={`segment chart-slot-${slotOf(part, index)}`}
                  style={{ flexGrow: part.value }}
                  title={`${part.label}: ${part.value}`}
                />
              ) : null,
            )}
          </div>
          <ul className="chart-legend" aria-label="Leyenda">
            {parts.map((part, index) => (
              <li key={part.label}>
                <span
                  className={`legend-swatch chart-slot-${slotOf(part, index)}`}
                  aria-hidden="true"
                />
                <span>{part.label}</span>
                <strong>
                  {part.value} ({percent(part.value, total)} %)
                </strong>
              </li>
            ))}
          </ul>
        </>
      )}
    </ChartFigure>
  );
}

export type ChartPoint = { label: string; value: number };

/** Single-series columns over time (e.g. per week), with the latest value labeled. */
export function ColumnChart({
  title,
  description,
  points,
  format = (value) => String(value),
  slot = 1,
}: {
  title: string;
  description?: ReactNode;
  points: ChartPoint[];
  format?: (value: number) => string;
  slot?: ChartSlot;
}) {
  const scale = Math.max(0, ...points.map((point) => point.value));
  return (
    <ChartFigure title={title} description={description}>
      {points.length === 0 ? (
        <p className="chart-empty">Sin datos todavía.</p>
      ) : (
        <>
          <div className="column-chart" aria-hidden="true">
            {points.map((point, index) => (
              <div
                key={point.label}
                className="column"
                title={`${point.label}: ${format(point.value)}`}
              >
                <span className="column-value">
                  {index === points.length - 1 || point.value === scale
                    ? format(point.value)
                    : ""}
                </span>
                <span className="column-track">
                  <span
                    className={`column-fill chart-slot-${slot}`}
                    style={{
                      height: `${scale > 0 ? (point.value / scale) * 100 : 0}%`,
                    }}
                  />
                </span>
                <span className="column-label">{point.label}</span>
              </div>
            ))}
          </div>
          <DataTable
            title={title}
            rows={points.map((point) => ({
              label: point.label,
              value: format(point.value),
            }))}
          />
        </>
      )}
    </ChartFigure>
  );
}

/** A single series as a line (e.g. how a proposal improves step by step). */
export function LineChart({
  title,
  description,
  points,
  format = (value) => String(value),
  slot = 1,
}: {
  title: string;
  description?: ReactNode;
  points: ChartPoint[];
  format?: (value: number) => string;
  slot?: ChartSlot;
}) {
  const width = 320;
  const height = 120;
  const pad = 8;
  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (index: number) =>
    pad +
    (points.length > 1 ? (index / (points.length - 1)) * (width - pad * 2) : 0);
  const y = (value: number) =>
    height - pad - ((value - min) / span) * (height - pad * 2);
  const path = points
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"}${x(index)},${y(point.value)}`,
    )
    .join(" ");
  const last = points[points.length - 1];
  return (
    <ChartFigure title={title} description={description}>
      {points.length === 0 ? (
        <p className="chart-empty">Sin datos todavía.</p>
      ) : (
        <>
          <div className="line-chart">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <line
                className="line-grid"
                x1={pad}
                x2={width - pad}
                y1={height - pad}
                y2={height - pad}
              />
              <path className={`line-path chart-stroke-${slot}`} d={path} />
              {points.length <= 40 &&
                points.map((point, index) => (
                  <circle
                    key={point.label}
                    className={`line-dot chart-slot-${slot}`}
                    cx={x(index)}
                    cy={y(point.value)}
                    r={3}
                  >
                    <title>{`${point.label}: ${format(point.value)}`}</title>
                  </circle>
                ))}
            </svg>
            <p className="line-summary">
              De <strong>{format(points[0].value)}</strong> a{" "}
              <strong>{format(last.value)}</strong>
            </p>
          </div>
          <DataTable
            title={title}
            rows={points.map((point) => ({
              label: point.label,
              value: format(point.value),
            }))}
          />
        </>
      )}
    </ChartFigure>
  );
}

export type ScoreLevel = "Alta" | "Media" | "Baja";

/** Same thresholds the API uses to group recommendations (0.7 and 0.4). */
export function scoreLevel(value: number): ScoreLevel {
  if (value >= 0.7) return "Alta";
  if (value >= 0.4) return "Media";
  return "Baja";
}

/** A 0-1 probability or fit shown as a meter, a percentage and a plain level. */
export function ScoreMeter({
  label,
  value,
  showLabel = false,
}: {
  label: string;
  value: number;
  showLabel?: boolean;
}) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  const level = scoreLevel(value);
  return (
    <span className="score-meter">
      {showLabel && <span className="score-meter-label">{label}</span>}
      <span
        className="score-meter-track"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={`${pct} %, ${level}`}
      >
        <span
          className={`score-meter-fill level-${level.toLowerCase()}`}
          style={{ width: `${pct}%` }}
        />
      </span>
      <strong className="score-meter-value">{pct} %</strong>
      <span className={`score-level level-${level.toLowerCase()}`}>
        {level}
      </span>
    </span>
  );
}

/** Collapsed block for the technical content (algorithms, metrics) kept for the course report. */
export function TechnicalDetails({
  summary = "Ver detalle técnico",
  children,
}: {
  summary?: string;
  children: ReactNode;
}) {
  return (
    <details className="technical-details">
      <summary>{summary}</summary>
      <div className="technical-details-body">{children}</div>
    </details>
  );
}
