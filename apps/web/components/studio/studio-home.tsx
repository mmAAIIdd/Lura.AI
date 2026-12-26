"use client";

import { useRef, useState } from "react";

import { CompareIcon, ComplaintIcon, DropIcon, LayersIcon, TagIcon } from "@/components/studio/icons";
import {
  StudioComposer,
  type ComposerAttachment,
  type ComposerDraft,
  type ComposerSeed,
} from "@/components/studio/studio-composer";
import { StudioNotices } from "@/components/studio/studio-notices";
import { cx } from "@/lib/studio/cx";
import type { LuraModel } from "@/lib/studio/types";

/**
 * Начало работы: крупное поле ввода, готовые задачи и материалы.
 *
 * Тому, у кого разборов ещё нет, показан пример отчёта: он объясняет, что
 * получится, быстрее любого описания. Пример подписан как вымышленный — цифры
 * на рабочем экране иначе примут за свои.
 */

const TASKS = [
  { icon: TagIcon, label: "Разобрать релиз", note: "Что изменилось и как это приняли", text: "Что изменилось после релиза ", report: true },
  { icon: DropIcon, label: "Объяснить просадку", note: "Когда началась и с чем совпала", text: "Почему просела метрика ", report: true },
  {
    icon: ComplaintIcon,
    label: "Найти жалобы",
    note: "Темы отзывов с количеством",
    text: "Какие жалобы повторяются в отзывах чаще всего? Сгруппируй по темам и посчитай.",
    report: false,
  },
  {
    icon: CompareIcon,
    label: "Сравнить периоды",
    note: "Показатели до и после",
    text: "Сравни показатели за последние две недели с предыдущими двумя: что выросло, что упало?",
    report: false,
  },
] as const;

type Props = {
  loaded: boolean;
  ready: boolean;
  ephemeral: boolean;
  error: string | null;
  busy: boolean;
  /** Отмечено для ответов и загружено всего. */
  chosen: number;
  materials: number;
  showExample: boolean;
  model: LuraModel;
  models: LuraModel[];
  draft: React.RefObject<ComposerDraft>;
  onModel: (model: LuraModel) => void;
  onSend: (prompt: string, attachments: ComposerAttachment[]) => void;
  onStop: () => void;
  onUpload: (files: File[]) => Promise<void>;
  onOpenMaterials: () => void;
};

export function StudioHome(props: Props) {
  const { loaded, materials, chosen, draft } = props;
  const [seed, setSeed] = useState<ComposerSeed>({ ...draft.current, token: 0 });
  const [over, setOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function upload(files: File[]) {
    if (!files.length || uploading) return;
    setUploading(true);
    try {
      await props.onUpload(files);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div
      className={cx("st-home", over && "is-over")}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setOver(false);
        void upload(Array.from(event.dataTransfer.files));
      }}
    >
      <div className="st-home-inner">
        <h1>Что разберём?</h1>

          <StudioComposer
            large
            seed={seed}
            busy={props.busy}
            model={props.model}
            models={props.models}
            onModel={props.onModel}
            onSend={props.onSend}
            onStop={props.onStop}
            onDraft={(next) => {
              draft.current = next;
            }}
          />

        {loaded ? (
          <div className="st-feed">
            <LayersIcon />
            <span>
              {uploading
                ? "Загружаем файлы…"
                : over
                  ? "Отпустите — файлы попадут в материалы"
                  : materials
                    ? `Отвечает по материалам: ${chosen} из ${materials}`
                    : "Отзывов, релизов и метрик пока нет"}
            </span>
            <button
              type="button"
              className="st-link"
              disabled={uploading}
              onClick={() => (materials ? props.onOpenMaterials() : input.current?.click())}
            >
              {materials ? "Изменить" : "Добавить файлы"}
            </button>
            <input
              ref={input}
              type="file"
              multiple
              hidden
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = "";
                void upload(files);
              }}
            />
          </div>
        ) : null}

        {props.error ? (
          <p className="st-error" role="alert">
            {props.error}
          </p>
        ) : null}
        <StudioNotices ready={props.ready} ephemeral={props.ephemeral} />

        <div className="st-tasks">
          {TASKS.map((task) => (
            <button
              key={task.label}
              type="button"
              className="st-task-pick"
              onClick={() => {
                setSeed({ text: task.text, report: task.report, token: Date.now() });
              }}
            >
              <task.icon />
              <span>
                <strong>{task.label}</strong>
                <small>{task.note}</small>
              </span>
            </button>
          ))}
        </div>

        {props.showExample ? <Example /> : null}
      </div>
    </div>
  );
}

function Example() {
  return (
    <section className="st-example" aria-labelledby="st-example-title">
      <header>
        <h2 id="st-example-title">Почему просела оплата</h2>
        <span>Пример отчёта, данные вымышлены</span>
      </header>

      <div className="st-example-body">
        <figure>
          <figcaption>Конверсия в оплату, Android</figcaption>
          <svg
            viewBox="0 0 320 150"
            role="img"
            aria-label="Конверсия держалась около 6,1 %, после релиза 4.2 опустилась до 4,8 %"
          >
            <path className="st-example-grid" d="M0 30H320M0 75H320M0 120H320" />
            <path className="st-example-release" d="M168 12V138" />
            <path
              className="st-example-line"
              d="M4 44 28 38 52 47 76 40 100 43 124 36 148 42 168 40 192 66 216 88 240 97 264 92 288 101 312 98"
            />
            <circle cx="168" cy="40" r="4.5" />
            <circle cx="312" cy="98" r="4.5" />
            <text x="176" y="22">релиз 4.2</text>
            <text x="4" y="24">6,1 %</text>
            <text x="316" y="122" textAnchor="end">4,8 %</text>
          </svg>
        </figure>

        <div className="report">
          <p className="report-mark is-fact">
            <strong className="report-tag is-fact">Факт</strong> — оплату завершают 4,8 % вместо 6,1 %.
          </p>
          <p className="report-mark is-corr">
            <strong className="report-tag is-corr">Корреляция</strong> — спад начался в день релиза 4.2.
          </p>
          <p className="report-mark is-hypo">
            <strong className="report-tag is-hypo">Гипотеза</strong> — новый шаг с адресом не помещается на маленьких
            экранах.
          </p>
        </div>
      </div>
    </section>
  );
}
