"use client";

import { useId, useState, type ReactNode } from "react";

import { ChevronIcon } from "@/components/studio/icons";
import { cx } from "@/lib/studio/cx";

/**
 * Раздел левой колонки: заголовок, который сворачивает содержимое, и
 * действия раздела.
 *
 * Разделов два — разборы и файлы, — и на невысоком экране они
 * целиком не помещаются: свернуть ненужный сейчас удобнее, чем прокручивать
 * мимо него.
 */

type Props = {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
};

export function SideSection({ title, actions, children, defaultOpen = true }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();

  return (
    <section className={cx("st-side-section", !open && "is-closed")} aria-labelledby={`${id}-title`}>
      <div className="st-side-head">
        <h2 className="st-side-title" id={`${id}-title`}>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={`${id}-body`}
            onClick={() => setOpen((value) => !value)}
          >
            {title}
            <span className={cx("st-side-caret", open && "is-open")} aria-hidden="true">
              <ChevronIcon />
            </span>
          </button>
        </h2>
        {actions ? <div className="st-side-actions">{actions}</div> : null}
      </div>
      <div className="st-side-body" id={`${id}-body`} hidden={!open}>
        {children}
      </div>
    </section>
  );
}
