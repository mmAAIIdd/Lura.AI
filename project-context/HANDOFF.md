# Handoff

Working revision or path, latest verified result, and the next action.

- Revision: ветка `studio-redesign` (от main 01a7ba4): студия, модуль агентов, обновление Next.js до 15.5.31. В main не влито.
- Изменения: старые файлы Claude удалены (`git rm`), из `.claude/settings.json` убран только блок хука, установлен модуль агентов (профиль `web`).
- 2026-12-26: модуль агентов обновлён из `Agents-repo` (`--update`, `--mcp=playwright`): добавлены хуки, команды `.claude/commands/`, CI-файл; прежние версии в `.agents/backup/`. Копия из родительской `Lura/` перенесена в `Desktop/Lura-harness-old`. `validate.mjs` прошёл; автопроверки не находят тестов, так как `package.json` лежит в `apps/web`.
- 2026-12-25: тесты и сборка продукта не запускались; 2026-12-26 установлены зависимости `apps/web` и запущен dev-сервер.
- 2026-12-26: переделаны боковая панель и стартовый экран Studio (`apps/web/app/studio/*.css`, `apps/web/components/studio/`).
- 2026-12-26: модуль агентов обновлён до коммита 29a6329 из `Agents-repo`, профиль `all` (добавлены навыки по базам данных и Supabase). Агенты запускаются сами и параллельно. `validate.mjs` прошёл; автопроверки по-прежнему не находят тестов в `apps/web`.
- Дальше: ждём оценку вида Studio от пользователя; вход и публичные страницы ещё в старом стиле. До запуска: ключи Supabase, Gemini и база, лимит запусков разбора, DNS-rebinding в `net.ts`. Открыто: коммитить ли новый воркфлоу; оставить ли запрет `Read(./.agents/skills/**)` в `.claude/settings.json`, он мешает субагентам читать навыки.
