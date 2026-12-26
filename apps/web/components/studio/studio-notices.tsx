/**
 * Чего не хватает в настройке.
 *
 * Сначала последствие обычными словами, а имя переменной — в подробностях:
 * оно нужно одному человеку, который разворачивает Lura, а строку видят все.
 */
export function StudioNotices({ ready, ephemeral }: { ready: boolean; ephemeral: boolean }) {
  return (
    <>
      {!ready ? (
        <div className="st-notice">
          <p>Ответы пока недоступны: модель не настроена.</p>
          <details>
            <summary>Как исправить</summary>
            <p>Задайте GEMINI_API_KEY в переменных окружения и перезапустите приложение.</p>
          </details>
        </div>
      ) : null}
      {ephemeral ? (
        <div className="st-notice">
          <p>Материалы и разборы пропадут при перезапуске: хранилище временное.</p>
          <details>
            <summary>Как исправить</summary>
            <p>Задайте STUDIO_DATABASE_URL — тогда они будут храниться в базе.</p>
          </details>
        </div>
      ) : null}
    </>
  );
}
