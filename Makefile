.PHONY: all deps scrape-deps catalogue check test build browser dev clean reproduce format format-check
all: build

# Use the lockfile for both local development and clean builds.
deps: node_modules/.installed

node_modules/.installed: package.json package-lock.json
	npm ci
	touch $@

PYTHON ?= python3
RUFF ?= uvx ruff@0.17.8
FORMAT_FILES := src tests index.html package.json tsconfig.json vite.config.ts README.md

format: deps
	npx prettier --write $(FORMAT_FILES)
	$(RUFF) format scripts

format-check: deps
	npx prettier --check $(FORMAT_FILES)
	$(RUFF) format --check scripts

scrape-deps:
	$(PYTHON) -c "import PIL, yaml" 2>/dev/null || (\
		$(PYTHON) -m venv .venv && .venv/bin/pip install Pillow PyYAML)

catalogue: scrape-deps
	@if $(PYTHON) -c "import PIL, yaml" 2>/dev/null; then \
		$(PYTHON) scripts/scrape.py; \
	else \
		.venv/bin/python scripts/scrape.py; \
	fi

check: deps
	npx tsc

test: deps
	npm test

build: check test
	npm run build

browser: build
	npx playwright install chromium
	node tests/browser.mjs

dev: deps
	npm run dev

reproduce: catalogue
	$(MAKE) browser

clean:
	rm -rf dist
