import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import type { components } from "../../api/schema";
import {
  EmptyState,
  PageHeader,
  Panel,
  Pill,
  type Tone,
} from "../../components/ui";
import {
  ScoreMeter,
  SegmentedBar,
  TechnicalDetails,
  scoreLevel,
} from "../../components/charts";
import {
  call,
  candidateStatusLabels,
  featureLabel,
  propertyFeatureLabel,
  formatArea,
  formatMoney,
  propertyStatusLabels,
  propertyTypeLabels,
  requirementStatusLabels,
  type CandidateStatus,
  type PropertyStatus,
} from "./labels";
import "./inventory.css";

type PropertyMatchItem = components["schemas"]["PropertyMatchItem"];

const statusTones: Record<PropertyStatus, Tone> = {
  available: "success",
  reserved: "warning",
  rented: "neutral",
};
const decisionTones: Record<CandidateStatus, Tone> = {
  suggested: "info",
  shortlisted: "warning",
  accepted: "success",
  rejected: "danger",
};

/** The model probability ranks when the backend has one; otherwise the rule score. */
function matchScore(match: PropertyMatchItem) {
  return match.ml_probability ?? match.rule_score;
}

export function PropertyDetailPage() {
  const { propertyId = "" } = useParams();
  const matches = useQuery({
    queryKey: ["property-matches", propertyId],
    enabled: Boolean(propertyId),
    retry: false,
    queryFn: () =>
      call(() =>
        api.GET("/api/v1/properties/{property_id}/matches", {
          params: { path: { property_id: propertyId } },
        }),
      ),
  });

  if (matches.isLoading) {
    return (
      <div className="ws-page" aria-busy="true">
        <h1>Cargando inmueble…</h1>
      </div>
    );
  }
  if (!matches.data) {
    return (
      <div className="ws-page">
        <h1>No pudimos abrir el inmueble</h1>
        <p className="form-error" role="alert">
          {matches.error?.message}
        </p>
        <Link className="secondary-action action-link" to="/inmuebles">
          Volver a inmuebles
        </Link>
      </div>
    );
  }

  const { property, ranking, model_version } = matches.data;
  const ranked = [...matches.data.matches].sort(
    (a, b) => matchScore(b) - matchScore(a),
  );
  const rankingLabel =
    ranking === "model" ? `Modelo v${model_version ?? "?"}` : "Reglas";
  const byModel = ranking === "model";
  const levels = (["Alta", "Media", "Baja"] as const).map((level, index) => ({
    label: level,
    value: ranked.filter((match) => scoreLevel(matchScore(match)) === level)
      .length,
    slot: ([3, 4, 2] as const)[index],
  }));

  return (
    <div className="ws-page">
      <Link className="new-company-back" to="/inmuebles">
        <span aria-hidden="true">←</span> Volver a Inmuebles
      </Link>
      <PageHeader
        eyebrow="Inmueble"
        title={property.title}
        description={
          <span className="property-pills">
            <Pill tone="info">
              {propertyTypeLabels[property.property_type]}
            </Pill>
            <Pill tone={statusTones[property.status]}>
              {propertyStatusLabels[property.status]}
            </Pill>
            {property.is_strategic_stock && (
              <Pill tone="warning">Stock estratégico</Pill>
            )}
            {property.is_strategic_stock && (
              <span className="ws-muted">
                SuPra prioriza ofrecer este inmueble.
              </span>
            )}
          </span>
        }
      />
      <div className="ws-grid-main">
        <Panel title="Empresas a las que les puede interesar">
          <p className="property-explainer">
            {byModel
              ? "Ordenadas por la probabilidad de que cada empresa acepte este inmueble, según cómo respondieron los clientes a propuestas anteriores."
              : "Ordenadas según cuánto cumple el inmueble lo que pide cada empresa (precio, área, distrito, tipo y características)."}
          </p>
          {ranked.length === 0 ? (
            <EmptyState>
              No hay requerimientos abiertos en {property.city} que encajen con
              este inmueble.
            </EmptyState>
          ) : (
            <>
              <SegmentedBar
                title="Nivel de interés"
                description="Cuántas empresas tienen interés alto, medio o bajo."
                parts={levels}
              />
              <div className="ws-table-wrap">
                <table className="ws-table" aria-label="Ranking de empresas">
                  <thead>
                    <tr>
                      <th scope="col">Orden</th>
                      <th scope="col">Empresa</th>
                      <th scope="col">Requerimiento</th>
                      <th scope="col">
                        {byModel
                          ? "Probabilidad de que acepte"
                          : "Qué tanto encaja"}
                      </th>
                      <th scope="col">Lo que no cumple</th>
                      <th scope="col">Decisión</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranked.map((match, index) => (
                      <tr key={match.requirement_id}>
                        <td>{index + 1}</td>
                        <td>
                          <Link to={`/empresas/${match.company_id}`}>
                            {match.company_name}
                          </Link>
                        </td>
                        <td>
                          <Link to={`/requerimientos/${match.requirement_id}`}>
                            {match.requirement_title}
                          </Link>
                          <span className="ws-muted">
                            {requirementStatusLabels[match.requirement_status]}
                          </span>
                        </td>
                        <td>
                          <ScoreMeter
                            label={`Interés de ${match.company_name}`}
                            value={matchScore(match)}
                          />
                        </td>
                        <td>
                          {match.gaps.length === 0 ? (
                            <span className="ws-muted">Cumple todo</span>
                          ) : (
                            <span className="property-chips">
                              {match.gaps.map((gap) => (
                                <Pill key={gap} tone="warning">
                                  {featureLabel(gap)}
                                </Pill>
                              ))}
                            </span>
                          )}
                        </td>
                        <td>
                          {match.candidate_status ? (
                            <Pill tone={decisionTones[match.candidate_status]}>
                              {candidateStatusLabels[match.candidate_status]}
                            </Pill>
                          ) : (
                            <span className="ws-muted">Sin decisión</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <TechnicalDetails>
            <p>
              <strong>Ranking: {rankingLabel}</strong>
            </p>
            <p className="ws-muted">
              {byModel
                ? "La columna muestra la probabilidad estimada por el modelo de aprendizaje (regresión logística) entrenado con las decisiones registradas; las reglas explicables quedan como respaldo."
                : "Aún no hay un modelo entrenado: la columna muestra el puntaje ponderado de las reglas transparentes por criterio."}
            </p>
            {ranked.length > 0 && (
              <table
                className="ws-table"
                aria-label="Detalle técnico del ranking"
              >
                <thead>
                  <tr>
                    <th scope="col">Requerimiento</th>
                    <th scope="col">Puntaje reglas</th>
                    <th scope="col">Probabilidad modelo</th>
                  </tr>
                </thead>
                <tbody>
                  {ranked.map((match) => (
                    <tr key={match.requirement_id}>
                      <td>{match.requirement_code}</td>
                      <td>{match.rule_score.toFixed(3)}</td>
                      <td>
                        {match.ml_probability === null
                          ? "—"
                          : match.ml_probability.toFixed(3)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </TechnicalDetails>
        </Panel>
        <Panel title="Ficha del inmueble">
          <dl className="property-facts">
            {[
              ["Código", property.code],
              ["Distrito", property.district],
              ["Ciudad", property.city],
              ["Dirección", property.address],
              ["Área", formatArea(property.area_m2)],
              ["Pisos", String(property.floors)],
              [
                "Renta mensual",
                formatMoney(property.monthly_rent, property.currency),
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {property.features.length > 0 && (
            <div>
              <h3 className="property-subtitle">Características</h3>
              <span className="property-chips">
                {property.features.map((feature) => (
                  <Pill key={feature}>{propertyFeatureLabel(feature)}</Pill>
                ))}
              </span>
            </div>
          )}
          {property.notes && <p className="ws-muted">{property.notes}</p>}
        </Panel>
      </div>
    </div>
  );
}
