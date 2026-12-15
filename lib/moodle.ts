import type { ExternalTask } from "./types";

/**
 * Conector de Moodle con dos estrategias:
 *  1) API REST (servicio "moodle_mobile_app", el mismo que usa la app oficial).
 *     Es rápida y fiable, pero el centro puede tenerla desactivada.
 *  2) Playwright: abre un Chromium sin ventana, inicia sesión como lo harías tú
 *     y usa las llamadas AJAX internas de Moodle + lectura del HTML de cada tarea.
 * mode = auto | api | playwright  (auto prueba 1 y si falla, 2). Cada usuario tiene la suya (lib/settings.ts).
 */

export interface MoodleConfig {
  baseUrl: string;
  username: string;
  password: string;
  mode?: string;
}

/**
 * "Probar conexión" del asistente: inicia sesión por la API y devuelve tu nombre y tus cursos
 * (para elegir las asignaturas). Si la API está desactivada en el centro, lo dice.
 */
export async function testMoodle(cfg: MoodleConfig): Promise<{ siteName: string; fullname: string; courses: Course[] }> {
  const token = await getToken(cfg);
  const site = await ws<{ userid: number; sitename: string; fullname: string }>(cfg, token, "core_webservice_get_site_info");
  const courses = await ws<Course[]>(cfg, token, "core_enrol_get_users_courses", { userid: site.userid });
  return {
    siteName: site.sitename,
    fullname: site.fullname,
    courses: courses.map((c) => ({ id: c.id, fullname: c.fullname, shortname: c.shortname })),
  };
}

const LOOKBACK_DAYS = 60;

/* ------------------------------------------------------------------ */
/* 1) API REST                                                         */
/* ------------------------------------------------------------------ */

type Params = Record<string, string | number | (string | number)[]>;

function form(params: Params): URLSearchParams {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) v.forEach((item, i) => body.append(`${k}[${i}]`, String(item)));
    else body.append(k, String(v));
  }
  return body;
}

async function getToken(cfg: MoodleConfig): Promise<string> {
  // POST (no GET) para que la contraseña no quede en logs de URLs.
  const res = await fetch(`${cfg.baseUrl}/login/token.php`, {
    method: "POST",
    body: form({ username: cfg.username, password: cfg.password, service: "moodle_mobile_app" }),
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as { token?: string; error?: string; errorcode?: string };
  if (!json.token) throw new Error(`API REST no disponible: ${json.error ?? json.errorcode ?? `HTTP ${res.status}`}`);
  return json.token;
}

async function ws<T>(cfg: MoodleConfig, token: string, fn: string, params: Params = {}): Promise<T> {
  const res = await fetch(`${cfg.baseUrl}/webservice/rest/server.php`, {
    method: "POST",
    body: form({ wstoken: token, wsfunction: fn, moodlewsrestformat: "json", ...params }),
    signal: AbortSignal.timeout(30_000),
  });
  const json = await res.json();
  if (json && typeof json === "object" && "exception" in json) {
    const j = json as { message?: string; errorcode?: string };
    throw new Error(`${fn}: ${j.message ?? "error"}${j.errorcode ? ` [${j.errorcode}]` : ""}`);
  }
  return json as T;
}

interface Course { id: number; fullname: string; shortname: string }
interface Assignment { id: number; cmid: number; name: string; duedate: number; intro?: string }
interface ActionEvent {
  id: number; name: string; modulename?: string; instance?: number; timesort: number; url?: string;
  course?: { id: number; fullname: string };
}

export interface MoodleFetchOptions {
  /** Enlaces a tareas aún no entregadas (solo para el modo Playwright). */
  knownAssignUrls?: string[];
  /** Cuestionarios del panel aún no entregados: se mira si ya tienen un intento terminado. */
  quizIds?: number[];
  /** Eventos del calendario (iCal) que aún no se sabe a qué actividad de Moodle corresponden. */
  calendarEventIds?: number[];
}

/** Evento del calendario → actividad de Moodle ("assign-12", "quiz-7"…). */
export interface CalendarLink { eventId: number; moodleId: string }

async function fetchViaApi(cfg: MoodleConfig, opts: MoodleFetchOptions = {}): Promise<{ tasks: ExternalTask[]; links: CalendarLink[] }> {
  const token = await getToken(cfg);
  const site = await ws<{ userid: number }>(cfg, token, "core_webservice_get_site_info");
  const courses = await ws<Course[]>(cfg, token, "core_enrol_get_users_courses", { userid: site.userid });
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const from = Math.floor(Date.now() / 1000) - LOOKBACK_DAYS * 86400;
  const tasks: ExternalTask[] = [];

  // Tareas (mod_assign) con su estado de entrega real
  if (courses.length) {
    const { courses: withAssign } = await ws<{ courses: { id: number; assignments: Assignment[] }[] }>(
      cfg, token, "mod_assign_get_assignments", { courseids: courses.map((c) => c.id) },
    );
    for (const course of withAssign) {
      for (const a of course.assignments) {
        if (a.duedate && a.duedate < from) continue;
        let submitted: boolean | undefined;
        let submittedAt: Date | null = null;
        try {
          const st = await ws<{ lastattempt?: { submission?: { status: string; timemodified?: number }; teamsubmission?: { status: string; timemodified?: number } } }>(
            cfg, token, "mod_assign_get_submission_status", { assignid: a.id },
          );
          const status = st.lastattempt?.submission?.status ?? st.lastattempt?.teamsubmission?.status;
          submitted = status === "submitted";
          const sub = st.lastattempt?.submission ?? st.lastattempt?.teamsubmission;
          if (submitted && sub?.timemodified) submittedAt = new Date(sub.timemodified * 1000);
        } catch {
          submitted = undefined;
        }
        tasks.push({
          title: a.name,
          description: a.intro ? a.intro.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 500) : null,
          type: /examen|exam|prova/i.test(a.name) ? "exam" : "assign",
          dueAt: a.duedate ? new Date(a.duedate * 1000) : null,
          url: `${cfg.baseUrl}/mod/assign/view.php?id=${a.cmid}`,
          courseId: course.id,
          courseName: courseById.get(course.id)?.fullname ?? null,
          moodleId: `assign-${a.id}`,
          submitted,
          submittedAt,
        });
      }
    }
  }

  // Resto de actividades con fecha (cuestionarios, etc.) desde la línea de tiempo
  const { events } = await ws<{ events: ActionEvent[] }>(cfg, token, "core_calendar_get_action_events_by_timesort", {
    timesortfrom: from, limitnum: 50,
  });
  for (const e of events) {
    if (e.modulename === "assign") continue; // ya las tenemos con estado
    tasks.push(fromActionEvent(e, cfg.baseUrl));
  }

  // Eventos del calendario sin emparejar: el UID del iCal de Moodle es "<id del evento>@<servidor>",
  // y con ese id Moodle dice a qué actividad pertenece (módulo + instancia).
  const links: CalendarLink[] = [];
  for (const eventid of opts.calendarEventIds ?? []) {
    try {
      const { event } = await ws<{ event?: { modulename?: string; instance?: number } }>(
        cfg, token, "core_calendar_get_calendar_event_by_id", { eventid },
      );
      if (event?.modulename && event.instance) links.push({ eventId: eventid, moodleId: `${event.modulename}-${event.instance}` });
    } catch { /* evento borrado o sin permiso: se ignora */ }
  }

  // Cuestionarios: "entregado" = tienes al menos un intento terminado.
  // (Al terminarlos desaparecen de la línea de tiempo, así que hay que preguntarlo aparte.)
  const quizIds = new Set<number>([
    ...(opts.quizIds ?? []),
    ...events.filter((e) => e.modulename === "quiz" && e.instance).map((e) => e.instance!),
    ...links.filter((l) => l.moodleId.startsWith("quiz-")).map((l) => Number(l.moodleId.slice(5))),
  ]);
  for (const quizid of quizIds) {
    try {
      const { attempts } = await ws<{ attempts: { state: string; timefinish: number }[] }>(
        cfg, token, "mod_quiz_get_user_attempts", { quizid, status: "finished" },
      );
      const done = attempts.filter((a) => a.state === "finished");
      const submittedAt = done.length ? new Date(Math.max(...done.map((a) => a.timefinish)) * 1000) : null;
      const item = tasks.find((t) => t.moodleId === `quiz-${quizid}`);
      if (item) {
        item.submitted = done.length > 0;
        item.submittedAt = submittedAt;
      } else if (done.length) {
        // Cuestionario que ya no sale en la línea de tiempo: solo actualizamos su estado.
        tasks.push({ title: "", type: "quiz", dueAt: null, moodleId: `quiz-${quizid}`, submitted: true, submittedAt, statusOnly: true });
      }
    } catch { /* sin acceso a los intentos: se deja como estaba */ }
  }
  return { tasks, links };
}

function fromActionEvent(e: ActionEvent, baseUrl: string): ExternalTask {
  const name = e.name.replace(/\s+(is due|venç|vence|closes|tanca|es tanca|se cierra)$/i, "");
  return {
    title: name,
    type: e.modulename === "quiz" ? (/examen|exam|prova/i.test(name) ? "exam" : "quiz") : "event",
    dueAt: new Date(e.timesort * 1000),
    url: e.url ?? `${baseUrl}/calendar/view.php?view=upcoming`,
    courseId: e.course?.id ?? null,
    courseName: e.course?.fullname ?? null,
    moodleId: `${e.modulename ?? "event"}-${e.instance ?? e.id}`,
    // Si aparece en la línea de tiempo es que aún requiere acción: no entregado.
    submitted: false,
  };
}

/* ------------------------------------------------------------------ */
/* 2) Playwright (scraping autenticado)                                */
/* ------------------------------------------------------------------ */

async function fetchViaPlaywright(cfg: MoodleConfig, knownAssignUrls: string[]): Promise<ExternalTask[]> {
  const { chromium } = await import("playwright");
  // channel "msedge": usa el Edge que ya viene con Windows (no hace falta descargar Chromium).
  const browser = await chromium.launch({ headless: true, channel: "msedge" });
  try {
    const page = await (await browser.newContext({ locale: "ca-ES" })).newPage();
    await page.goto(`${cfg.baseUrl}/login/index.php`, { waitUntil: "domcontentloaded", timeout: 45_000 });

    // Formulario estándar de Moodle; si el centro usa SSO, intentamos con selectores genéricos.
    const user = page.locator('#username, input[name="username"], input[type="email"]').first();
    const pass = page.locator('#password, input[name="password"], input[type="password"]').first();
    await user.fill(cfg.username);
    if (!(await pass.isVisible().catch(() => false))) {
      await page.keyboard.press("Enter"); // SSO en dos pasos (usuario → contraseña)
      await pass.waitFor({ state: "visible", timeout: 20_000 });
    }
    await pass.fill(cfg.password);
    await Promise.all([
      page.waitForLoadState("networkidle", { timeout: 45_000 }).catch(() => undefined),
      page.locator('#loginbtn, button[type="submit"], input[type="submit"]').first().click(),
    ]);
    await page.waitForURL((u) => u.href.startsWith(cfg.baseUrl) && !u.pathname.includes("/login/"), { timeout: 45_000 })
      .catch(() => { throw new Error("Login de Moodle fallido (revisa MOODLE_USER / MOODLE_PASS)"); });

    const sesskey = await page.evaluate(() => (window as unknown as { M?: { cfg?: { sesskey?: string } } }).M?.cfg?.sesskey);
    if (!sesskey) throw new Error("Sesión iniciada pero no se encontró la sesskey de Moodle");

    // Llamada AJAX interna (la misma que usa el bloque "Línea de tiempo").
    const from = Math.floor(Date.now() / 1000) - LOOKBACK_DAYS * 86400;
    const ajax = await page.evaluate(async ({ base, key, from }) => {
      const r = await fetch(`${base}/lib/ajax/service.php?sesskey=${key}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([{ index: 0, methodname: "core_calendar_get_action_events_by_timesort", args: { timesortfrom: from, limitnum: 50 } }]),
      });
      return r.json();
    }, { base: cfg.baseUrl, key: sesskey, from });
    if (ajax?.[0]?.error) throw new Error(`AJAX Moodle: ${ajax[0].exception?.message ?? "error"}`);
    const events: ActionEvent[] = ajax?.[0]?.data?.events ?? [];

    const tasks = events.map((e) => {
      const t = fromActionEvent(e, cfg.baseUrl);
      if (e.modulename === "assign") t.moodleId = `assign-${e.instance}`;
      return t;
    });

    // Las tareas ya entregadas desaparecen de la línea de tiempo: revisamos su página
    // para saber si están entregadas (máx. 25 para no tardar demasiado).
    const pendingUrls = new Set(tasks.map((t) => t.url));
    for (const url of knownAssignUrls.filter((u) => !pendingUrls.has(u)).slice(0, 25)) {
      try {
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
        const submitted = (await page.locator(".submissionstatussubmitted").count()) > 0;
        const title = (await page.locator("h1, h2").first().textContent())?.trim() ?? "";
        tasks.push({ title, type: "assign", dueAt: null, url, submitted });
      } catch { /* página no accesible: la ignoramos */ }
    }
    return tasks;
  } finally {
    await browser.close();
  }
}

/* ------------------------------------------------------------------ */

export async function fetchMoodleTasks(
  cfg: MoodleConfig,
  opts: MoodleFetchOptions = {},
): Promise<{ tasks: ExternalTask[]; via: string; links: CalendarLink[] }> {
  const mode = (cfg.mode ?? "auto").toLowerCase();
  const viaPlaywright = async () => ({ tasks: await fetchViaPlaywright(cfg, opts.knownAssignUrls ?? []), via: "Playwright", links: [] });

  if (mode === "api") return { ...(await fetchViaApi(cfg, opts)), via: "API REST" };
  if (mode === "playwright") return viaPlaywright();

  try {
    return { ...(await fetchViaApi(cfg, opts)), via: "API REST" };
  } catch (apiError) {
    try {
      return await viaPlaywright();
    } catch (pwError) {
      throw new Error(`${(apiError as Error).message} · Playwright: ${(pwError as Error).message}`);
    }
  }
}

/* ---------------------------- notas ---------------------------- */

/** Una actividad del informe de calificaciones del alumno (gradereport_user_get_grade_items). */
export interface MoodleGradeItem {
  id: number;
  itemname: string;
  itemtype: string; // "mod" para actividades; "course"/"category" son totales
  itemmodule?: string | null;
  iteminstance?: number;
  cmid?: number;
  graderaw?: number | null;
  gradeformatted?: string;
  grademin?: number;
  grademax?: number;
  gradedatesubmitted?: number | null;
  gradedategraded?: number | null;
  gradeishidden?: boolean;
  feedback?: string;
}

export interface CourseGrades {
  courseId: number;
  /** false = Moodle no deja ver las notas de este curso al alumno. */
  visible: boolean;
  items: MoodleGradeItem[];
}

/**
 * Notas de cada curso por la API REST (solo funciona si el centro tiene la API activada).
 * Devuelve todas las actividades del curso, con o sin nota (también las de cursos/meses anteriores).
 */
export async function fetchMoodleGrades(cfg: MoodleConfig, courseIds: number[]): Promise<{ courses: CourseGrades[]; dueDates: Record<string, number> }> {
  const token = await getToken(cfg);
  const site = await ws<{ userid: number }>(cfg, token, "core_webservice_get_site_info");
  const out: CourseGrades[] = [];
  // Fechas límite de tareas y cuestionarios ("assign-12" → segundos), para las entregas anteriores
  const dueDates: Record<string, number> = {};
  try {
    const r = await ws<{ courses: { assignments: { id: number; duedate: number }[] }[] }>(cfg, token, "mod_assign_get_assignments", { courseids: courseIds });
    for (const c of r.courses ?? []) for (const a of c.assignments) if (a.duedate) dueDates[`assign-${a.id}`] = a.duedate;
  } catch { /* sin fechas: se usa la de entrega */ }
  try {
    const r = await ws<{ quizzes: { id: number; timeclose: number }[] }>(cfg, token, "mod_quiz_get_quizzes_by_courses", { courseids: courseIds });
    for (const q of r.quizzes ?? []) if (q.timeclose) dueDates[`quiz-${q.id}`] = q.timeclose;
  } catch { /* idem */ }
  for (const courseId of courseIds) {
    try {
      const r = await ws<{ usergrades?: { gradeitems?: MoodleGradeItem[] }[] }>(
        cfg, token, "gradereport_user_get_grade_items", { courseid: courseId, userid: site.userid },
      );
      out.push({ courseId, visible: true, items: (r.usergrades?.[0]?.gradeitems ?? []).filter((i) => i.itemtype === "mod") });
    } catch (e) {
      // nopermissiontoviewgrades u otro error de ese curso: se marca y se sigue con los demás
      out.push({ courseId, visible: !/nopermission|permission|permiso|perm[ií]s/i.test((e as Error).message), items: [] });
    }
  }
  return { courses: out, dueDates };
}


/* ---------------------------- notificaciones ---------------------------- */

export interface MoodleNotification {
  id: number;
  subject: string;
  smallmessage?: string;
  fullmessage?: string;
  contexturl?: string | null;
  timecreated: number;
  component?: string;
  eventtype?: string;
}

/** Últimas notificaciones de Moodle (las de la campana), por la API REST. */
export async function fetchMoodleNotifications(cfg: MoodleConfig, limit = 50): Promise<MoodleNotification[]> {
  const token = await getToken(cfg);
  const site = await ws<{ userid: number }>(cfg, token, "core_webservice_get_site_info");
  const r = await ws<{ notifications?: MoodleNotification[] }>(cfg, token, "message_popup_get_popup_notifications", {
    useridto: site.userid, limit, offset: 0,
  });
  return r.notifications ?? [];
}
