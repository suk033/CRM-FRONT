import { useState } from "react";
import { Link } from "react-router-dom";
import { formatDue } from "../activities/activities";
import { MeterList, SegmentedBar } from "../../components/charts";
import {
  Avatar,
  EmptyState,
  PageHeader,
  Panel,
  Pill,
} from "../../components/ui";
import {
  companyStatusLabels,
  useCompaniesOverview,
  type CompanyOverviewItem,
  type CompanyStatus,
} from "./companyApi";
import { relativeDay } from "./dates";
import "./companies.css";

type Filter = CompanyStatus | "all";
const filters: { id: Filter; label: string }[] = [
  { id: "active", label: "Activas" },
  { id: "inactive", label: "Inactivas" },
  { id: "all", label: "Todas" },
];

function normalize(text: string) {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function matches(company: CompanyOverviewItem, query: string) {
  if (!query) return true;
  return [company.legal_name, company.trade_name, company.tax_id].some(
    (value) => value && normalize(value).includes(query),
  );
}

type Health = "on-track" | "overdue" | "unscheduled" | "inactive";

/** One plain-language follow-up state per company, derived from the overview counts. */
function healthOf(company: CompanyOverviewItem): Health {
  if (company.status === "inactive") return "inactive";
  if (company.overdue_activities > 0) return "overdue";
  if (company.pending_activities > 0) return "on-track";
  return "unscheduled";
}

const healthParts: { id: Health; label: string; slot: 1 | 2 | 3 | 4 }[] = [
  { id: "on-track", label: "Al día", slot: 3 },
  { id: "overdue", label: "Con tareas vencidas", slot: 2 },
  { id: "unscheduled", label: "Sin seguimiento programado", slot: 4 },
  { id: "inactive", label: "Inactivas", slot: 1 },
];

function PortfolioCharts({ items }: { items: CompanyOverviewItem[] }) {
  const perAdvisor = new Map<string, number>();
  for (const item of items) {
    const key = item.assigned_advisor_email ?? "Sin asignar";
    perAdvisor.set(key, (perAdvisor.get(key) ?? 0) + 1);
  }
  const advisors = [...perAdvisor.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([label, value]) => ({
      label,
      value,
      display: `${value} ${value === 1 ? "empresa" : "empresas"}`,
    }));
  return (
    <div className="chart-grid">
      <SegmentedBar
        title="Estado de la cartera"
        description="Cómo va el seguimiento de cada empresa."
        parts={healthParts.map((part) => ({
          label: part.label,
          slot: part.slot,
          value: items.filter((item) => healthOf(item) === part.id).length,
        }))}
      />
      <MeterList
        title="Empresas por asesor"
        description="Cuántas empresas atiende cada asesor."
        items={advisors}
      />
    </div>
  );
}

function When({ value }: { value: string | null }) {
  if (!value) return <span className="ws-muted">Sin fecha</span>;
  return (
    <>
      {relativeDay(value)}
      <span className="ws-muted">{formatDue(value)}</span>
    </>
  );
}

export function CompaniesOverviewPage() {
  const overview = useCompaniesOverview();
  const [filter, setFilter] = useState<Filter>("active");
  const [search, setSearch] = useState("");
  const items = overview.data?.items ?? [];
  const counts: Record<Filter, number> = {
    active: items.filter((item) => item.status === "active").length,
    inactive: items.filter((item) => item.status === "inactive").length,
    all: items.length,
  };
  const query = normalize(search.trim());
  const visible = items.filter(
    (item) =>
      (filter === "all" || item.status === filter) && matches(item, query),
  );

  return (
    <div className="ws-page">
      <PageHeader
        eyebrow="Cartera"
        title="Empresas"
        description="Tus empresas, lo que buscan y qué seguimiento tienen pendiente."
        actions={
          <Link className="primary-action action-link" to="/empresas/nueva">
            Nueva empresa
          </Link>
        }
      />
      {items.length > 0 && (
        <Panel title="Resumen de la cartera">
          <PortfolioCharts items={items} />
        </Panel>
      )}
      <Panel>
        <div className="ws-toolbar">
          <div className="ws-chips" role="group" aria-label="Estado">
            {filters.map((option) => (
              <button
                key={option.id}
                type="button"
                className="ws-chip"
                aria-pressed={filter === option.id}
                onClick={() => setFilter(option.id)}
              >
                {option.label}
                <span className="ws-chip-count">{counts[option.id]}</span>
              </button>
            ))}
          </div>
          <input
            className="ws-search"
            type="search"
            aria-label="Buscar empresa por nombre o RUC"
            placeholder="Buscar por nombre o RUC"
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
          />
        </div>
        {overview.isLoading && <p role="status">Cargando empresas…</p>}
        {overview.isError && (
          <p className="form-error" role="alert">
            {overview.error.message}
          </p>
        )}
        {overview.data && visible.length === 0 && (
          <EmptyState>
            {query
              ? "Ninguna empresa coincide con la búsqueda."
              : "No hay empresas en este filtro."}
          </EmptyState>
        )}
        {visible.length > 0 && (
          <div className="ws-table-wrap">
            <table className="ws-table" aria-label="Empresas">
              <thead>
                <tr>
                  <th scope="col">Empresa</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Asesor</th>
                  <th scope="col">Requerimientos abiertos</th>
                  <th scope="col">Actividades pendientes</th>
                  <th scope="col">Próxima actividad</th>
                  <th scope="col">Última actividad</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((company) => (
                  <tr key={company.id}>
                    <td>
                      <Link to={`/empresas/${company.id}`}>
                        {company.trade_name || company.legal_name}
                      </Link>
                      <span className="ws-muted">
                        RUC: {company.tax_id || "No registrado"}
                      </span>
                    </td>
                    <td>
                      <Pill
                        tone={
                          company.status === "active" ? "success" : "neutral"
                        }
                      >
                        {companyStatusLabels[company.status]}
                      </Pill>
                    </td>
                    <td>
                      {company.assigned_advisor_email ? (
                        <span className="ws-cell-person">
                          <Avatar
                            email={company.assigned_advisor_email}
                            size="sm"
                          />
                          {company.assigned_advisor_email}
                        </span>
                      ) : (
                        <span className="ws-muted">Sin asignar</span>
                      )}
                    </td>
                    <td>
                      {company.open_requirements}
                      <span className="ws-muted">
                        de {company.total_requirements}
                      </span>
                    </td>
                    <td>
                      {company.pending_activities}
                      {company.overdue_activities > 0 && (
                        <>
                          {" "}
                          <Pill tone="danger">
                            {company.overdue_activities} vencida
                            {company.overdue_activities === 1 ? "" : "s"}
                          </Pill>
                        </>
                      )}
                    </td>
                    <td>
                      <When value={company.next_activity_at} />
                    </td>
                    <td>
                      <When value={company.last_activity_at} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
