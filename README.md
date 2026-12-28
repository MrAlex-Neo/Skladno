# Skladno

Приложение для мерчандайзеров: снимает длинную полку и собирает её в одно фото. Всё работает на телефоне, без интернета.

- `app/` — приложение (Expo, React Native) и модуль склейки `app/modules/shelf-stitch` (C++, OpenCV)
- `experiments/` — проверка склейки на нарисованной полке
- `TZ.md` — первое техническое задание, часть решений с тех пор изменилась

## Запуск

Нужны Node 24, Xcode и Android Studio. Все команды выполняются в папке `app`.

```bash
cd app
npm ci
```

| Команда | Что делает |
|---|---|
| `npm run prebuild:ios` | Ставит пакеты и заново создаёт папку `ios` |
| `npm run prebuild:android` | Ставит пакеты и заново создаёт папку `android` |
| `npm run ios:online` | То же для iOS и запуск сервера разработки |
| `npm run android:online` | То же для Android и запуск на телефоне или эмуляторе |
| `npm run android:release` | Сборка Android для установки на телефон |
| `npm run types:check`, `npm run lint`, `npm test` | Проверки |

OpenCV для iPhone скачивается сам при первом `prebuild:ios`. На симуляторе iPhone приложение не собирается, нужен настоящий телефон.

## Сборка для TestFlight

1. Версия и номер сборки меняются в `app/app.json`: `version` и `ios.buildNumber`. Для каждой новой загрузки номер сборки должен вырасти.
2. `npm run prebuild:ios`
3. Открыть `ios/Skladno.xcworkspace`, выбрать **Any iOS Device**, затем **Product → Archive** и **Distribute App**.

## Ветки

Работа идёт в `dev`, в `main` она попадает через pull request.
