.PHONY: help build up down restart logs clean

help: ## Показать эту справку
	@echo "Доступные команды:"
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-15s\033[0m %s\n", $$1, $$2}'

build: ## Собрать все Docker образы
	docker-compose build
	@echo "Building VSCode server image..."
	docker-compose --profile build-only build vscode-builder

build-vscode: ## Собрать только образ VSCode server
	docker-compose --profile build-only build vscode-builder

up: ## Запустить все сервисы
	docker-compose up -d

down: ## Остановить все сервисы
	docker-compose down

restart: ## Перезапустить все сервисы
	docker-compose restart

logs: ## Показать логи всех сервисов
	docker-compose logs -f

logs-backend: ## Показать логи backend
	docker-compose logs -f backend

logs-frontend: ## Показать логи frontend
	docker-compose logs -f frontend

clean: ## Остановить и удалить все контейнеры и volumes
	docker-compose down -v

ps: ## Показать статус сервисов
	docker-compose ps

shell-backend: ## Открыть shell в backend контейнере
	docker-compose exec backend /bin/bash

shell-frontend: ## Открыть shell в frontend контейнере
	docker-compose exec frontend /bin/sh

shell-db: ## Открыть psql в базе данных
	docker-compose exec db psql -U vsfarm -d vsfarm
