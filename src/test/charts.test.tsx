import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  ColumnChart,
  LineChart,
  MeterList,
  ScoreMeter,
  SegmentedBar,
  TechnicalDetails,
} from "../components/charts";

describe("chart primitives", () => {
  it("MeterList prints every value as text and exposes each bar", () => {
    render(
      <MeterList
        title="Empresas por asesor"
        items={[
          { label: "Lima", value: 6, display: "6 empresas" },
          { label: "Regiones", value: 3, display: "3 empresas" },
        ]}
      />,
    );
    const chart = screen.getByRole("figure", { name: "Empresas por asesor" });
    expect(within(chart).getByText("6 empresas")).toBeInTheDocument();
    expect(within(chart).getByText("3 empresas")).toBeInTheDocument();
    expect(
      within(chart).getByRole("img", { name: "Lima: 6 empresas" }),
    ).toBeInTheDocument();
  });

  it("SegmentedBar shows a legend with the share of each part", () => {
    render(
      <SegmentedBar
        title="Pendientes"
        parts={[
          { label: "Vencidas", value: 1 },
          { label: "Para hoy", value: 3 },
        ]}
      />,
    );
    const chart = screen.getByRole("figure", { name: "Pendientes" });
    const legend = within(chart).getByRole("list", { name: "Leyenda" });
    expect(legend).toHaveTextContent("Vencidas");
    expect(legend).toHaveTextContent("1 (25 %)");
    expect(legend).toHaveTextContent("Para hoy");
    expect(legend).toHaveTextContent("3 (75 %)");
  });

  it("SegmentedBar says there is nothing to show when every part is zero", () => {
    render(
      <SegmentedBar title="Vacío" parts={[{ label: "Nada", value: 0 }]} />,
    );
    expect(screen.getByText("Sin datos todavía.")).toBeInTheDocument();
  });

  it("ColumnChart and LineChart include a data table for screen readers", () => {
    render(
      <>
        <ColumnChart
          title="Completadas por semana"
          points={[
            { label: "Sem 1", value: 2 },
            { label: "Sem 2", value: 5 },
          ]}
        />
        <LineChart
          title="Mejora de la propuesta"
          points={[
            { label: "1", value: 0.5 },
            { label: "2", value: 0.8 },
          ]}
          format={(v) => `${Math.round(v * 100)} %`}
        />
      </>,
    );
    const columns = screen.getByRole("table", {
      name: "Completadas por semana",
    });
    expect(within(columns).getByText("Sem 2")).toBeInTheDocument();
    expect(within(columns).getByText("5")).toBeInTheDocument();
    const line = screen.getByRole("table", { name: "Mejora de la propuesta" });
    expect(within(line).getByText("80 %")).toBeInTheDocument();
  });

  it("ScoreMeter turns a probability into a plain level", () => {
    render(<ScoreMeter label="Probabilidad de aceptación" value={0.82} />);
    expect(
      screen.getByRole("meter", { name: "Probabilidad de aceptación" }),
    ).toHaveAttribute("aria-valuenow", "82");
    expect(screen.getByText("Alta")).toBeInTheDocument();
    expect(screen.getByText("82 %")).toBeInTheDocument();
  });

  it("TechnicalDetails stays collapsed until opened", () => {
    render(
      <TechnicalDetails>
        <p>Regresión logística</p>
      </TechnicalDetails>,
    );
    expect(screen.getByText("Regresión logística")).not.toBeVisible();
    fireEvent.click(screen.getByText("Ver detalle técnico"));
    expect(screen.getByText("Regresión logística")).toBeVisible();
  });
});
