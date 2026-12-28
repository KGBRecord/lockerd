.PHONY: up down logs terminal test

COMPOSE = docker compose -f $(if $(filter prod,$(MODE)),docker-compose.yml,docker-compose.local.yml)

up:
# -V renews the node_modules volume so dependency changes reach the container.
	$(COMPOSE) up --build $(if $(filter prod,$(MODE)),-d,-V)

down:
	$(COMPOSE) down

logs:
	$(COMPOSE) logs -f

terminal:
	$(COMPOSE) exec $(if $(filter prod,$(MODE)),lockerd,server) bash

test:
	docker compose -f docker-compose.local.yml run --rm --build --no-deps server bun test
