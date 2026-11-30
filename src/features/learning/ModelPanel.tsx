import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { components } from "../../api/schema";
import { EmptyState, Panel, Pill, StatTile } from "../../components/ui";
import {
  LineChart,
  MeterList,
  SegmentedBar,
  TechnicalDetails,
} from "../../components/charts";
import { ConfirmDialog, useToast } from "../../components/Feedback";
import { call, featureLabel } from "../inventory/labels";
import { ModelReport } from "./ModelReport";
import "./model-panel.css";

type Model = components["schemas"]["ModelResponse"];
type Metrics = Record<string, number>;
type Pending =
  { kind: "train" } | { kind: "activate"; version: number } | { kind: "rules" };

const evidenceKey = ["ml-evidence"];
const modelsKey = ["ml-models"];
const behaviorKey = ["ml-behavior"];
const dateFormat = new Intl.DateTimeFormat("es-PE", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function percent(value: number | null | undefined) {
  return value === null || value === undefined
    ? "—"
    : `${Math.round(value * 100)} %`;
}
function ofTen(value: number) {
  return Math.round(value * 10);
}
function ofHundred(value: number | null | undefined) {
  return Math.round((value ?? 0) * 100);
}
function metricsOf(model: Model, key: "model" | "rule_baseline"): Metrics {
  const value = (model.metrics as Record<string, unknown>)[key];
  return (value ?? {}) as Metrics;
}
function crossValidation(model: Model) {
  return (
    model.metrics as {
      cross_validation?: { mean: number; std: number; folds: number };
    }
  ).cross_validation;
}
function improves(model: Model) {
  return Boolean(
    (model.metrics as { improves_on_rules?: boolean }).improves_on_rules,
  );
}

/**
 * Admin view of how candidate properties are recommended, in plain words and charts: what the
 * system does, how well it works, how it behaves today and its versions. The technical ML report
 * stays available, collapsed, for the course evaluation.
 */
export function ModelPanel() {
  const client = useQueryClient();
  const { notify } = useToast();
  const [pending, setPending] = useState<Pending | null>(null);
  const evidence = useQuery({
    queryKey: evidenceKey,
    retry: false,
    queryFn: () => call(() => api.GET("/api/v1/ml/evidence")),
  });
  const models = useQuery({
    queryKey: modelsKey,
    retry: false,
    queryFn: () => call(() => api.GET("/api/v1/ml/models")),
  });
  const behavior = useQuery({
    queryKey: behaviorKey,
    retry: false,
    queryFn: () => call(() => api.GET("/api/v1/ml/behavior")),
  });
  const refresh = () =>
    Promise.all(
      [evidenceKey, modelsKey, behaviorKey].map((queryKey) =>
        client.invalidateQueries({ queryKey }),
      ),
    );

  const train = useMutation({
    mutationFn: () => call(() => api.POST("/api/v1/ml/models")),
  });
  const activate = useMutation({
    mutationFn: (version: number | null) =>
      call(() => api.PUT("/api/v1/ml/active-model", { body: { version } })),
  });

  function confirm() {
    if (!pending) return;
    const action = pending;
    const done = (message: string) => {
      setPending(null);
      notify(message);
      void refresh();
    };
    const failed = (error: Error) => {
      setPending(null);
      notify(error.message, "danger");
    };
    if (action.kind === "train") {
      train.mutate(undefined, {
        onSuccess: (model) =>
          done(`Versión ${model.version} entrenada y activada.`),
        onError: failed,
      });
    } else {
      activate.mutate(action.kind === "activate" ? action.version : null, {
        onSuccess: (result) =>
          done(
            result.version === null
              ? "Los locales se ordenan ahora solo con las reglas fijas."
              : `La versión ${result.version} quedó activa.`,
          ),
        onError: failed,
      });
    }
  }

  const data = evidence.data;
  const active = data?.active_model ?? null;
  const versions = models.data?.items ?? [];

  return (
    <div className="ws-page model-panel">
      <Panel title="¿Cómo elige el sistema qué locales recomendar?">
        <ol className="model-steps">
          <li>
            <strong>Aprende</strong>
            Cada vez que un asesor acepta o rechaza un local para un
            requerimiento, esa decisión se guarda.
          </li>
          <li>
            <strong>Estima</strong>
            Con esas decisiones calcula, para cada local candidato, la
            probabilidad de que el cliente lo acepte.
          </li>
          <li>
            <strong>Ordena</strong>
            Muestra primero los locales con más probabilidad y explica qué
            criterio sumó o restó.
          </li>
        </ol>
        <p className="ws-muted">
          La decisión final siempre es del asesor. Si el aprendizaje está
          apagado, la lista se ordena con reglas fijas (precio, área, distrito,
          tipo, características y disponibilidad).
        </p>
      </Panel>

      {evidence.isLoading && <p role="status">Cargando las recomendaciones…</p>}
      {evidence.isError && (
        <p className="form-error" role="alert">
          {evidence.error.message}
        </p>
      )}

      {data && (
        <>
          <div className="ws-stats" aria-label="Estado de las recomendaciones">
            <StatTile
              label="Cómo se ordenan hoy"
              value={active ? `Versión ${active.version}` : "Solo reglas fijas"}
              hint={
                active
                  ? "Aprende de las decisiones del equipo"
                  : "El aprendizaje está apagado"
              }
              tone={active ? "success" : "neutral"}
            />
            <StatTile
              label="Decisiones registradas"
              value={data.decisions}
              tone="info"
            />
            <StatTile
              label="Historial para aprender"
              value={
                data.trainable
                  ? "Hay suficiente historial para aprender"
                  : "Todavía falta historial"
              }
              hint={`Se necesitan al menos ${data.min_samples} decisiones, con ${data.min_per_class} aceptadas y ${data.min_per_class} rechazadas`}
              tone={data.trainable ? "success" : "warning"}
            />
          </div>
          <Panel title="Lo que el equipo decidió">
            <SegmentedBar
              title="Decisiones registradas"
              description="Cada vez que un asesor acepta o rechaza un local sugerido, el sistema lo anota para aprender."
              parts={[
                { label: "Aceptadas", value: data.accepted, slot: 3 },
                { label: "Rechazadas", value: data.rejected, slot: 2 },
              ]}
            />
          </Panel>
        </>
      )}

      {active && <Performance model={active} />}
      {active && <Behavior data={behavior.data} loading={behavior.isLoading} />}
      {active && <Weights model={active} />}

      <Panel
        title="Versiones del aprendizaje"
        actions={
          <span className="model-actions">
            <button
              type="button"
              className="secondary-action"
              disabled={!active || activate.isPending}
              onClick={() => setPending({ kind: "rules" })}
            >
              Usar solo reglas
            </button>
            <button
              type="button"
              className="primary-action"
              disabled={!data?.trainable || train.isPending}
              onClick={() => setPending({ kind: "train" })}
            >
              Entrenar nueva versión
            </button>
          </span>
        }
      >
        {models.isError && (
          <p className="form-error" role="alert">
            {models.error.message}
          </p>
        )}
        {models.data && versions.length === 0 && (
          <EmptyState>Todavía no hay versiones entrenadas.</EmptyState>
        )}
        {versions.length > 1 && (
          <LineChart
            title="Aciertos por versión"
            description="De cada 100 casos de prueba, en cuántos acertó cada versión."
            points={[...versions]
              .sort((a, b) => a.version - b.version)
              .map((model) => ({
                label: `Versión ${model.version}`,
                value: ofHundred(metricsOf(model, "model").accuracy),
              }))}
            format={(value) => `${value} %`}
          />
        )}
        {versions.length > 0 && (
          <div className="ws-table-wrap">
            <table className="ws-table" aria-label="Versiones entrenadas">
              <thead>
                <tr>
                  <th scope="col">Versión</th>
                  <th scope="col">Entrenada</th>
                  <th scope="col">Decisiones usadas</th>
                  <th scope="col">Aciertos</th>
                  <th scope="col">Frente a reglas fijas</th>
                  <th scope="col">Estado</th>
                  <th scope="col">
                    <span className="ws-visually-hidden">Acción</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {versions.map((model) => {
                  const hits = metricsOf(model, "model").accuracy;
                  return (
                    <tr key={model.version}>
                      <td>
                        <strong>Versión {model.version}</strong>
                      </td>
                      <td>{dateFormat.format(new Date(model.trained_at))}</td>
                      <td>{model.sample_count}</td>
                      <td>{percent(hits)}</td>
                      <td>
                        <Pill tone={improves(model) ? "success" : "warning"}>
                          {improves(model) ? "Mejora" : "No mejora"}
                        </Pill>
                      </td>
                      <td>
                        {model.is_active ? (
                          <Pill tone="success">Activa</Pill>
                        ) : (
                          <Pill>Inactiva</Pill>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="secondary-action"
                          disabled={model.is_active || activate.isPending}
                          onClick={() =>
                            setPending({
                              kind: "activate",
                              version: model.version,
                            })
                          }
                        >
                          Activar
                          <span className="ws-visually-hidden">
                            {" "}
                            versión {model.version}
                          </span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {active && (
        <TechnicalDetails>
          <ModelReport model={active} />
        </TechnicalDetails>
      )}

      <ConfirmDialog
        open={pending !== null}
        title={
          pending?.kind === "train"
            ? "¿Entrenar una nueva versión?"
            : pending?.kind === "rules"
              ? "¿Usar solo las reglas?"
              : `¿Activar la versión ${pending?.kind === "activate" ? pending.version : ""}?`
        }
        description={
          pending?.kind === "train"
            ? `Se entrenará con las ${data?.decisions ?? 0} decisiones registradas y quedará activa en lugar de la actual.`
            : pending?.kind === "rules"
              ? "El aprendizaje se apaga y los locales se ordenan con las reglas fijas. Puedes volver a activar cualquier versión."
              : "Los locales sugeridos se ordenarán con esta versión desde ahora."
        }
        confirmLabel={pending?.kind === "train" ? "Entrenar" : "Confirmar"}
        busy={train.isPending || activate.isPending}
        onConfirm={confirm}
        onCancel={() => setPending(null)}
      />
    </div>
  );
}

function Performance({ model }: { model: Model }) {
  const m = metricsOf(model, "model");
  const r = metricsOf(model, "rule_baseline");
  const cv = crossValidation(model);
  const questions = [
    {
      title: "Aciertos en general",
      help: "De cada 100 casos de prueba, en cuántos predijo bien si el cliente aceptaría o no.",
      model: ofHundred(m.accuracy),
      rules: ofHundred(r.accuracy),
    },
    {
      title: "Encuentra lo que el cliente acepta",
      help: "De los locales que el cliente terminó aceptando, cuántos recomendó.",
      model: ofHundred(m.recall),
      rules: ofHundred(r.recall),
    },
    {
      title: "Cuando recomienda, acierta",
      help: "De los locales que recomendó, cuántos fueron aceptados.",
      model: ofHundred(m.precision),
      rules: ofHundred(r.precision),
    },
  ];
  return (
    <Panel
      title="¿Qué tan bien recomienda?"
      actions={
        <Pill tone={improves(model) ? "success" : "warning"}>
          {improves(model) ? "Mejora a las reglas" : "No mejora a las reglas"}
        </Pill>
      }
    >
      <p className="model-headline">
        {`Acierta ${ofTen(m.accuracy ?? 0)} de cada 10 veces si el cliente aceptará un local. Con las reglas fijas eran ${ofTen(r.accuracy ?? 0)} de cada 10.`}
      </p>
      <div className="chart-grid">
        {questions.map((question) => (
          <MeterList
            key={question.title}
            title={question.title}
            description={question.help}
            max={100}
            items={[
              {
                label: "Con aprendizaje",
                value: question.model,
                display: `${question.model} de cada 100`,
              },
              {
                label: "Reglas fijas",
                value: question.rules,
                display: `${question.rules} de cada 100`,
              },
            ]}
          />
        ))}
      </div>
      {cv && (
        <p className="ws-muted">
          {`Se comprobó ${cv.folds} veces con grupos de decisiones distintos y en promedio acierta ${ofTen(cv.mean)} de cada 10.`}
        </p>
      )}
      <p className="ws-muted">
        {`Versión ${model.version}, aprendida de ${model.sample_count} decisiones.`}
      </p>
    </Panel>
  );
}

function Behavior({
  data,
  loading,
}: {
  data?: components["schemas"]["ModelBehaviorResponse"];
  loading: boolean;
}) {
  if (loading) return <p role="status">Cargando el comportamiento…</p>;
  if (!data || !data.open_candidates || !data.history) return null;
  const open = data.open_candidates;
  const history = data.history;
  const meter = (label: string, value: number | null | undefined) => ({
    label,
    value: ofHundred(value),
    display: percent(value),
  });
  return (
    <Panel title="¿Cómo se comporta hoy?">
      <div className="chart-grid">
        <SegmentedBar
          title="¿Qué tan probable es que acepten los locales sugeridos hoy?"
          description={`Los ${open.total} locales sugeridos en requerimientos abiertos, según la probabilidad de que el cliente los acepte.`}
          parts={[
            { label: "Alta (70 % o más)", value: open.high, slot: 3 },
            { label: "Media (40 % a 69 %)", value: open.medium, slot: 4 },
            { label: "Baja (menos de 40 %)", value: open.low, slot: 2 },
          ]}
        />
        <MeterList
          title="¿Distingue un buen local de uno malo?"
          description="Probabilidad promedio que dio a cada grupo. Cuanto más separadas, mejor distingue."
          max={100}
          items={[
            meter(
              "Locales que el cliente aceptó",
              history.avg_probability_accepted,
            ),
            meter(
              "Locales que el cliente rechazó",
              history.avg_probability_rejected,
            ),
          ]}
        />
        <MeterList
          title="¿Coincide con el equipo?"
          description={`Medido sobre las ${history.decisions} decisiones registradas.`}
          max={100}
          slot={3}
          items={[
            meter("Con las decisiones de los asesores", history.agreement_rate),
            meter("Con las reglas fijas", data.rule_agreement_rate),
          ]}
        />
      </div>
    </Panel>
  );
}

function Weights({ model }: { model: Model }) {
  const total =
    model.coefficients.reduce((sum, value) => sum + Math.abs(value), 0) || 1;
  const items = model.feature_names
    .map((name, index) => ({ name, value: model.coefficients[index] ?? 0 }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    .map((item) => {
      const share = Math.round((Math.abs(item.value) / total) * 100);
      return {
        label: featureLabel(item.name),
        value: share,
        display: `${share} %`,
        hint: item.value >= 0 ? "Suma a favor" : "Resta",
      };
    });
  return (
    <Panel title="Criterios">
      <MeterList
        title="¿Qué mira el sistema al recomendar?"
        description="Cuánto influye cada criterio en la recomendación. Los que suman a favor acercan un local al cliente; los que restan lo alejan."
        items={items}
        max={100}
      />
    </Panel>
  );
}
