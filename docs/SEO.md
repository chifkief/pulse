# Pulse: индексация и подтверждение сайта

Название: **Pulse — Website Uptime & Performance Monitoring**. Автор: **Phutow**.
Основной адрес: https://pulse-production-ec4c3de3.up.railway.app/.

Главная предварительно рендерится при сборке из существующего компонента Landing: текст, ссылки и метаданные присутствуют в первоначальном HTML без JavaScript. Дизайн и функции не меняются. JSON-LD содержит WebSite, WebPage, WebApplication и автора Person; цен, отзывов, рейтингов, SLA и неподтверждённых возможностей нет. Open Graph и Twitter Card используют оригинальную карточку `og-image.png` 1200×630.

## Какие страницы индексируются

| Адрес | Политика |
|---|---|
| `/` | Индексация разрешена, canonical без query-параметров |
| `/login`, `/register` | Отдельные title/description/canonical, но `noindex, nofollow, nosnippet` |
| `/app` и все вложенные маршруты, включая админку | Приватный HTML shell без пользовательских данных; meta robots и HTTP `X-Robots-Tag: noindex, nofollow, nosnippet` |
| `/api/*`, health/readiness, документация API | HTTP `X-Robots-Tag: noindex, nofollow, nosnippet`; аутентификация API сохраняется |
| Несуществующие страницы | Настоящий HTTP 404 и `noindex`, без подмены главной |
| `/robots.txt`, `/sitemap.xml`, CSS/JS и публичная картинка | Доступны роботам |

В sitemap только главная. Якоря features/how/privacy — части одной страницы, а не отдельные URL. Переключение языка не создаёт отдельных адресов, поэтому ложных hreflang нет. На клиентских переходах публичный JSON-LD/canonical/OG удаляются при открытии кабинета. robots.txt разрешает обход: это необходимо, чтобы робот прочитал `noindex`. Запрет обхода через Disallow сам по себе не гарантирует удаления URL из выдачи. Защита данных основана на серверной авторизации, а не robots.txt.

## Google Search Console

1. Откройте https://search.google.com/search-console/ и добавьте ресурс типа **«Ресурс с префиксом в URL»**: `https://pulse-production-ec4c3de3.up.railway.app/`. Domain property для `railway.app` не подходит: его DNS вам не принадлежит.
2. Выберите **HTML-тег**. Из `<meta name="google-site-verification" content="ВАШ_ТОКЕН" />` скопируйте только значение `content`.
3. В Railway → проект Pulse → web-сервис `pulse` → Variables задайте `GOOGLE_SITE_VERIFICATION=ВАШ_ТОКЕН`. Примените изменение и дождитесь успешного размещения. Токен должен быть выдан именно вашему Google-аккаунту; демонстрационных токенов в проекте нет.
4. В исходном HTML главной проверьте наличие `<meta name="google-site-verification" ...>`, затем нажмите «Подтвердить» в Google. Тег вставляется сервером, вход в Pulse не нужен. Не удаляйте токен после подтверждения.
5. В разделе **Sitemaps / Файлы Sitemap** отправьте `https://pulse-production-ec4c3de3.up.railway.app/sitemap.xml`.
6. В «Проверка URL» укажите главную, запустите проверку опубликованной страницы и при необходимости «Запросить индексирование». Проверьте выбранный canonical и отсутствие запрета индексации. Для `/app` ожидается запрет индексации.

Владелец должен сам войти в Google и получить свой токен. SEO-подготовка не означает, что ресурс уже подтверждён или Google уже включил его в поиск. Сроки и попадание в выдачу определяет поисковик.

## Bing и Яндекс

- Bing Webmaster Tools: https://www.bing.com/webmasters/ — добавьте тот же сайт, выберите метатег и задайте `BING_SITE_VERIFICATION` из `content` тега `msvalidate.01` в Railway web. Можно использовать поддерживаемый Bing импорт из подтверждённого Search Console.
- Яндекс Вебмастер: https://webmaster.yandex.ru/ — добавьте HTTPS-сайт, выберите метатег и задайте `YANDEX_SITE_VERIFICATION` из `content` тега `yandex-verification`. После размещения подтвердите права.
- В обоих сервисах отправьте `/sitemap.xml`. Никаких User-agent исключений, CAPTCHA или входа для главной нет.

## Смена домена и другие способы размещения

Canonical, OG-адреса и sitemap генерируются при сборке из `VITE_SITE_URL` (HTTP(S) origin без пути и завершающего слеша). При смене домена измените build argument `VITE_SITE_URL`, `APP_ORIGIN` web-сервиса и настройки хостинга, затем пересоберите. Это публичное значение. Не подставляйте произвольный Host входящего запроса в canonical.

Для локальной сборки `frontend` можно задать `VITE_SITE_URL` через окружение или `.env.production.local`. Три verification-переменные также поддерживаются сборкой через окружение или env-файл Vite. Для Docker Compose они передаются как build arguments фронтенда: после изменения выполняется `docker compose up -d --build frontend`. В Railway используется серверная вставка метатега, поэтому токен можно менять без редактирования исходников. Переменные `.env` и рабочая база в Git не добавляются.

Проверки: `pnpm build` включает `scripts/check-seo.mjs`; `pnpm test` проверяет смену метаданных; серверные `tests/test_seo.py` проверяют crawler-доступ, токены, статусы и noindex. Локальная конфигурация nginx обновлена, но без Docker она проверяется статически; фактическая облачная раздача проверяется после размещения.

## Официальные инструкции

- Google: https://support.google.com/webmasters/answer/9008080
- Google: https://developers.google.com/search/docs/crawling-indexing/block-indexing
- JavaScript SEO: https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics
- Яндекс Sitemap: https://yandex.ru/support/webmaster/ru/indexing-options/sitemap
- Bing robots: https://www.bing.com/webmasters/help/robots-meta-tags-and-attributes-that-bing-supports-5198d240
