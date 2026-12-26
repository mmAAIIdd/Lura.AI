"use client";

import { Fragment, useMemo, type MouseEvent, type ReactNode } from "react";

import { FigureIssue, ReportChart, ReportTable } from "@/components/studio/report-figures";
import { parseChartSpec, parseTableSpec } from "@/lib/studio/chart";

/**
 * Рендер отчёта.
 *
 * Отдельно от components/markdown.tsx: тому хватает заголовков и списков, а
 * здесь нужны таблицы — сравнение «до и после» агент выдаёт именно ими, и без
 * поддержки таблиц отчёт превращается в строку с палками. Библиотека не
 * ставится: приложение живёт без рантайм-зависимостей, а нужен разбор шести
 * видов блоков. Ничего не вставляется как HTML.
 */

/* Пометки достоверности и подписи «Итога» заданы контрактом вывода в
   lib/studio/prompt.ts. Их нет — текст выводится обычным абзацем. */
const MARKS: Record<string, string> = { Факт: "is-fact", Корреляция: "is-corr", Гипотеза: "is-hypo" };
const LABELLED =
  /^\*\*(Факт|Корреляция|Гипотеза|Вывод|Основания|Ограничения|Гипотезы|Следующий шаг)[.:]?\*\*[.:]?\s*(?:[—–-]\s*)?/;

type Labelled = { className: string; body: ReactNode };

function labelled(text: string): Labelled | null {
  const match = LABELLED.exec(text);
  if (!match) return null;
  const mark = MARKS[match[1]];
  if (mark) return { className: `report-mark ${mark}`, body: renderInline(text) };
  const rest = text.slice(match[0].length);
  return {
    className: match[1] === "Вывод" ? "report-key is-lead" : "report-key",
    body: (
      <>
        <b>{match[1]}</b>
        <span>{renderInline(rest)}</span>
      </>
    ),
  };
}

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*|\[[^\]]+\]\([^)\s]+\))/g;

function renderInline(text: string): ReactNode[] {
  return text.split(INLINE).filter(Boolean).map((token, index) => {
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      const inner = token.slice(2, -2);
      const mark = MARKS[inner.replace(/[.:]$/, "")];
      return (
        <strong key={index} className={mark ? `report-tag ${mark}` : undefined}>
          {inner}
        </strong>
      );
    }
    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      return <code key={index}>{token.slice(1, -1)}</code>;
    }
    if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      return <em key={index}>{token.slice(1, -1)}</em>;
    }
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token);
    if (link) {
      const href = link[2];
      /* Ссылка на раздел этого же отчёта — из «Итога» к основанию вывода. */
      if (/^#section-[\w-]+$/.test(href)) {
        return (
          <a key={index} href={href} onClick={jumpToSection}>
            {link[1]}
          </a>
        );
      }
      /* Только http(s): javascript: в ссылке из ответа модели — это XSS. */
      if (/^https?:\/\//i.test(href)) {
        return (
          <a key={index} href={href} target="_blank" rel="noreferrer noopener">
            {link[1]}
          </a>
        );
      }
      return <Fragment key={index}>{link[1]}</Fragment>;
    }
    return <Fragment key={index}>{token}</Fragment>;
  });
}

/**
 * Метка раздела для ссылок из «Итога».
 *
 * Метка, а не id: один и тот же отчёт бывает открыт сразу в нескольких местах —
 * в окне вывода и во вкладке файла, — и одинаковые id на странице ломали бы
 * переход. Раздел ищется внутри того отчёта, где нажали ссылку.
 */
function sectionKey(text: string): string | null {
  if (/^итог/i.test(text)) return "summary";
  if (/^источник/i.test(text)) return "sources";
  const numbered = /^(\d+)[.)]?\s/.exec(text);
  return numbered ? numbered[1] : null;
}

function jumpToSection(event: MouseEvent<HTMLAnchorElement>) {
  event.preventDefault();
  const key = event.currentTarget.getAttribute("href")?.slice("#section-".length) ?? "";
  const target = event.currentTarget
    .closest(".report")
    ?.querySelector<HTMLElement>(`[data-section="${key}"]`);
  if (!target) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  /* Фокус переезжает к разделу: иначе с клавиатуры переход виден глазу, но
     следующий Tab возвращает к ссылке в «Итоге». */
  target.focus({ preventScroll: true });
}

type Block =
  | { kind: "heading"; level: 2 | 3 | 4; text: string }
  | { kind: "list"; ordered: boolean; start: number; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "code"; text: string }
  | { kind: "figure"; figure: "chart" | "table"; text: string }
  | { kind: "quote"; text: string }
  | { kind: "rule" }
  | { kind: "paragraph"; text: string };

function tableCells(line: string): string[] {
  return line.replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
}

function isDivider(line: string): boolean {
  return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(line.trim());
}

function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let paragraph: string[] = [];

  const flush = () => {
    if (paragraph.length) {
      blocks.push({ kind: "paragraph", text: paragraph.join(" ") });
      paragraph = [];
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      flush();
      continue;
    }

    if (trimmed.startsWith("```")) {
      flush();
      const language = trimmed.slice(3).trim().toLowerCase();
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        body.push(lines[i]);
        i += 1;
      }
      const text = body.join("\n");
      /* Блок «lura-chart» или «lura-table» — не код, а фигура: модель кладёт
         в него данные, рисует приложение. */
      if (language === "lura-chart" || language === "lura-table") {
        blocks.push({ kind: "figure", figure: language === "lura-chart" ? "chart" : "table", text });
      } else {
        blocks.push({ kind: "code", text });
      }
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      flush();
      const depth = heading[1].length;
      blocks.push({ kind: "heading", level: depth <= 2 ? 2 : depth === 3 ? 3 : 4, text: heading[2] });
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flush();
      blocks.push({ kind: "rule" });
      continue;
    }

    if (trimmed.startsWith("|") && isDivider(lines[i + 1] ?? "")) {
      flush();
      const head = tableCells(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(tableCells(lines[i].trim()));
        i += 1;
      }
      i -= 1;
      blocks.push({ kind: "table", head, rows });
      continue;
    }

    if (trimmed.startsWith("> ")) {
      flush();
      blocks.push({ kind: "quote", text: trimmed.slice(2) });
      continue;
    }

    const bullet = /^[-*•]\s+(.*)$/.exec(trimmed);
    const numbered = /^(\d+)[.)]\s+(.*)$/.exec(trimmed);
    if (bullet || numbered) {
      flush();
      const ordered = Boolean(numbered);
      const previous = blocks[blocks.length - 1];
      const item = (bullet ? bullet[1] : numbered![2]).trim();
      if (previous?.kind === "list" && previous.ordered === ordered) previous.items.push(item);
      /* Нумерация берётся из самого текста. Вложенные пояснения разрывают
         список, и без start второй пункт «2.» отрисовывался снова единицей —
         в отчёте с решениями это читается как две разные первые задачи. */
      else blocks.push({ kind: "list", ordered, start: ordered ? Number(numbered![1]) || 1 : 1, items: [item] });
      continue;
    }

    /* Подписанные строки идут подряд без пустой между ними — каждая сама по себе. */
    if (LABELLED.test(trimmed)) flush();
    paragraph.push(trimmed);
  }

  flush();
  return blocks;
}

export function ReportMarkdown({ source }: { source: string }) {
  /* Во время потока компонент перерисовывается на каждом токене, а текст к
     концу отчёта разрастается до тысяч символов: без памяти разбор гоняется
     заново сотни раз подряд. */
  const blocks = useMemo(() => parseBlocks(source), [source]);

  return (
    <div className="report">
      {blocks.map((block, index) => {
        if (block.kind === "heading") {
          const Tag = (`h${block.level}` as unknown) as "h2";
          const section = block.level === 2 ? sectionKey(block.text) : null;
          return (
            <Tag key={index} data-section={section ?? undefined} tabIndex={section ? -1 : undefined}>
              {renderInline(block.text)}
            </Tag>
          );
        }
        if (block.kind === "list") {
          if (block.ordered) {
            return (
              <ol key={index} start={block.start}>
                {block.items.map((item, position) => (
                  <li key={position}>{renderInline(item)}</li>
                ))}
              </ol>
            );
          }
          const rows = block.items.map(labelled);
          return (
            <ul key={index} className={rows.every(Boolean) ? "has-marks" : undefined}>
              {block.items.map((item, position) => (
                <li key={position} className={rows.every(Boolean) ? rows[position]?.className : undefined}>
                  {rows.every(Boolean) ? rows[position]?.body : renderInline(item)}
                </li>
              ))}
            </ul>
          );
        }
        if (block.kind === "table") {
          return (
            <div className="report-table" key={index}>
              <table>
                <thead>
                  <tr>
                    {block.head.map((cell, position) => (
                      <th key={position}>{renderInline(cell)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {row.map((cell, position) => (
                        <td key={position}>{renderInline(cell)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (block.kind === "figure") {
          if (block.figure === "chart") {
            const parsed = parseChartSpec(block.text);
            return "issue" in parsed
              ? <FigureIssue key={index} issue={parsed.issue} />
              : <ReportChart key={index} spec={parsed.spec} />;
          }
          const parsed = parseTableSpec(block.text);
          return "issue" in parsed
            ? <FigureIssue key={index} issue={parsed.issue} />
            : <ReportTable key={index} spec={parsed.spec} />;
        }
        if (block.kind === "code") return <pre key={index}>{block.text}</pre>;
        if (block.kind === "quote") return <blockquote key={index}>{renderInline(block.text)}</blockquote>;
        if (block.kind === "rule") return <hr key={index} />;
        const row = labelled(block.text);
        return (
          <p key={index} className={row?.className}>
            {row ? row.body : renderInline(block.text)}
          </p>
        );
      })}
    </div>
  );
}
