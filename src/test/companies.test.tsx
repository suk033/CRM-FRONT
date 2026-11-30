import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { App, queryClient } from "../App";
import { getAccessToken, setAccessToken } from "../api/client";

const api = "http://localhost:8000/api/v1";
const user = {
  id: "1",
  email: "ana@supra.test",
  role: "admin",
  is_active: true,
  created_at: "2025-01-01T00:00:00Z",
};
const company = {
  id: "11111111-1111-1111-1111-111111111111",
  legal_name: "SUPRA Demo SA",
  trade_name: "SUPRA",
  tax_id: "RFC123",
  created_at: "2025-01-15T12:00:00Z",
};
let postBody: unknown;
let companyPosts = 0;

const overviewItem = (
  id: string,
  legal_name: string,
  status: "active" | "inactive",
  extra: Record<string, unknown> = {},
) => ({
  id,
  legal_name,
  trade_name: null,
  tax_id: null,
  assigned_advisor_id: null,
  assigned_advisor_email: null,
  status,
  open_requirements: 0,
  total_requirements: 0,
  pending_activities: 0,
  overdue_activities: 0,
  last_activity_at: null,
  next_activity_at: null,
  ...extra,
});
const overview = {
  items: [
    overviewItem(company.id, company.legal_name, "active", {
      trade_name: "SUPRA",
      tax_id: "RFC123",
      assigned_advisor_id: "1",
      assigned_advisor_email: "ana@supra.test",
      open_requirements: 2,
      total_requirements: 3,
      pending_activities: 4,
      overdue_activities: 1,
      next_activity_at: "2025-02-03T15:00:00Z",
      last_activity_at: "2025-01-30T15:00:00Z",
    }),
    overviewItem(
      "22222222-2222-2222-2222-222222222222",
      "Retail Norte SAC",
      "active",
      {
        tax_id: "20999888777",
      },
    ),
    overviewItem(
      "33333333-3333-3333-3333-333333333333",
      "Dormida SRL",
      "inactive",
    ),
  ],
  total: 3,
  active: 2,
};
const overviewHandler = http.get(`${api}/companies/overview`, () =>
  HttpResponse.json(overview),
);

const server = setupServer(
  http.get(`${api}/users/me`, () => HttpResponse.json(user)),
  overviewHandler,
  http.get(`${api}/requirements`, () =>
    HttpResponse.json({ items: [], page: 1, page_size: 100, total: 0 }),
  ),
  http.get(`${api}/activities`, () => HttpResponse.json({ items: [] })),
  http.post(`${api}/companies`, async ({ request }) => {
    companyPosts += 1;
    postBody = await request.json();
    return HttpResponse.json(company, { status: 201 });
  }),
  http.get(`${api}/companies/:companyId`, ({ params }) =>
    HttpResponse.json({
      ...company,
      id: String(params.companyId),
      contacts: [],
    }),
  ),
);

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  cleanup();
  setAccessToken(null);
  queryClient.clear();
  server.resetHandlers();
  postBody = undefined;
  companyPosts = 0;
  window.history.replaceState({}, "", "/");
});
afterAll(() => server.close());

function renderAuthenticated(path = "/empresas/nueva") {
  setAccessToken("token-secreto");
  window.history.replaceState({}, "", path);
  render(<App />);
}

describe("empresas", () => {
  it("crea una empresa con payload limpio y muestra la ficha confirmada", async () => {
    renderAuthenticated();

    fireEvent.change(await screen.findByLabelText(/razón social/i), {
      target: { value: "  SUPRA Demo SA  " },
    });
    fireEvent.change(screen.getByLabelText(/nombre comercial/i), {
      target: { value: "  SUPRA  " },
    });
    fireEvent.change(screen.getByLabelText(/identificación fiscal/i), {
      target: { value: "  RFC123  " },
    });
    fireEvent.click(screen.getByRole("button", { name: /guardar empresa/i }));

    expect(
      await screen.findByRole("heading", { name: "Nueva empresa y contacto" }),
    ).toBeInTheDocument();
    expect(postBody).toEqual({
      legal_name: "SUPRA Demo SA",
      trade_name: "SUPRA",
      tax_id: "RFC123",
    });
    expect(screen.getByText("RFC123")).toBeInTheDocument();
    expect(screen.getByText(/todavía no hay contactos/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Ir a la ficha" }));
    expect(
      await screen.findByRole("heading", { name: "SUPRA Demo SA", level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByText("RUC: RFC123")).toBeInTheDocument();
  });

  it("consulta contactos reales del GET después de crear, sin sembrar detalle", async () => {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      overviewHandler,
      http.get(`${api}/companies/:companyId`, async () => {
        await pending;
        return HttpResponse.json({
          ...company,
          contacts: [
            {
              id: "contact-1",
              first_name: "Ana",
              last_name: "López",
              position: "Compras",
              email: "ana@supra.test",
              phone: null,
            },
          ],
        });
      }),
    );
    renderAuthenticated();
    fireEvent.change(await screen.findByLabelText(/razón social/i), {
      target: { value: "Demo" },
    });
    fireEvent.click(screen.getByRole("button", { name: /guardar empresa/i }));
    try {
      expect(
        await screen.findByRole("heading", { name: /cargando empresa/i }),
      ).toBeInTheDocument();
      expect(
        screen.queryByText(/todavía no hay contactos/i),
      ).not.toBeInTheDocument();
    } finally {
      release();
    }
    expect(await screen.findByText("Ana López")).toBeInTheDocument();
  });

  it("envía opcionales vacíos como null y evita duplicar POST pendiente", async () => {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post(`${api}/companies`, async ({ request }) => {
        companyPosts += 1;
        postBody = await request.json();
        await pending;
        return HttpResponse.json(company, { status: 201 });
      }),
    );
    renderAuthenticated();
    const legal = await screen.findByLabelText(/razón social/i);
    fireEvent.change(legal, { target: { value: " Demo " } });
    fireEvent.change(screen.getByLabelText(/nombre comercial/i), {
      target: { value: "   " },
    });
    const form = legal.closest("form")!;
    fireEvent.submit(form);
    await waitFor(() => expect(companyPosts).toBe(1));
    try {
      expect(screen.getByRole("button", { name: /guardando/i })).toBeDisabled();
      fireEvent.submit(form);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(legal).toBeDisabled();
      expect(companyPosts).toBe(1);
      expect(postBody).toEqual({
        legal_name: "Demo",
        trade_name: null,
        tax_id: null,
      });
    } finally {
      release();
    }
    await screen.findByRole("heading", { name: "Nueva empresa y contacto" });
    expect(companyPosts).toBe(1);
  });

  it("borra variables y resultados de creación al salir", async () => {
    renderAuthenticated();
    fireEvent.change(await screen.findByLabelText(/razón social/i), {
      target: { value: company.legal_name },
    });
    fireEvent.click(screen.getByRole("button", { name: /guardar empresa/i }));
    await screen.findByRole("heading", { name: "Nueva empresa y contacto" });
    expect(queryClient.getMutationCache().getAll()[0].state.variables).toEqual({
      legal_name: company.legal_name,
      trade_name: null,
      tax_id: null,
    });
    expect(queryClient.getMutationCache().getAll()[0].state.data).toEqual(
      company,
    );
    fireEvent.click(screen.getByRole("button", { name: /cerrar sesión/i }));
    await screen.findByRole("heading", { name: /iniciar sesión/i });
    expect(queryClient.getMutationCache().getAll()).toEqual([]);
  });

  it.each([false, true])(
    "ignora POST pendiente tras salir, nueva sesión: %s",
    async (relogin) => {
      let release!: () => void;
      const pending = new Promise<void>((resolve) => {
        release = resolve;
      });
      let detailGets = 0;
      server.use(
        http.post(`${api}/companies`, async () => {
          companyPosts += 1;
          await pending;
          return HttpResponse.json(company, { status: 201 });
        }),
        overviewHandler,
        http.get(`${api}/companies/:companyId`, () => {
          detailGets += 1;
          return HttpResponse.json({ ...company, contacts: [] });
        }),
        http.post(`${api}/auth/login`, () =>
          HttpResponse.json({
            access_token: "token-secreto",
            token_type: "bearer",
            expires_at: "2025-02-01T00:00:00Z",
            expires_in: 3600,
          }),
        ),
      );
      renderAuthenticated();
      fireEvent.change(await screen.findByLabelText(/razón social/i), {
        target: { value: company.legal_name },
      });
      fireEvent.click(screen.getByRole("button", { name: /guardar empresa/i }));
      await waitFor(() => expect(companyPosts).toBe(1));
      const mutation = queryClient.getMutationCache().getAll()[0];
      try {
        fireEvent.click(screen.getByRole("button", { name: /cerrar sesión/i }));
        await screen.findByRole("heading", { name: /iniciar sesión/i });
        if (relogin) {
          fireEvent.change(screen.getByLabelText(/correo/i), {
            target: { value: user.email },
          });
          fireEvent.change(screen.getByLabelText("Contraseña"), {
            target: { value: "clave" },
          });
          fireEvent.click(screen.getByRole("button", { name: /ingresar/i }));
          await screen.findByRole("heading", { name: "Inicio" });
        }
        release();
        await waitFor(() => expect(mutation.state.status).toBe("success"));
        expect(window.location.pathname).toBe(relogin ? "/" : "/login");
        expect(detailGets).toBe(0);
        expect(queryClient.getQueriesData({ queryKey: ["company"] })).toEqual(
          [],
        );
        expect(
          queryClient
            .getMutationCache()
            .getAll()
            .some(
              (entry) =>
                (entry.state.data as { id?: string } | undefined)?.id ===
                  company.id ||
                (entry.state.variables as { legal_name?: string } | undefined)
                  ?.legal_name === company.legal_name,
            ),
        ).toBe(false);
      } finally {
        release();
      }
    },
  );

  it("deshabilita reintentar mientras la consulta está pendiente", async () => {
    server.use(
      overviewHandler,
      http.get(
        `${api}/companies/:companyId`,
        () => new HttpResponse(null, { status: 404 }),
      ),
    );
    renderAuthenticated(`/empresas/${company.id}`);
    await screen.findByRole("alert");
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    let gets = 0;
    server.use(
      overviewHandler,
      http.get(`${api}/companies/:companyId`, async () => {
        gets += 1;
        await pending;
        return HttpResponse.json({ ...company, contacts: [] });
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: /reintentar/i }));
    try {
      await waitFor(() => expect(gets).toBe(1));
      const retry = screen.getByRole("button", { name: /reintentando/i });
      expect(retry).toBeDisabled();
      fireEvent.click(retry);
      expect(gets).toBe(1);
    } finally {
      release();
    }
    await screen.findByRole("heading", { name: company.legal_name });
    expect(gets).toBe(1);
  });

  it.each(["logout", "auth-clear"])(
    "borra caché de empresas al terminar sesión: %s",
    async (mode) => {
      renderAuthenticated(`/empresas/${company.id}`);
      await screen.findByRole("heading", { name: company.legal_name });
      expect(queryClient.getQueryData(["company", company.id])).toBeDefined();
      if (mode === "logout")
        fireEvent.click(screen.getByRole("button", { name: /cerrar sesión/i }));
      else setAccessToken(null);
      await screen.findByRole("heading", { name: /iniciar sesión/i });
      expect(queryClient.getQueryData(["company", company.id])).toBeUndefined();
      expect(getAccessToken()).toBeNull();
    },
  );

  it.each(["POST", "GET"])(
    "limpia token y redirige ante company401: %s",
    async (method) => {
      server.use(
        method === "POST"
          ? http.post(
              `${api}/companies`,
              () => new HttpResponse(null, { status: 401 }),
            )
          : http.get(
              `${api}/companies/:companyId`,
              () => new HttpResponse(null, { status: 401 }),
            ),
      );
      renderAuthenticated(
        method === "POST" ? "/empresas/nueva" : "/empresas/unauthorized",
      );
      if (method === "POST") {
        fireEvent.change(await screen.findByLabelText(/razón social/i), {
          target: { value: "Demo" },
        });
        fireEvent.click(
          screen.getByRole("button", { name: /guardar empresa/i }),
        );
      }
      await screen.findByRole("heading", { name: /iniciar sesión/i });
      expect(getAccessToken()).toBeNull();
      expect(queryClient.getQueriesData({ queryKey: ["company"] })).toEqual([]);
    },
  );

  it("conserva el formulario ante red fallida en POST y permite recuperarse", async () => {
    server.use(http.post(`${api}/companies`, () => HttpResponse.error()));
    renderAuthenticated();
    const legal = await screen.findByLabelText(/razón social/i);
    fireEvent.change(legal, { target: { value: "Demo" } });
    fireEvent.click(screen.getByRole("button", { name: /guardar empresa/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/conexión/i);
    expect(legal).toHaveValue("Demo");
    expect(screen.queryByText(/failed to fetch/i)).not.toBeInTheDocument();
    server.resetHandlers();
    fireEvent.click(screen.getByRole("button", { name: /guardar empresa/i }));
    await screen.findByRole("heading", { name: "Nueva empresa y contacto" });
  });

  it("valida razón social en blanco antes de enviar", async () => {
    renderAuthenticated();

    fireEvent.change(await screen.findByLabelText(/razón social/i), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByRole("button", { name: /guardar empresa/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/razón social/i);
    expect(companyPosts).toBe(0);
  });

  it("lista empresas activas por defecto con conteos, filtros y búsqueda", async () => {
    renderAuthenticated("/empresas");
    const table = await screen.findByRole("table", { name: "Empresas" });
    const rows = () => within(table).getAllByRole("row").slice(1);
    expect(rows()).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: /^Activas\s*2$/ }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: /^Inactivas\s*1$/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Todas\s*3$/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Dormida SRL")).not.toBeInTheDocument();

    const supra = rows()[0];
    expect(within(supra).getByRole("link", { name: "SUPRA" })).toHaveAttribute(
      "href",
      `/empresas/${company.id}`,
    );
    expect(supra).toHaveTextContent("RUC: RFC123");
    expect(supra).toHaveTextContent("Activa");
    expect(supra).toHaveTextContent("ana@supra.test");
    expect(within(supra).getByText("1 vencida")).toHaveClass("ws-tone-danger");
    expect(rows()[1]).toHaveTextContent("Sin asignar");

    fireEvent.click(screen.getByRole("button", { name: /^Inactivas/ }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent("Dormida SRL");
    expect(rows()[0]).toHaveTextContent("Inactiva");

    fireEvent.click(screen.getByRole("button", { name: /^Todas/ }));
    fireEvent.change(screen.getByLabelText(/buscar empresa/i), {
      target: { value: "20999888" },
    });
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent("Retail Norte SAC");
    fireEvent.change(screen.getByLabelText(/buscar empresa/i), {
      target: { value: "retail norte" },
    });
    expect(rows()).toHaveLength(1);
    fireEvent.change(screen.getByLabelText(/buscar empresa/i), {
      target: { value: "no existe" },
    });
    expect(screen.getByText(/ninguna empresa coincide/i)).toBeInTheDocument();

    expect(screen.getByRole("link", { name: "Nueva empresa" })).toHaveAttribute(
      "href",
      "/empresas/nueva",
    );
  });

  it("resume la cartera con gráficos y fechas en palabras", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2025-02-01T15:00:00Z"));
    try {
      renderAuthenticated("/empresas");
      const health = await screen.findByRole("figure", {
        name: "Estado de la cartera",
      });
      const legend = within(health).getByRole("list", { name: "Leyenda" });
      expect(legend).toHaveTextContent(/Al día\s*0 \(0 %\)/);
      expect(legend).toHaveTextContent(/Con tareas vencidas\s*1 \(33 %\)/);
      expect(legend).toHaveTextContent(
        /Sin seguimiento programado\s*1 \(33 %\)/,
      );
      expect(legend).toHaveTextContent(/Inactivas\s*1 \(33 %\)/);

      const advisors = screen.getByRole("figure", {
        name: "Empresas por asesor",
      });
      expect(
        within(advisors).getByRole("img", {
          name: "ana@supra.test: 1 empresa",
        }),
      ).toBeInTheDocument();
      expect(
        within(advisors).getByRole("img", { name: "Sin asignar: 2 empresas" }),
      ).toBeInTheDocument();

      const table = screen.getByRole("table", { name: "Empresas" });
      expect(
        within(table).getByRole("columnheader", {
          name: "Requerimientos abiertos",
        }),
      ).toBeInTheDocument();
      expect(
        within(table).getByRole("columnheader", {
          name: "Actividades pendientes",
        }),
      ).toBeInTheDocument();
      const supra = within(table).getAllByRole("row")[1];
      expect(supra).toHaveTextContent("en 2 días");
      expect(supra).toHaveTextContent("hace 2 días");
    } finally {
      vi.useRealTimers();
    }
  });

  it("muestra errores seguros para duplicados, validación y empresa no encontrada", async () => {
    server.use(
      http.post(`${api}/companies`, () =>
        HttpResponse.json({ detail: "duplicate tax" }, { status: 409 }),
      ),
    );
    renderAuthenticated();

    fireEvent.change(await screen.findByLabelText(/razón social/i), {
      target: { value: "Demo" },
    });
    fireEvent.click(screen.getByRole("button", { name: /guardar empresa/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /fiscal ya existe/i,
    );

    server.use(
      http.post(`${api}/companies`, () =>
        HttpResponse.json({ detail: "validation internals" }, { status: 422 }),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: /guardar empresa/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /revisa los datos/i,
    );
  });

  it("muestra empresa no encontrada sin detalles internos", async () => {
    server.use(
      overviewHandler,
      http.get(
        `${api}/companies/:companyId`,
        () => new HttpResponse(null, { status: 404 }),
      ),
    );
    renderAuthenticated("/empresas/no-existe");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /no encontramos esa empresa/i,
    );
  });

  it("maneja fallos de red sin mostrar detalles internos", async () => {
    server.use(
      overviewHandler,
      http.get(`${api}/companies/:companyId`, () => HttpResponse.error()),
    );
    renderAuthenticated("/empresas/red-caida");

    expect(await screen.findByRole("alert")).toHaveTextContent(/conexión/i);
    expect(screen.queryByText(/failed to fetch/i)).not.toBeInTheDocument();
    server.resetHandlers();
    fireEvent.click(screen.getByRole("button", { name: /reintentar/i }));
    expect(
      await screen.findByRole("heading", { name: company.legal_name }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
