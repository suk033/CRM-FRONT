import { useState } from "react";
import type { FormEvent } from "react";
import type { components } from "../../api/schema";
import {
  MeterList,
  ScoreMeter,
  TechnicalDetails,
} from "../../components/charts";
import { Pill, type Tone } from "../../components/ui";
import {
  candidateStatusLabels,
  featureLabel,
  formatArea,
  formatMoney,
  formatPercent,
  type CandidateStatus,
} from "../inventory/labels";

type Candidate = components["schemas"]["CandidateResponse"];
export type Decision = {
  candidateId: string;
  status: "shortlisted" | "accepted" | "rejected";
  reason: string | null;
};

export const candidateStatusTones: Record<CandidateStatus, Tone> = {
  suggested: "info",
  shortlisted: "warning",
  accepted: "success",
  rejected: "danger",
};

/** A criterion counts as met when its fit is (practically) complete. */
const met = (value: number) => value >= 0.999;

/** Plain-language reasons: what the property already meets and what it lacks. */
function FitSummary({ candidate }: { candidate: Candidate }) {
  const criteria = Object.entries(candidate.features);
  const meets = criteria
    .filter(([name, value]) => met(value) && !candidate.gaps.includes(name))
    .map(([name]) => featureLabel(name));
  return (
    <div className="candidate-fit">
      <p>
        <strong>Cumple con:</strong>{" "}
        {meets.length > 0 ? meets.join(", ") : "ningún criterio por completo"}
      </p>
      <p>
        <strong>Le falta:</strong>{" "}
        {candidate.gaps.length > 0
          ? candidate.gaps.map(featureLabel).join(", ")
          : "nada, cumple todos los criterios"}
      </p>
      <MeterList
        title="Cumplimiento por criterio"
        description="100 % significa que el inmueble cumple por completo ese criterio."
        max={1}
        slot={1}
        items={[...criteria]
          .sort(([, a], [, b]) => b - a)
          .map(([name, value]) => ({
            label: featureLabel(name),
            value,
            display: formatPercent(value, 0),
          }))}
      />
    </div>
  );
}

/** Numeric rule/model contributions, kept for the course report (Fase 3-4). */
function TechnicalBreakdown({ candidate }: { candidate: Candidate }) {
  const names = Object.keys(candidate.rule_contributions);
  return (
    <TechnicalDetails>
      <p className="score-row">
        <span>
          Puntaje reglas: <strong>{formatPercent(candidate.rule_score)}</strong>
        </span>
        {candidate.ml_probability !== null && (
          <span>
            Probabilidad modelo:{" "}
            <strong>{formatPercent(candidate.ml_probability)}</strong>
          </span>
        )}
      </p>
      <table className="data-table compact-table">
        <thead>
          <tr>
            <th scope="col">Criterio</th>
            <th scope="col">Ajuste</th>
            <th scope="col">Aporte reglas</th>
            {candidate.ml_contributions && <th scope="col">Aporte modelo</th>}
          </tr>
        </thead>
        <tbody>
          {names.map((name) => (
            <tr key={name}>
              <th scope="row">{featureLabel(name)}</th>
              <td>{formatPercent(candidate.features[name] ?? 0, 0)}</td>
              <td>{candidate.rule_contributions[name].toFixed(3)}</td>
              {candidate.ml_contributions && (
                <td>{(candidate.ml_contributions[name] ?? 0).toFixed(3)}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </TechnicalDetails>
  );
}

function CandidateItem({
  candidate,
  rank,
  busy,
  onDecide,
}: {
  candidate: Candidate;
  rank: number;
  busy: boolean;
  onDecide: (decision: Decision) => void;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [reasonError, setReasonError] = useState(false);
  const { property } = candidate;
  const reasonId = `reason-${candidate.id}`;
  const titleId = `candidate-${candidate.id}`;

  function submitRejection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(
      new FormData(event.currentTarget).get("reason") ?? "",
    ).trim();
    if (!reason) {
      setReasonError(true);
      return;
    }
    setReasonError(false);
    setRejecting(false);
    onDecide({ candidateId: candidate.id, status: "rejected", reason });
  }

  return (
    <li className="candidate-item" aria-labelledby={titleId}>
      <div className="candidate-header">
        <h3 id={titleId}>
          {rank}. {property.title}
        </h3>
        <Pill tone={candidateStatusTones[candidate.status]}>
          {candidateStatusLabels[candidate.status]}
        </Pill>
      </div>
      <p>
        <span className="ws-muted">{property.code}</span> · {property.district},{" "}
        {property.city} · {formatArea(property.area_m2)} ·{" "}
        {formatMoney(property.monthly_rent, property.currency)}
        {property.is_strategic_stock && " · Stock estratégico"}
      </p>
      <ScoreMeter
        showLabel
        label={
          candidate.ml_probability !== null
            ? "Probabilidad de que el cliente lo acepte"
            : "Qué tanto cumple lo que pide el cliente"
        }
        value={candidate.ml_probability ?? candidate.rule_score}
      />
      <FitSummary candidate={candidate} />
      {candidate.decision_reason && (
        <p>
          <strong>Motivo:</strong> {candidate.decision_reason}
        </p>
      )}
      <TechnicalBreakdown candidate={candidate} />
      <div className="button-row">
        <button
          className="secondary-action"
          disabled={busy}
          aria-label={`Preseleccionar ${property.code}`}
          onClick={() =>
            onDecide({
              candidateId: candidate.id,
              status: "shortlisted",
              reason: null,
            })
          }
        >
          Preseleccionar
        </button>
        <button
          className="secondary-action"
          disabled={busy}
          aria-label={`Aceptar ${property.code}`}
          onClick={() =>
            onDecide({
              candidateId: candidate.id,
              status: "accepted",
              reason: null,
            })
          }
        >
          Aceptar
        </button>
        <button
          className="secondary-action"
          disabled={busy}
          aria-label={`Rechazar ${property.code}`}
          aria-expanded={rejecting}
          onClick={() => setRejecting((open) => !open)}
        >
          Rechazar
        </button>
      </div>
      {rejecting && (
        <form className="lookup-form" onSubmit={submitRejection} noValidate>
          <label className="form-field" htmlFor={reasonId}>
            Motivo del rechazo
          </label>
          <input id={reasonId} name="reason" maxLength={500} />
          {reasonError && (
            <p className="form-error" role="alert">
              Indica el motivo del rechazo.
            </p>
          )}
          <button className="primary-action" type="submit" disabled={busy}>
            Confirmar rechazo
          </button>
        </form>
      )}
    </li>
  );
}

export function CandidateList({
  candidates,
  busy,
  onDecide,
}: {
  candidates: Candidate[];
  busy: boolean;
  onDecide: (decision: Decision) => void;
}) {
  return (
    <ol className="candidate-list" aria-label="Ranking de candidatos">
      {candidates.map((candidate, index) => (
        <CandidateItem
          key={candidate.id}
          candidate={candidate}
          rank={index + 1}
          busy={busy}
          onDecide={onDecide}
        />
      ))}
    </ol>
  );
}
