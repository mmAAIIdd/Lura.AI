"use client";

import { useEffect, useRef } from "react";

import { PanelIcon } from "@/components/studio/icons";
import { ReportMarkdown } from "@/components/studio/report-markdown";
import { StudioComposer, type ComposerAttachment } from "@/components/studio/studio-composer";
import { StudioNotices } from "@/components/studio/studio-notices";
import { parsePrompt } from "@/lib/studio/command";
import { cx } from "@/lib/studio/cx";
import type { LuraModel, RunMode, StudioDocument, StudioMessage, ToolTrace } from "@/lib/studio/types";

/**
 * Обсуждение — правая колонка.
 *
 * Здесь разговор с Lura: переписка и поле ввода. Короткий ответ живёт здесь
 * целиком, отчёт открывается в центре. Новый разбор, материалы, список разборов
 * и файлы — в левой колонке: они про проект, а не про разговор.
 *
 * Полный разбор включается кнопкой «Отчёт» у поля ввода, а материалы, на
 * которых Lura отвечает, открываются в левой колонке. Про состав материалов
 * говорит первая строка переписки: переоценить доступ агента к данным — значит
 * поверить ответу, у которого нет опоры.
 */

const TOOL_LABEL: Record<string, string> = {
  web_search: "Ищет в интернете",
  fetch_url: "Читает страницу",
  search_documents: "Ищет в материалах",
  read_document: "Читает материал",
  analyze_table: "Считает показатели",
  count_groups: "Считает темы",
  list_project: "Смотрит файлы проекта",
  read_project_file: "Открывает файл",
  create_folder: "Создаёт папку",
  write_project_file: "Записывает файл",
};

/** Отчёт в переписке — одной-двумя фразами без разметки: целиком он лежит в центре. */
function brief(markdown: string, limit = 180): string {
  /* В отчёте по контракту есть строка «Вывод» — она и есть краткое описание. */
  const verdict = /^\s*(?:[-*•]\s+)?\*\*Вывод[.:]?\*\*[.:]?\s*(?:[—–-]\s*)?(.+)$/m.exec(markdown)?.[1];
  const flat = (verdict ? verdict.charAt(0).toUpperCase() + verdict.slice(1) : markdown)
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^\s{0,3}\|.*$/gm, "")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (flat.length <= limit) return flat;
  const window = flat.slice(0, limit + 60);
  const stop = Math.max(window.lastIndexOf(". "), window.lastIndexOf("! "), window.lastIndexOf("? "));
  return stop > 60 ? window.slice(0, stop + 1) : `${flat.slice(0, limit).trimEnd()}…`;
}

type Props = {
  messages: StudioMessage[];
  live: { text: string; tools: ToolTrace[]; mode: RunMode | null } | null;
  error: string | null;
  busy: boolean;
  ready: boolean;
  ephemeral: boolean;
  loaded: boolean;
  /** Материалы, отмеченные для ответа. */
  sources: StudioDocument[];
  /** Сколько материалов загружено всего. */
  materials: number;
  model: LuraModel;
  models: LuraModel[];
  selectedReport: string | null;
  onModel: (model: LuraModel) => void;
  onSelectReport: (messageId: string) => void;
  onSend: (prompt: string, attachments: ComposerAttachment[]) => void;
  onStop: () => void;
  onCollapse: () => void;
};

export function StudioPanel({
  messages,
  live,
  error,
  busy,
  ready,
  ephemeral,
  loaded,
  sources,
  materials,
  model,
  models,
  selectedReport,
  onModel,
  onSelectReport,
  onSend,
  onStop,
  onCollapse,
}: Props) {
  const bottom = useRef<HTMLDivElement>(null);
  const stream = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    const node = stream.current;
    if (!node) return;
    const onScroll = () => {
      stick.current = node.scrollHeight - node.scrollTop - node.clientHeight < 80;
    };
    node.addEventListener("scroll", onScroll, { passive: true });
    return () => node.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    stick.current = true;
  }, [messages.length]);

  useEffect(() => {
    if (stick.current) bottom.current?.scrollIntoView({ block: "end" });
  }, [messages.length, live?.tools.length, live?.text]);

  /* Приветствие говорит о фактическом контексте, а не о приложении вообще:
     «источники не выбраны» — только когда список материалов уже получен. */
  const greeting = !loaded
    ? null
    : !materials
      ? "Материалов пока нет. Загрузите их в разделе «Материалы» слева — и спрашивайте по ним."
      : !sources.length
        ? "Ни один материал не отмечен для ответов. Отметьте нужные в «Материалах»."
        : `Спросите по материалам (${sources.length} из ${materials}) — ответ придёт сюда. Для отчёта включите «Отчёт» у поля ввода.`;

  return (
    <section className="st-panel" aria-label="Обсуждение">
      <header className="st-panel-head">
        <h2 className="st-panel-title">Обсуждение</h2>

        <div className="st-panel-actions">
          <button
            type="button"
            className="st-act"
            onClick={onCollapse}
            aria-label="Скрыть обсуждение"
            data-tip="Скрыть · Ctrl J"
          >
            <PanelIcon />
          </button>
        </div>
      </header>

      <div className="st-stream" ref={stream}>
        <StudioNotices ready={ready} ephemeral={ephemeral} />

        {!messages.length && !live && greeting ? <p className="st-hint">{greeting}</p> : null}

        {messages.map((message) => {
          if (message.role === "user") {
            const parsed = parsePrompt(message.text);
            return (
              <article className="st-said" key={message.id}>
                {parsed.mode === "report" ? <span className="st-said-kind">Разбор</span> : null}
                <p>{parsed.text || parsed.raw}</p>
                {message.attachments?.length ? (
                  <div className="st-said-files">
                    {message.attachments.map((file) => (
                      <span key={file.name}>{file.name}</span>
                    ))}
                  </div>
                ) : null}
              </article>
            );
          }
          return (
            <Reply
              key={message.id}
              message={message}
              active={selectedReport === message.id}
              onSelect={() => onSelectReport(message.id)}
            />
          );
        })}

        {live ? (
          <article className="st-reply">
            {live.mode === "report" ? (
              <p className="st-reply-state" role="status">
                Разбор выполняется — ход работы виден в центре.
              </p>
            ) : (
              <>
                <ToolList tools={live.tools} running />
                {live.text ? (
                  <div className="st-reply-body">
                    <ReportMarkdown source={live.text} />
                  </div>
                ) : null}
              </>
            )}
          </article>
        ) : null}

        {error ? (
          <p className="st-error" role="alert">
            {error}
          </p>
        ) : null}

        <div ref={bottom} />
      </div>

      <StudioComposer busy={busy} model={model} models={models} onModel={onModel} onSend={onSend} onStop={onStop} />
    </section>
  );
}

function Reply({
  message,
  active,
  onSelect,
}: {
  message: StudioMessage;
  active: boolean;
  onSelect: () => void;
}) {
  /* Разговорный ответ в центр не уходит, поэтому здесь он целиком и с
     разметкой: список или маленькая таблица без неё превращаются в кашу. */
  if (message.mode === "chat") {
    return (
      <article className="st-reply">
        <ToolList tools={message.tools ?? []} />
        <div className="st-reply-body">
          <ReportMarkdown source={message.text} />
        </div>
      </article>
    );
  }

  return (
    <article className="st-reply">
      <button
        type="button"
        className={cx("st-reply-report", active && "is-active")}
        onClick={onSelect}
        aria-current={active ? "true" : undefined}
      >
        <span className="st-reply-kind">Отчёт готов</span>
        <span className="st-reply-brief">{brief(message.text)}</span>
        <span className="st-reply-more">{active ? "Открыт в центре" : "Открыть отчёт"}</span>
      </button>
    </article>
  );
}

function ToolList({ tools, running }: { tools: ToolTrace[]; running?: boolean }) {
  if (!tools.length) {
    return running ? (
      <p className="st-tool-idle" role="status">
        Lura думает…
      </p>
    ) : null;
  }

  return (
    <div className="st-tools">
      {tools.map((trace, index) => (
        <div key={`${trace.name}-${index}`} className={cx("st-tool", !trace.ok && "is-failed")}>
          <span className="st-tool-name">{TOOL_LABEL[trace.name] ?? trace.name}</span>
          {trace.argument ? (
            <span className="st-tool-arg" title={trace.argument}>
              {trace.argument}
            </span>
          ) : null}
          <span className="st-tool-note">{trace.summary || (running ? "…" : "")}</span>
        </div>
      ))}
    </div>
  );
}
