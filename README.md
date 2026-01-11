# VSCode Farm

Система для автоматизации создания рабочих мест на основе Visual Studio Code Web Server в Docker контейнерах.

## Быстрый старт

### Предварительные требования

- Docker и Docker Compose
- Git

### Запуск проекта

1. Перейдите в директорию `Src`:
   ```bash
   cd Src
   ```

2. Скопируйте файл `env.example` в `.env` и настройте переменные окружения:
   ```bash
   cp env.example .env
   ```

3. Запустите все сервисы:
   ```bash
   make up
   ```
   
   Или используйте docker-compose напрямую:
   ```bash
   docker-compose up -d
   ```

4. Проверьте статус сервисов:
   ```bash
   docker-compose ps
   ```

5. Доступ к сервисам:
   - Frontend: http://localhost:3000
   - Backend API: http://localhost:8000
   - Portainer: http://localhost:9000
   - PostgreSQL: localhost:5432

### Первый вход

При первом запуске автоматически создается администратор:
- **Логин:** `admin`
- **Пароль:** значение из переменной окружения `ADMIN_DEFAULT_PASSWORD` (по умолчанию: `admin`)

⚠️ **ВАЖНО:** При первом входе администратор должен изменить пароль.

## Использование Makefile

Для удобства управления проектом используйте команды из Makefile (в директории `Src`):

```bash
make help          # Показать все доступные команды
make build         # Собрать все Docker образы (включая VSCode)
make build-vscode  # Собрать только образ VSCode server
make up            # Запустить все сервисы
make down          # Остановить все сервисы
make logs          # Показать логи всех сервисов
make clean         # Остановить и удалить все контейнеры и volumes
```

## Структура проекта

```
vscode_farm/
├── Requirements/          # Документация требований
│   └── general_requirements.md
├── Docker/                # Dockerfile для VSCode контейнеров
│   └── Dockerfile
└── Src/                   # Исходный код проекта
    ├── backend/           # FastAPI backend приложение
    ├── frontend/          # Next.js frontend приложение
    ├── docker/            # Dockerfile для VSCode контейнеров
    ├── docker-compose.yml # Конфигурация для запуска всех сервисов
    ├── env.example        # Пример файла с переменными окружения
    └── Makefile           # Удобные команды для управления проектом
```

## Переменные окружения

Основные переменные окружения описаны в файле `Src/env.example`. Обязательно настройте:

- `SECRET_KEY` - секретный ключ для JWT токенов
- `POSTGRES_PASSWORD` - пароль для базы данных
- `ADMIN_DEFAULT_PASSWORD` - пароль для администратора по умолчанию
- `PORTAINER_API_KEY` - API ключ Portainer (получается после первого запуска Portainer)
- `VSCODE_IMAGE` - имя образа VSCode (по умолчанию: `vsfarm-vscode:latest`)
- `CODESERVER_BASE_URL` - базовый URL для доступа к VSCode контейнерам (по умолчанию: `localhost`)
- `VSCODE_PORT_MIN` / `VSCODE_PORT_MAX` - диапазон портов для VSCode контейнеров

## Сборка образов

### Автоматическая сборка

Все образы собираются автоматически при выполнении:
```bash
make build
```

### Ручная сборка

**Backend:**
```bash
cd Src
docker build -t vsfarm-backend ./backend
```

**Frontend:**
```bash
cd Src
docker build -t vsfarm-frontend ./frontend
```

**VSCode контейнер:**
```bash
cd Src
make build-vscode
```

**Важно:** Образ VSCode должен быть собран до создания сессий, так как Portainer использует этот образ для создания контейнеров.

## Разработка

### Backend

1. Перейдите в директорию backend:
   ```bash
   cd Src/backend
   ```

2. Создайте виртуальное окружение:
   ```bash
   python -m venv venv
   source venv/bin/activate  # Linux/Mac
   # или
   venv\Scripts\activate  # Windows
   ```

3. Установите зависимости:
   ```bash
   pip install -r requirements.txt
   ```

4. Запустите приложение:
   ```bash
   uvicorn main:app --reload --host 0.0.0.0 --port 8000
   ```

### Frontend

1. Перейдите в директорию frontend:
   ```bash
   cd Src/frontend
   ```

2. Установите зависимости:
   ```bash
   npm install
   ```

3. Запустите dev сервер:
   ```bash
   npm run dev
   ```

## Документация API

После запуска backend, документация API доступна по адресу:
- Swagger UI: http://localhost:8000/docs
- ReDoc: http://localhost:8000/redoc

## Остановка проекта

```bash
cd Src
make down
```

Для удаления всех данных (включая volumes):

```bash
cd Src
docker-compose down -v
```

## Дополнительная информация

Подробные требования и спецификация проекта находятся в файле `Requirements/general_requirements.md`.

## Лицензия

Проект распространяется под лицензией Apache License 2.0. См. файл [LICENSE](LICENSE) для подробной информации.
