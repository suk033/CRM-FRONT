import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import type { components } from "../../api/schema";
import { PageHeader } from "../../components/ui";
import {
  SegmentedBar,
  TechnicalDetails,
  scoreLevel,
} from "../../components/charts";
import {
  call,
  candidateStatusLabels,
  formatArea,
  formatMoney,
  propertyFeatureLabel,
  propertyTypeLabels,
  requirementStatusLabels,
  type CandidateStatus,
} from "../inventory/labels";
import { CandidateList, type Decision } from "./CandidateList";
import "./requirements.css";
import { ProposalSection } from "./ProposalSection";
import { RouteSection } from "./RouteSection";

type MatchResponse = components["schemas"]["MatchResponse"];
type Requirement = components["schemas"]["RequirementResponse"];
type Candidate = components["schemas"]["CandidateResponse"];

const decisionOrder: CandidateStatus[] = [
  "suggested",
  "shortlisted",
  "accepted",
  "rejected",
];

/** How well the ranked properties fit, and what the advisor decided so far. */
function CandidateCharts({ candidates }: { candidates: Candidate[] }) {
  const score = (candidate: Candidate) =>
    candidate.ml_probability ?? candidate.rule_score;
  const levels = (["Alta", "Media", "Baja"] as const).map((level, index) => ({
    label: level,
    value: candidates.filter(
      (candidate) => scoreLevel(score(candidate)) === level,
    ).length,
    slot: ([3, 4, 2] as const)[index],
  }));
  return (
    <div className="chart-grid">
      <SegmentedBar
        title="Cómo encajan los inmuebles"
        description="Inmuebles con probabilidad alta, media o baja de interesar al cliente."
        parts={levels}
      />
      <SegmentedBar
        title="Decisiones tomadas"
        description="Estado de cada inmueble recomendado."
        parts={decisionOrder.map((status) => ({
          label: candidateStatusLabels[status],
          value: candidates.filter((candidate) => candidate.status === status)
            .length,
        }))}
      />
    </div>
  );
}

function RequirementSummary({ requirement }: { requirement: Requirement }) {
  return (
    <dl className="detail-list detail-grid">
      {[
        ["Tipo", propertyTypeLabels[requirement.property_type]],
        ["Ciudad", requirement.city],
        ["Distritos", requirement.districts.join(", ") || "Cualquiera"],
        [
          "Área",
          `${formatArea(requirement.min_area_m2)} – ${formatArea(requirement.max_area_m2)}`,
        ],
        ["Presupuesto mensual", formatMoney(requirement.max_monthly_budget)],
        [
          "Características",
          requirement.required_features.map(propertyFeatureLabel).join(", ") ||
            "Sin requisitos",
        ],
        ["Estado", requirementStatusLabels[requirement.status]],
      ].map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function RequirementDetailPage() {
  const { requirementId = "" } = useParams();
  const client = useQueryClient();
  const key = ["matches", requirementId];
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const matches = useQuery({
    queryKey: key,
    enabled: Boolean(requirementId),
    retry: false,
    queryFn: () =>
      call(() =>
        api.GET("/api/v1/requirements/{requirement_id}/matches", {
          params: { path: { requirement_id: requirementId } },
        }),
      ),
  });
  const rescore = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST("/api/v1/requirements/{requirement_id}/matches", {
          params: { path: { requirement_id: requirementId } },
        }),
      ),
    onSuccess: (data) => client.setQueryData(key, data),
  });
  const decide = useMutation({
    mutationFn: ({ candidateId, ...body }: Decision) =>
      call(() =>
        api.PUT(
          "/api/v1/requirements/{requirement_id}/candidates/{candidate_id}/decision",
          {
            params: {
              path: {
                requirement_id: requirementId,
                candidate_id: candidateId,
              },
            },
            body,
          },
        ),
      ),
    onMutate: () => setDecisionError(null),
    onSuccess: (updated) =>
      client.setQueryData<MatchResponse>(key, (current) =>
        current
          ? {
              ...current,
              candidates: current.candidates.map((candidate) =>
                candidate.id === updated.id ? updated : candidate,
              ),
            }
          : current,
      ),
    onError: (error) => setDecisionError(error.message),
  });

  if (matches.isLoading) {
    return (
      <div className="ws-page" aria-busy="true">
        <PageHeader eyebrow="Requerimiento" title="Cargando requerimiento…" />
      </div>
    );
  }
  if (!matches.data) {
    return (
      <div className="ws-page">
        <PageHeader
          eyebrow="Requerimiento"
          title="No pudimos abrir el requerimiento"
        />
        <p className="form-error" role="alert">
          {matches.error?.message}
        </p>
        <Link className="secondary-action action-link" to="/empresas">
          Volver a empresas
        </Link>
      </div>
    );
  }

  const { requirement, candidates, ranking, model_version } = matches.data;
  return (
    <div className="ws-page">
      <Link
        className="new-company-back"
        to={`/empresas/${requirement.company_id}?tab=requerimientos`}
      >
        Volver a la empresa
      </Link>
      <PageHeader
        eyebrow="Requerimiento"
        title={requirement.title}
        description={`Lo que busca el cliente · Ref. ${requirement.code}`}
      />
      <section className="ws-panel" aria-labelledby="requirement-summary">
        <div className="ws-panel-header">
          <h2 id="requirement-summary">Lo que pide el cliente</h2>
        </div>
        <RequirementSummary requirement={requirement} />
      </section>

      <section
        className="ws-panel"
        aria-labelledby="candidates-title"
        aria-busy={rescore.isPending}
      >
        <div className="ws-panel-header">
          <h2 id="candidates-title">Inmuebles recomendados</h2>
          <button
            className="primary-action"
            disabled={rescore.isPending}
            onClick={() => rescore.mutate()}
          >
            {rescore.isPending ? "Buscando…" : "Buscar candidatos"}
          </button>
        </div>
        <p className="requirement-explainer">
          {ranking === "model"
            ? "Ordenados por la probabilidad de que el cliente acepte cada inmueble, según cómo respondieron los clientes a propuestas anteriores."
            : "Ordenados según cuánto cumple cada inmueble lo que pide el cliente: precio, área, distrito, tipo y características."}
        </p>
        {rescore.isError && (
          <p className="form-error" role="alert">
            {rescore.error.message}
          </p>
        )}
        {decisionError && (
          <p className="form-error" role="alert">
            {decisionError}
          </p>
        )}
        {candidates.length === 0 ? (
          <p className="ws-empty">
            Aún no hay candidatos. Usa «Buscar candidatos» para encontrar los
            inmuebles que encajan con este requerimiento.
          </p>
        ) : (
          <>
            <CandidateCharts candidates={candidates} />
            <CandidateList
              candidates={candidates}
              busy={decide.isPending}
              onDecide={(decision) => decide.mutate(decision)}
            />
          </>
        )}
        <TechnicalDetails>
          <p>
            {ranking === "model"
              ? `Ranking por modelo de aprendizaje (versión ${model_version}) con reglas explicables como respaldo.`
              : "Ranking por reglas transparentes: cada criterio aporta un peso al puntaje."}
          </p>
        </TechnicalDetails>
      </section>

      <ProposalSection requirementId={requirementId} />
      <RouteSection candidates={candidates} />
    </div>
  );
}
