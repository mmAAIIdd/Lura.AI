# Project map

Entrypoints, module boundaries and check commands that were actually run.

Составлено 2026-12-25 чтением кода на коммите 01a7ba4. Приложение не запускалось.

## Что это

Lura разбирает релизы, отзывы и метрики продукта и готовит отчёты.

## Модули

| Путь | Что там |
| --- | --- |
| `apps/web` | Next.js 15, React 19, TypeScript, порт 3001. Весь нынешний продукт: вход, публичные страницы, Studio |
| `apps/web/app` | Страницы: `(sections)/`, `login`, `register`, `studio`, `auth/`; роуты `api/studio/` |
| `apps/web/middleware.ts` | Сессия и защита маршрутов |
| `apps/web/lib/studio` | Агент на Gemini: `agent.ts`, `tools.ts`, `prompt.ts`, `gemini.ts`, поиск, RAG, `net.ts` |
| `apps/web/lib/studio/store` | Хранилище: файлы `.lura-studio/` или Postgres, схема `studio`, разделение по `owner_id` |
| `apps/web/lib/supabase` | Вход через Google (Supabase) |
| `apps/web/components/studio` | Интерфейс рабочего пространства |
| `apps/api` | FastAPI, SQLAlchemy, Redis, Alembic (0001–0007): своя авторизация, проекты, документы, провайдеры моделей |
| `supabase/` | `studio.sql` и миграция `public.profiles` |
| `infra/nginx`, `docker-compose.yml` | Локальное развёртывание |

Веб-приложение, судя по коду, больше не обращается к `apps/api`.

## Команды проверки

Ни одна пока не запускалась: зависимости не установлены, а `apps/api` требует Python 3.12 (на машине 3.11).

Объявлены в репозитории:

- `apps/web`: `npm run test`, `npm run lint` (tsc --noEmit), `npm run build`
- `apps/api`: `pytest`, `ruff` (см. `pyproject.toml`)

## Известные расхождения (по чтению кода)

- `README.md`, `AUTH_ARCHITECTURE.md`, `docker-compose.yml` описывают связку веба с API.
- Названия режимов на публичных страницах расходятся: «Возможности» против «Документации», «Вопросов», «Планов».
- API ссылается на `/dashboard`, `/verify-email`, `/reset-password`; таких страниц в `apps/web` нет.
- `lib/studio/net.ts`: проверка адресов пропускает часть IPv6-форм и уязвима к DNS-rebinding.
- Ключ Gemini передаётся в строке запроса.
