import { Link } from "react-router-dom";
import { MeterList, SegmentedBar } from "../../components/charts";
import { Avatar, EmptyState, Panel, Pill, StatTile } from "../../components/ui";
import {
  plural,
  relativeDay,
  useAdvisorReport,
  useCompaniesOverview,
} from "./workspaceData";

type Advisor = {
  email: string;
  is_active?: boolean;
  companies: number;
  open_requirements: number;
  activities_done_30d: number;
  activities_pending: number;
  activities_overdue: number;
  decisions_accepted: number;
  decisions_rejected: number;
  acceptance_rate: number | null;
  last_activity_at?: string | null;
};

function percent(value: number | null) {
  return value === null ? "—" : `${Math.round(value * 100)} %`;
}
/** Share of the recent workload (done in the window + still pending) already done. */
function completion(advisor: Advisor) {
  const total = advisor.activities_done_30d + advisor.activities_pending;
  return total ? advisor.activities_done_30d / total : null;
}
function shortName(email: string) {
  return email.split("@")[0];
}
function overdueLabel(count: number) {
  return plural(count, "vencida", "vencidas");
}

/** Admin home: how SuPra is performing, by collaborator, in plain words. */
export function TeamPerformance() {
  const report = useAdvisorReport();
  const overview = useCompaniesOverview();
  const advisors = (report.data?.advisors ?? []) as Advisor[];
  const companies = overview.data?.items ?? [];
  const days = report.data?.window_days ?? 30;
  const sum = (pick: (advisor: Advisor) => number) =>
    advisors.reduce((total, advisor) => total + pick(advisor), 0);
  const accepted = sum((a) => a.decisions_accepted);
  const decided = accepted + sum((a) => a.decisions_rejected);
  const doneTotal = sum((a) => a.activities_done_30d);
  const pendingTotal = sum((a) => a.activities_pending);
  const overdueTotal = sum((a) => a.activities_overdue);
  const ready = report.isSuccess && overview.isSuccess;
  const value = (content: string | number) => (ready ? content : "…");
  const openRequirements = companies.reduce(
    (total, company) => total + company.open_requirements,
    0,
  );
  const ranked = [...advisors].sort(
    (a, b) => (completion(b) ?? -1) - (completion(a) ?? -1),
  );
  const byDone = [...advisors].sort(
    (a, b) => b.activities_done_30d - a.activities_done_30d,
  );

  return (
    <>
      <div className="ws-stats" aria-label="Rendimiento de SuPra">
        <StatTile
          label="Empresas activas"
          tone="success"
          hint="Clientes con búsqueda en curso"
          value={value(`${overview.data?.active ?? 0} de ${companies.length}`)}
        />
        <StatTile
          label="Requerimientos abiertos"
          tone="info"
          hint="Locales que aún estamos buscando"
          value={value(openRequirements)}
        />
        <StatTile
          label="Actividades completadas"
          hint={`Últimos ${days} días`}
          value={value(doneTotal)}
        />
        <StatTile
          label="Actividades vencidas"
          tone="danger"
          hint={`${pendingTotal} pendientes en total`}
          value={value(overdueTotal)}
        />
        <StatTile
          label="Locales aceptados por clientes"
          tone="warning"
          hint={`${accepted} de ${decided} propuestas decididas`}
          value={value(decided ? percent(accepted / decided) : "—")}
        />
      </div>

      <div className="ws-grid ws-grid-main">
        <Panel
          title="Actividades por colaborador"
          actions={
            <Link className="secondary-action" to="/perfil?seccion=rendimiento">
              Ver tabla completa
            </Link>
          }
        >
          {report.isLoading && <p role="status">Cargando rendimiento…</p>}
          {report.isError && (
            <p className="form-error" role="alert">
              {report.error.message}
            </p>
          )}
          {report.isSuccess && advisors.length === 0 && (
            <EmptyState>No hay asesores registrados.</EmptyState>
          )}
          {advisors.length > 0 && (
            <div className="chart-grid">
              <MeterList
                title="Actividades completadas por colaborador"
                description={`Cuántas actividades terminó cada persona en los últimos ${days} días.`}
                items={byDone.map((advisor) => ({
                  label: shortName(advisor.email),
                  value: advisor.activities_done_30d,
                  display: plural(
                    advisor.activities_done_30d,
                    "completada",
                    "completadas",
                  ),
                  hint: `${advisor.activities_pending} pendientes · ${overdueLabel(advisor.activities_overdue)}`,
                }))}
              />
              <MeterList
                title="Tareas terminadas por colaborador"
                description="De las tareas recientes de cada persona (hechas más pendientes), qué parte ya completó."
                max={1}
                slot={3}
                items={ranked.map((advisor) => {
                  const ratio = completion(advisor);
                  const total =
                    advisor.activities_done_30d + advisor.activities_pending;
                  return {
                    label: shortName(advisor.email),
                    value: ratio ?? 0,
                    display:
                      ratio === null
                        ? "Sin tareas"
                        : `${advisor.activities_done_30d} de ${total} (${percent(ratio)})`,
                  };
                })}
              />
              <SegmentedBar
                title="Estado de las tareas del equipo"
                description="Lo que el equipo ya hizo frente a lo que falta, y cuánto está atrasado."
                parts={[
                  {
                    label: `Completadas (${days} días)`,
                    value: doneTotal,
                    slot: 3,
                  },
                  {
                    label: "Pendientes a tiempo",
                    value: Math.max(0, pendingTotal - overdueTotal),
                    slot: 1,
                  },
                  { label: "Vencidas", value: overdueTotal, slot: 2 },
                ]}
              />
            </div>
          )}
        </Panel>

        <Panel title="Colaboradores">
          {ranked.length === 0 && report.isSuccess && (
            <EmptyState>Sin datos de colaboradores.</EmptyState>
          )}
          <ul className="perf-people">
            {ranked.map((advisor) => {
              const decidedByAdvisor =
                advisor.decisions_accepted + advisor.decisions_rejected;
              const last = relativeDay(advisor.last_activity_at ?? null);
              return (
                <li key={advisor.email}>
                  <Avatar email={advisor.email} />
                  <div>
                    <strong>{advisor.email}</strong>
                    <span className="ws-muted">
                      {plural(advisor.companies, "empresa", "empresas")} ·{" "}
                      {advisor.open_requirements} requerimientos abiertos
                    </span>
                    <span className="perf-people-stats">
                      <span>
                        Tareas terminadas: {percent(completion(advisor))}
                      </span>
                      <span>
                        Locales aceptados por el cliente:{" "}
                        {decidedByAdvisor
                          ? `${advisor.decisions_accepted} de ${decidedByAdvisor}`
                          : "aún sin decisiones"}
                      </span>
                      {advisor.activities_overdue > 0 ? (
                        <Pill tone="danger">
                          {overdueLabel(advisor.activities_overdue)}
                        </Pill>
                      ) : (
                        <Pill tone="success">Al día</Pill>
                      )}
                      {advisor.is_active === false && <Pill>Inactivo</Pill>}
                    </span>
                    <span className="perf-people-note">
                      Última actividad: {last ?? "sin registro"}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </>
  );
}
