"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { ClipIcon, CloseIcon, FileIcon, SendIcon, StopIcon } from "@/components/studio/icons";
import { ModelPicker } from "@/components/studio/model-picker";
import { REPORT_COMMAND } from "@/lib/studio/command";
import { cx } from "@/lib/studio/cx";
import type { LuraModel } from "@/lib/studio/types";

/**
 * Поле ввода. Одно и то же на стартовом экране и в обсуждении: вложения,
 * режим разбора и выбор модели не должны отличаться от места к месту.
 */

export type ComposerAttachment = { name: string; mimeType: string; data: string; text?: string };

/* Предел на все вложения разом. Тело запроса на бессерверной площадке
   ограничено примерно 4.5 МБ, а base64 раздувает данные на треть — поэтому
   считается сумма, а не размер отдельного файла. */
const MAX_ATTACHMENTS_TOTAL_BYTES = 3 * 1024 * 1024;

function attachmentSize(attachment: ComposerAttachment): number {
  return attachment.text ? attachment.text.length : Math.floor(attachment.data.length * 0.75);
}

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Файл не прочитался."));
    reader.readAsDataURL(file);
  });
}

/** Недописанный запрос вместе с режимом: одно без другого отправит не то. */
export type ComposerDraft = { text: string; report: boolean };

/** Заготовка запроса. Новый token подставляет её заново, даже если текст тот же. */
export type ComposerSeed = ComposerDraft & { token: number };

type Props = {
  busy: boolean;
  model: LuraModel;
  models: LuraModel[];
  large?: boolean;
  seed?: ComposerSeed;
  onModel: (model: LuraModel) => void;
  onSend: (prompt: string, attachments: ComposerAttachment[]) => void;
  onStop: () => void;
  onDraft?: (draft: ComposerDraft) => void;
};

function fit(element: HTMLTextAreaElement) {
  element.style.height = "auto";
  element.style.height = `${Math.min(element.scrollHeight, 220)}px`;
}

export function StudioComposer({ busy, model, models, large, seed, onModel, onSend, onStop, onDraft }: Props) {
  const [value, setValue] = useState(seed?.text ?? "");
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  /* Полный разбор включается подписанной кнопкой у поля ввода: команду
     «/lur manager-dev start» нельзя ни запомнить, ни набрать без ошибки. */
  const [report, setReport] = useState(seed?.report ?? false);

  const fileInput = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    onDraft?.({ text: value, report });
    // Черновик меняется вместе с вводом; новая функция от родителя — не повод писать его снова.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, report]);

  /* Готовая задача только подставляется, а не отправляется: в ней почти всегда
     нужно дописать номер релиза или метрику. Layout-эффект — чтобы Enter сразу
     после нажатия не отправил прежний текст. */
  useLayoutEffect(() => {
    if (!seed?.token) return;
    setValue(seed.text);
    setReport(seed.report);
    const element = area.current;
    if (!element) return;
    element.value = seed.text;
    fit(element);
    element.focus();
    element.setSelectionRange(seed.text.length, seed.text.length);
  }, [seed]);

  async function attach(files: File[]) {
    setProblem(null);
    const next: ComposerAttachment[] = [];
    let budget = MAX_ATTACHMENTS_TOTAL_BYTES - attachments.reduce((sum, item) => sum + attachmentSize(item), 0);

    for (const file of files.slice(0, 6)) {
      if (file.size > budget) {
        setProblem(
          `«${file.name}» не помещается: на вложения к одному сообщению отведено 3 МБ. ` +
            "Большой файл загрузите в «Материалы» слева.",
        );
        continue;
      }
      budget -= file.size;
      try {
        if (file.type.startsWith("image/")) {
          next.push({ name: file.name, mimeType: file.type, data: await readAsBase64(file) });
        } else {
          next.push({ name: file.name, mimeType: file.type || "text/plain", data: "", text: await file.text() });
        }
      } catch {
        setProblem(`«${file.name}» не прочитался.`);
      }
    }
    if (next.length) setAttachments((current) => [...current, ...next].slice(0, 6));
  }

  function send() {
    const prompt = value.trim();
    if (!prompt || busy) return;
    onSend(report ? `${REPORT_COMMAND} ${prompt}` : prompt, attachments);
    setValue("");
    /* Поле могут убрать с экрана раньше, чем сработает эффект. */
    onDraft?.({ text: "", report: false });
    setAttachments([]);
    /* Режим разбора снимается после отправки: он стоит минут работы, и
       случайно уехать в него следующим вопросом нельзя. */
    setReport(false);
    if (area.current) area.current.style.height = "auto";
  }

  return (
    <div className={cx("st-composer", large && "is-large")}>
      {problem ? (
        <p className="st-composer-problem" role="alert">
          {problem}
        </p>
      ) : null}

      <div className={cx("st-composer-box", report && "is-report")}>
        <textarea
          ref={area}
          value={value}
          rows={large ? 2 : 1}
          placeholder={report ? "Что разобрать? Например: как встретили релиз 5.2" : "Спросите Lura"}
          aria-label={report ? "Что разобрать" : "Сообщение для Lura"}
          onChange={(event) => {
            setValue(event.target.value);
            fit(event.target);
          }}
          onKeyDown={(event) => {
            /* Enter отправляет, Shift+Enter переносит строку. */
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              send();
            }
          }}
          onPaste={(event) => {
            const files = Array.from(event.clipboardData.files);
            if (files.length) {
              event.preventDefault();
              void attach(files);
            }
          }}
        />

        {attachments.length ? (
          <div className="st-chips" aria-label="Вложения к этому сообщению">
            <span className="st-chips-label">Вложения:</span>
            {attachments.map((attachment, index) => (
              <span key={`${attachment.name}-${index}`} className="st-chip">
                <span className="st-chip-name">{attachment.name}</span>
                <button
                  type="button"
                  onClick={() => setAttachments((current) => current.filter((_, position) => position !== index))}
                  aria-label={`Убрать вложение «${attachment.name}»`}
                >
                  <CloseIcon />
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <div className="st-composer-row">
          <button
            type="button"
            className="st-icon"
            onClick={() => fileInput.current?.click()}
            disabled={busy}
            aria-label="Приложить файл или картинку к сообщению"
            data-tip="Приложить к сообщению"
          >
            <ClipIcon />
          </button>

          <button
            type="button"
            className={cx("st-mode", report && "is-on")}
            onClick={() => setReport((on) => !on)}
            disabled={busy}
            aria-pressed={report}
            data-tip="Полный разбор с отчётом, несколько минут"
          >
            <FileIcon />
            Отчёт
          </button>

          <span className="st-composer-gap" />

          <ModelPicker value={model} options={models} disabled={busy} onChange={onModel} />

          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              void attach(files);
            }}
          />

          {busy ? (
            <button type="button" className="st-send is-stop" onClick={onStop} aria-label="Остановить ответ" data-tip="Остановить">
              <StopIcon />
            </button>
          ) : (
            <button
              type="button"
              className="st-send"
              onClick={send}
              disabled={!value.trim()}
              aria-label="Отправить сообщение"
              data-tip="Отправить · Enter"
            >
              <SendIcon />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
