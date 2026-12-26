"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { LuraLogo } from "@/components/lura-logo";
import { FileExplorer } from "@/components/studio/file-explorer";
import { FileTabs } from "@/components/studio/file-tabs";
import { FileView } from "@/components/studio/file-view";
import { ExitIcon, LayersIcon, MoonIcon, NewIcon, PanelIcon, SunIcon } from "@/components/studio/icons";
import { StudioContext } from "@/components/studio/studio-context";
import type { ComposerAttachment, ComposerDraft } from "@/components/studio/studio-composer";
import { StudioHome } from "@/components/studio/studio-home";
import { StudioPanel } from "@/components/studio/studio-panel";
import { StudioReport } from "@/components/studio/studio-report";
import { StudioThreads } from "@/components/studio/studio-threads";
import { parsePrompt, titleFrom } from "@/lib/studio/command";
import { cx } from "@/lib/studio/cx";
import { MATERIAL_MAX_BYTES, MATERIAL_MAX_LABEL } from "@/lib/studio/materials";
import type {
  LuraModel,
  RunMode,
  StudioMessage,
  StudioNode,
  StudioThread,
  ToolTrace,
  WorkspaceState,
} from "@/lib/studio/types";

/**
 * Рабочее пространство.
 *
 * Три колонки с постоянным назначением. Слева — проект: материалы, разборы,
 * файлы. В центре — начало работы, ход разбора или открытый отчёт и файлы.
 * Справа — обсуждение. Весь экран подчинён одному пути: загрузить материалы →
 * отметить источники и написать вопрос → начать разбор → видеть, что
 * происходит → получить отчёт с основаниями.
 *
 * Состояние живёт здесь: все колонки — представления одного разговора и одного
 * проекта, а поток событий от агента один.
 */

const EMPTY: WorkspaceState = {
  documents: [],
  threads: [],
  runtime: { ready: true, models: ["lura-pro", "lura-fast"], search: null, storage: "", ephemeral: false },
};

/* Режим становится известен первым событием потока; до него — null. Отметка
   запуска нужна центру: по ней он показывает, сколько уже идёт разбор. */
type Live = { text: string; tools: ToolTrace[]; mode: RunMode | null; startedAt: number };
type View = "report" | "context" | "file";
/* На узком экране колонки открываются по одной. */
type Pane = "side" | "main" | "chat";

const PANES: { id: Pane; label: string }[] = [
  { id: "side", label: "Проект" },
  { id: "main", label: "Разбор" },
  { id: "chat", label: "Обсуждение" },
];

/* Границы правой колонки. Уже нижней не помещается поле ввода с выбором
   модели; шире верхней — центр сжимается до колонки текста в пол-экрана. */
const PANEL = { min: 360, max: 640, initial: 400 };
const WIDTH_KEY = "lura.studio.panel";
/* Границы левой колонки. Уже нижней имена разборов и файлов обрезаются почти
   сразу и дерево перестаёт читаться; шире верхней колонка забирает ширину у
   центра, где лежит сам отчёт. */
const EXPLORER = { min: 180, max: 480, initial: 272 };
const EXPLORER_KEY = "lura.studio.explorer";
const THEME_KEY = "lura.studio.theme";
/* Храним снятые галочки, а не поставленные: новый материал сразу участвует в
   разборе, и его не нужно отдельно отмечать после загрузки. */
const EXCLUDED_KEY = "lura.studio.excluded";

/* После этих инструментов дерево файлов перечитывается сразу, а не по
   окончании ответа: файл появляется в проекте, пока агент ещё пишет. */
const PROJECT_WRITES = new Set(["create_folder", "write_project_file"]);

/**
 * Разговорный ответ живёт в обсуждении, в центр попадает только отчёт.
 * У старых сообщений режима нет — они показываются в центре, как и раньше.
 */
const isReport = (message: StudioMessage) => message.role === "agent" && message.mode !== "chat";

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/* Подвижная граница колонки: какую переменную сетки она двигает, в каких
   пределах, куда записать итог и в какую сторону растёт колонка — левая тянется
   вслед за курсором (+1), правая против него (−1). */
type Edge = {
  prop: string;
  min: number;
  max: number;
  sign: 1 | -1;
  width: number;
  set: React.Dispatch<React.SetStateAction<number>>;
};

function questionOf(message: StudioMessage | undefined): string {
  if (!message) return "";
  const parsed = parsePrompt(message.text);
  return (parsed.text || parsed.raw).split("\n")[0];
}

export function StudioScreen() {
  const [workspace, setWorkspace] = useState<WorkspaceState>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [thread, setThread] = useState<StudioThread | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<View>("report");
  const [pane, setPane] = useState<Pane>("main");
  const [announce, setAnnounce] = useState("");

  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [focusMaterial, setFocusMaterial] = useState<{ id: string; token: number } | null>(null);

  /* Вкладки открытых файлов, активная вкладка и те, где есть несохранённая
     правка. Счётчик дерева — счётчик, а не флаг: повторная запись агента в тот
     же файл обязана перечитать дерево снова. */
  const [tabs, setTabs] = useState<StudioNode[]>([]);
  const [activeTab, setActiveTab] = useState<string | null>(null);
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [treeRevision, setTreeRevision] = useState(0);

  const [selectedReport, setSelectedReport] = useState<string | null>(null);
  const [model, setModel] = useState<LuraModel>("lura-pro");
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelWidth, setPanelWidth] = useState(PANEL.initial);
  const [explorerWidth, setExplorerWidth] = useState(EXPLORER.initial);
  const abort = useRef<AbortController | null>(null);
  const shell = useRef<HTMLDivElement>(null);
  /* Недописанный вопрос переживает переход в материалы и обратно. */
  const homeDraft = useRef<ComposerDraft>({ text: "", report: false });
  const [dark, setDark] = useState(false);

  const refresh = useCallback(async () => {
    const response = await fetch("/api/studio/workspace", { cache: "no-store" });
    if (response.ok) {
      const next = (await response.json()) as WorkspaceState;
      setWorkspace(next);
      setLoaded(true);
      /* Снятая галочка удалённого материала хранится в браузере вечно и копит
         мусор: как только материала нет в списке, забываем и про неё. */
      setExcluded((current) => {
        if (!current.size) return current;
        const alive = new Set(next.documents.map((document) => document.id));
        const kept = [...current].filter((id) => alive.has(id));
        return kept.length === current.size ? current : new Set(kept);
      });
      return;
    }
    /* Молча пустое пространство выглядит как «материалов нет», хотя на самом
       деле их некуда положить. */
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    if (body?.error) setError(body.error);
  }, []);

  const openThread = useCallback(async (id: string) => {
    const response = await fetch(`/api/studio/threads/${id}`, { cache: "no-store" });
    if (!response.ok) return;
    const body = (await response.json()) as { thread: StudioThread };
    setThread(body.thread);
    setError(null);
    /* Открывая разбор, показываем его последний отчёт: он и есть результат.
       Если в треде только разговор, он открывается в обсуждении. */
    const last = [...body.thread.messages].reverse().find(isReport);
    setSelectedReport(last?.id ?? null);
    if (last) {
      setView("report");
      setPane("main");
    } else {
      setPane("chat");
    }
  }, []);

  useEffect(() => {
    void refresh();
    /* Ссылка открывает то, что в ней указано: конкретный разбор или материалы.
       Готовый отчёт нужно уметь переслать, а не пересказывать. */
    const params = new URLSearchParams(window.location.search);
    if (params.get("view") === "context") setView("context");
    const wanted = params.get("thread");
    if (wanted) void openThread(wanted);
  }, [refresh, openThread]);

  /* Ширины колонок и снятые галочки — настройки рабочего места: живут в
     браузере и переживают перезагрузку. Чтение только после монтирования,
     иначе разметка на сервере и в браузере разойдётся. Сохранённое значение
     всегда зажимается: пределы могли измениться с прошлого визита. */
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(WIDTH_KEY));
      if (saved) setPanelWidth(clamp(saved, PANEL.min, PANEL.max));
      const savedExplorer = Number(localStorage.getItem(EXPLORER_KEY));
      if (savedExplorer) setExplorerWidth(clamp(savedExplorer, EXPLORER.min, EXPLORER.max));
      const off = JSON.parse(localStorage.getItem(EXCLUDED_KEY) ?? "[]") as unknown;
      if (Array.isArray(off)) setExcluded(new Set(off.filter((id): id is string => typeof id === "string")));
    } catch {
      /* Хранилище недоступно — значения по умолчанию. */
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(WIDTH_KEY, String(panelWidth));
      localStorage.setItem(EXPLORER_KEY, String(explorerWidth));
      localStorage.setItem(EXCLUDED_KEY, JSON.stringify([...excluded]));
    } catch {
      /* Не сохранилось — не повод ломать экран. */
    }
  }, [panelWidth, explorerWidth, excluded]);

  /* Тема: выбранная здесь, а пока не выбирали — как в системе. До отрисовки,
     чтобы тёмный экран не вспыхивал белым. */
  useLayoutEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch {
      /* Хранилище недоступно — остаётся системная тема. */
    }
    setDark(saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches);
  }, []);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    try {
      localStorage.setItem(THEME_KEY, next ? "dark" : "light");
    } catch {
      /* Не сохранилось — тема продержится до перезагрузки. */
    }
  }

  const documents = workspace.documents;
  const chosen = documents.filter((document) => !excluded.has(document.id));
  const messages = thread?.messages ?? [];
  const reports = messages.filter(isReport);
  const shown =
    reports.find((message) => message.id === selectedReport) ?? reports[reports.length - 1] ?? null;

  const newAnalysis = useCallback(() => {
    setThread(null);
    setSelectedReport(null);
    setError(null);
    setView("report");
    setPane("main");
    window.history.replaceState(null, "", "/studio");
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === "n") {
        event.preventDefault();
        newAnalysis();
      } else if (key === "j") {
        event.preventDefault();
        setPanelOpen((open) => !open);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [newAnalysis]);

  /* ---------- Материалы ---------- */

  function toggleSource(id: string) {
    setExcluded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /* Файлы идут по одному: сорвавшийся пятый не хоронит четыре загруженных, а
     про каждый отказ сказано, с каким файлом он случился. */
  async function uploadMaterials(files: File[], asBusiness = false) {
    setError(null);
    const problems: string[] = [];

    for (const file of files) {
      setAnnounce(`Загружаем «${file.name}»`);
      if (file.size > MATERIAL_MAX_BYTES) {
        problems.push(`«${file.name}» больше ${MATERIAL_MAX_LABEL}`);
        continue;
      }

      const form = new FormData();
      form.append("files", file);
      form.append("kind", asBusiness ? "business" : "source");

      try {
        const response = await fetch("/api/studio/documents", { method: "POST", body: form });
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        if (!response.ok) {
          problems.push(`«${file.name}»: ${body?.error ?? "сервер не принял файл"}`);
          continue;
        }
        setAnnounce(`«${file.name}» загружен и готов к работе`);
      } catch {
        problems.push(`«${file.name}»: нет связи с сервером`);
      }
    }

    await refresh();
    if (problems.length) {
      setError(`Не загрузились: ${problems.map((problem) => problem.replace(/\.$/, "")).join("; ")}.`);
      setAnnounce("");
    }
  }

  async function uploadUrl(url: string, asBusiness: boolean) {
    setError(null);
    setAnnounce("Загружаем страницу по ссылке");
    const response = await fetch("/api/studio/documents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, kind: asBusiness ? "business" : "source" }),
    });
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    if (!response.ok) {
      setError(body?.error ?? "Ссылка не загрузилась.");
      setAnnounce("");
      return;
    }
    setAnnounce("Страница загружена и готова к работе");
    await refresh();
  }

  function openMaterials(id: string | null) {
    setFocusMaterial(id ? { id, token: Date.now() } : null);
    setView("context");
    setPane("main");
    window.history.replaceState(null, "", "/studio?view=context");
  }

  /* ---------- Вкладки ---------- */

  const openFile = useCallback((node: StudioNode) => {
    setTabs((current) => (current.some((tab) => tab.id === node.id) ? current : [...current, node]));
    setActiveTab(node.id);
    setView("file");
    setPane("main");
  }, []);

  /* Дерево перечитано: вкладки берут из него новые имена и отметки времени, а
     вкладки удалённых файлов закрываются. */
  const syncTabs = useCallback((nodes: StudioNode[]) => {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    setTabs((current) => {
      const next = current.flatMap((tab) => byId.get(tab.id) ?? []);
      const same =
        next.length === current.length &&
        next.every((node, index) => node.name === current[index].name && node.updatedAt === current[index].updatedAt);
      return same ? current : next;
    });
  }, []);

  const markDirty = useCallback((id: string, value: boolean) => {
    setDirty((current) => {
      if (current.has(id) === value) return current;
      const next = new Set(current);
      if (value) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  function closeTab(id: string) {
    const index = tabs.findIndex((tab) => tab.id === id);
    if (index < 0) return;
    if (dirty.has(id) && !window.confirm(`В «${tabs[index].name}» есть несохранённые правки. Закрыть без сохранения?`)) {
      return;
    }
    const rest = tabs.filter((tab) => tab.id !== id);
    setTabs(rest);
    markDirty(id, false);
    if (activeTab !== id) return;
    /* Как в редакторе кода: активной становится соседняя справа, если её нет — слева. */
    const neighbour = rest[index] ?? rest[index - 1] ?? null;
    setActiveTab(neighbour?.id ?? null);
    if (!neighbour && view === "file") setView("report");
  }

  /* Активная вкладка исчезла при сверке с деревом — файл удалили. */
  useEffect(() => {
    if (!activeTab || tabs.some((tab) => tab.id === activeTab)) return;
    const fallback = tabs[tabs.length - 1] ?? null;
    setActiveTab(fallback?.id ?? null);
    if (!fallback) setView((current) => (current === "file" ? "report" : current));
  }, [tabs, activeTab]);

  /* ---------- Границы колонок ---------- */

  /* Обе границы ведут себя одинаково и отличаются только знаком направления,
     поэтому обработчик один: две копии этой логики разъехались бы при первой
     же правке. */
  const panelEdge: Edge = {
    prop: "--st-panel-w",
    min: PANEL.min,
    max: PANEL.max,
    sign: -1,
    width: panelWidth,
    set: setPanelWidth,
  };
  const explorerEdge: Edge = {
    prop: "--st-explorer-w",
    min: EXPLORER.min,
    max: EXPLORER.max,
    sign: 1,
    width: explorerWidth,
    set: setExplorerWidth,
  };

  /**
   * Пока границу тянут, ширина пишется прямо в стиль корневого элемента, а не
   * в состояние: через состояние на каждый пиксель перерисовывался весь отчёт.
   * Слушатели на окне: курсор при быстром движении уходит с узкой полоски.
   */
  function startResize(event: React.PointerEvent, edge: Edge) {
    event.preventDefault();
    const node = shell.current;
    const grip = event.currentTarget as HTMLElement;
    if (!node) return;

    const startX = event.clientX;
    const from = edge.width;
    let width = from;

    const move = (moved: PointerEvent) => {
      width = clamp(Math.round(from + edge.sign * (moved.clientX - startX)), edge.min, edge.max);
      node.style.setProperty(edge.prop, `${width}px`);
    };
    const finish = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      document.body.classList.remove("st-resizing");
      grip.classList.remove("is-dragging");
      edge.set(width);
    };

    document.body.classList.add("st-resizing");
    grip.classList.add("is-dragging");
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  }

  function resizeByKey(event: React.KeyboardEvent, edge: Edge) {
    const step = event.shiftKey ? 40 : 12;
    const direction = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (!direction) return;
    event.preventDefault();
    edge.set((width) => clamp(width + edge.sign * direction * step, edge.min, edge.max));
  }

  /* Разговора ещё нет — в центре начало работы, а обсуждение спрятано. */
  const home = view === "report" && !messages.length && !live;

  /* ---------- Запуск ---------- */

  async function run(prompt: string, attachments: ComposerAttachment[], fresh = false) {
    const report = parsePrompt(prompt).mode === "report";
    const current = fresh ? null : thread;

    setBusy(true);
    setError(null);
    setLive({ text: "", tools: [], mode: null, startedAt: Date.now() });
    if (!current?.id) setPending(report ? titleFrom(prompt) : null);
    if (report) setPane("main");
    else setPane("chat");
    if (report || home) setView("report");

    /* Свой запрос показывается сразу: иначе между нажатием и первым событием
       экран выглядит так, будто ничего не приняли. */
    const base: StudioThread = current ?? {
      id: "",
      title: titleFrom(prompt),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [],
    };
    setThread({
      ...base,
      messages: [
        ...base.messages,
        {
          id: `local-${Date.now()}`,
          role: "user",
          text: prompt,
          createdAt: new Date().toISOString(),
          attachments: attachments.map((attachment) => ({ name: attachment.name, mime: attachment.mimeType })),
        },
      ],
    });

    const controller = new AbortController();
    abort.current = controller;

    try {
      const response = await fetch("/api/studio/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          threadId: current?.id || undefined,
          prompt,
          model,
          attachments,
          /* Пока список материалов не получен, ограничивать агента нечем. */
          sources: loaded ? chosen.map((document) => document.id) : undefined,
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `Сервер ответил ${response.status}.`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundary = buffer.indexOf("\n\n");
        while (boundary !== -1) {
          const frame = buffer.slice(0, boundary).trim();
          buffer = buffer.slice(boundary + 2);
          boundary = buffer.indexOf("\n\n");
          if (!frame.startsWith("data:")) continue;

          const event = JSON.parse(frame.slice(5).trim()) as
            | { type: "model"; model: LuraModel }
            | { type: "mode"; mode: RunMode }
            | { type: "text"; text: string }
            | { type: "tool"; phase: "start" | "done"; trace: ToolTrace }
            | { type: "done"; thread: StudioThread }
            | { type: "error"; message: string };

          if (event.type === "mode") {
            setLive((state) => (state ? { ...state, mode: event.mode } : state));
            if (event.mode === "report") {
              setView("report");
              setAnnounce("Разбор выполняется");
            }
          } else if (event.type === "text") {
            setLive((state) => (state ? { ...state, text: state.text + event.text } : state));
          } else if (event.type === "tool") {
            setLive((state) => {
              if (!state) return state;
              const tools = [...state.tools];
              if (event.phase === "start") tools.push(event.trace);
              else {
                const position = tools.findIndex(
                  (trace) => trace.name === event.trace.name && trace.argument === event.trace.argument && !trace.summary,
                );
                if (position >= 0) tools[position] = event.trace;
                else tools.push(event.trace);
              }
              return { ...state, tools };
            });
            if (event.phase === "done" && event.trace.ok && PROJECT_WRITES.has(event.trace.name)) {
              setTreeRevision((value) => value + 1);
            }
          } else if (event.type === "done") {
            setThread(event.thread);
            const answer = event.thread.messages[event.thread.messages.length - 1];
            if (answer && isReport(answer)) {
              setSelectedReport(answer.id);
              /* Отчёт лёг файлом в «Отчёты» — дерево должно его показать. */
              setTreeRevision((value) => value + 1);
              setAnnounce("Разбор завершён. Отчёт открыт.");
            } else {
              setAnnounce("Ответ получен");
            }
            setLive(null);
            window.history.replaceState(null, "", `/studio?thread=${event.thread.id}`);
            void refresh();
          } else if (event.type === "error") {
            setError(event.message);
            setLive(null);
          }
        }
      }
    } catch (caught) {
      if ((caught as Error).name !== "AbortError") {
        setError(caught instanceof Error ? caught.message : "Ответ прервался.");
      } else {
        setAnnounce("Остановлено");
      }
      setLive(null);
    } finally {
      abort.current = null;
      setPending(null);
      setBusy(false);
    }
  }

  const fileOnScreen = view === "file" && activeTab !== null;
  const lastQuestion = questionOf([...messages].reverse().find((message) => message.role === "user"));
  const shownQuestion = (() => {
    if (!shown) return "";
    const index = messages.findIndex((message) => message.id === shown.id);
    return (
      questionOf(messages.slice(0, index).reverse().find((message) => message.role === "user")) ||
      thread?.title ||
      "Разбор"
    );
  })();

  /* До первого события режим ещё не пришёл, но по запросу он уже известен:
     иначе экран на мгновение перестроился бы под разговор. */
  const lastUser = [...messages].reverse().find((message) => message.role === "user");
  const reporting = Boolean(
    live && (live.mode === "report" || (live.mode === null && lastUser && parsePrompt(lastUser.text).mode === "report")),
  );
  /* Разговор без отчёта: центру показать нечего, и обсуждение занимает его место. */
  const solo = view === "report" && !home && !shown && !reporting && !tabs.length;
  const panelVisible = solo || (panelOpen && !home);

  let center: React.ReactNode;
  if (view === "context") {
    center = (
      <StudioContext
        key={focusMaterial?.token ?? 0}
        focus={focusMaterial?.id ?? null}
        documents={documents}
        excluded={excluded}
        onToggle={toggleSource}
        busy={busy}
        onUpload={(files, asBusiness) => uploadMaterials(files, asBusiness)}
        onUploadUrl={uploadUrl}
        onMakeBusiness={async (id) => {
          await fetch(`/api/studio/documents/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kind: "business" }),
          });
          await refresh();
        }}
        onDelete={async (id) => {
          const document = documents.find((item) => item.id === id);
          if (document && !window.confirm(`Удалить материал «${document.title}»? Разборы по нему останутся.`)) return;
          await fetch(`/api/studio/documents/${id}`, { method: "DELETE" });
          await refresh();
        }}
      />
    );
  } else if (fileOnScreen) {
    center = null;
  } else if (home) {
    center = (
      <StudioHome
        loaded={loaded}
        ready={workspace.runtime.ready}
        ephemeral={workspace.runtime.ephemeral}
        error={error}
        busy={busy}
        chosen={chosen.length}
        materials={documents.length}
        showExample={loaded && !workspace.threads.length}
        model={model}
        models={workspace.runtime.models}
        draft={homeDraft}
        onModel={setModel}
        onSend={(prompt, attachments) => void run(prompt, attachments)}
        onStop={() => abort.current?.abort()}
        onUpload={(files) => uploadMaterials(files)}
        onOpenMaterials={() => openMaterials(null)}
      />
    );
  } else if (live && reporting) {
    center = (
      <StudioReport
        message={null}
        streaming={live}
        question={lastQuestion || "Разбор"}
        onStop={() => abort.current?.abort()}
        onNew={newAnalysis}
      />
    );
  } else if (shown) {
    center = (
      <StudioReport
        message={shown}
        streaming={null}
        question={shownQuestion}
        onStop={() => abort.current?.abort()}
        onNew={newAnalysis}
      />
    );
  } else {
    /* Разговор без отчёта занимает середину сам; этот текст виден, только когда
       рядом открыты файлы, и на узком экране. */
    center = (
      <div className="st-idle">
        <div className="st-idle-inner">
          <h1>Отчёт появится здесь</h1>
          <p>Для полного разбора включите «Отчёт» у поля ввода.</p>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={shell}
      className={cx("st", !panelVisible && "no-panel", solo && "is-solo")}
      data-pane={pane}
      data-theme={dark ? "dark" : "light"}
      style={
        {
          "--st-explorer-w": `${explorerWidth}px`,
          "--st-panel-w": panelVisible ? `${panelWidth}px` : "0px",
          "--st-grip-w": panelVisible ? "1px" : "0px",
        } as React.CSSProperties
      }
    >
      <nav className="st-panes" aria-label="Колонки рабочего пространства">
        {PANES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={cx("st-pane-btn", pane === item.id && "is-on")}
            aria-pressed={pane === item.id}
            onClick={() => setPane(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <aside className="st-side" aria-label="Проект">
        <div className="st-side-top">
          <LuraLogo className="st-brand-logo" />
          <span>Lura</span>
        </div>

        <div className="st-nav">
          <button type="button" className="st-nav-item" onClick={newAnalysis} disabled={busy} title="Ctrl N">
            <NewIcon />
            <span>Новый разбор</span>
          </button>
          <button
            type="button"
            className={cx("st-nav-item", view === "context" && "is-on")}
            aria-current={view === "context" ? "page" : undefined}
            onClick={() => openMaterials(null)}
          >
            <LayersIcon />
            <span>Материалы</span>
            {documents.length ? <span className="st-nav-count">{documents.length}</span> : null}
          </button>
        </div>

        <div className="st-side-scroll">
          <StudioThreads
            threads={workspace.threads}
            active={thread?.id || null}
            pending={pending}
            busy={busy}
            onOpen={(id) => {
              void openThread(id);
              window.history.replaceState(null, "", `/studio?thread=${id}`);
            }}
            onRename={async (id, title) => {
              await fetch(`/api/studio/threads/${id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title }),
              });
              if (thread?.id === id) setThread({ ...thread, title });
              await refresh();
            }}
            onDelete={async (id) => {
              await fetch(`/api/studio/threads/${id}`, { method: "DELETE" });
              if (thread?.id === id) {
                setThread(null);
                setSelectedReport(null);
                window.history.replaceState(null, "", "/studio");
              }
              await refresh();
            }}
          />

          <FileExplorer
            openedId={fileOnScreen ? activeTab : null}
            revision={treeRevision}
            onOpen={openFile}
            onNodes={syncTabs}
          />
        </div>

        <div className="st-nav st-nav-foot">
          <button type="button" className="st-nav-item" onClick={toggleTheme}>
            {dark ? <SunIcon /> : <MoonIcon />}
            <span>{dark ? "Светлая тема" : "Тёмная тема"}</span>
          </button>
          <button
            type="button"
            className="st-nav-item"
            onClick={async () => {
              await fetch("/auth/signout", { method: "POST" });
              window.location.href = "/register";
            }}
          >
            <ExitIcon />
            <span>Выйти</span>
          </button>
        </div>
      </aside>

      <div
        className="st-grip st-grip-side"
        role="separator"
        aria-orientation="vertical"
        aria-label="Ширина проекта"
        tabIndex={0}
        onPointerDown={(event) => startResize(event, explorerEdge)}
        onKeyDown={(event) => resizeByKey(event, explorerEdge)}
      />

      <main className="st-main">
        {tabs.length ? (
          <FileTabs
            tabs={tabs}
            active={fileOnScreen ? activeTab : null}
            dirty={dirty}
            onSelect={(id) => {
              setActiveTab(id);
              setView("file");
            }}
            onClose={closeTab}
          />
        ) : null}

        {error && !home ? (
          <p className="st-error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="st-main-body">
          {tabs.map((tab) => (
            <FileView
              key={tab.id}
              node={tab}
              hidden={!fileOnScreen || tab.id !== activeTab}
              onDirty={markDirty}
              onSaved={() => setTreeRevision((value) => value + 1)}
            />
          ))}
          {center}
        </div>
      </main>

      <div
        className="st-grip st-grip-panel"
        role="separator"
        aria-orientation="vertical"
        aria-label="Ширина обсуждения"
        tabIndex={panelVisible && !solo ? 0 : -1}
        onPointerDown={(event) => startResize(event, panelEdge)}
        onKeyDown={(event) => resizeByKey(event, panelEdge)}
      />

      <StudioPanel
        messages={messages}
        live={live}
        error={error}
        busy={busy}
        ready={workspace.runtime.ready}
        ephemeral={workspace.runtime.ephemeral}
        loaded={loaded}
        sources={chosen}
        materials={documents.length}
        model={model}
        models={workspace.runtime.models}
        selectedReport={shown?.id ?? null}
        onModel={setModel}
        onSelectReport={(id) => {
          setSelectedReport(id);
          setView("report");
          setPane("main");
        }}
        onSend={(prompt, attachments) => void run(prompt, attachments)}
        onStop={() => abort.current?.abort()}
        onCollapse={() => setPanelOpen(false)}
      />

      {/* Свёрнутую колонку нужно чем-то вернуть: кнопка, которая её прячет,
          уезжает вместе с ней. */}
      {!panelVisible && !home ? (
        <button
          type="button"
          className="st-reveal"
          onClick={() => setPanelOpen(true)}
          aria-label="Показать обсуждение"
          data-tip="Показать обсуждение · Ctrl J"
        >
          <PanelIcon />
        </button>
      ) : null}

      {/* Сообщения о состоянии для экранных дикторов: загрузка, начало и конец разбора. */}
      <p className="st-sr" role="status" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}
