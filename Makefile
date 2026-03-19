.PHONY: help install lang-install web-install build lang-build web-build test dev preview clean clean-cache

ROOT_DIR := $(CURDIR)
LANG_DIR := $(ROOT_DIR)/lang-cozoscript
WEB_DIR := $(ROOT_DIR)/cozo-webui

help:
	@printf "Available targets:\n"
	@printf "  make install      Install dependencies for all packages\n"
	@printf "  make build        Build lang-cozoscript and the web UI\n"
	@printf "  make test         Run lang-cozoscript parser tests\n"
	@printf "  make dev          Rebuild language package, clear Vite cache, start web UI\n"
	@printf "  make preview      Build everything and preview the web UI\n"
	@printf "  make clean        Remove generated build artifacts and caches\n"

install: lang-install web-install

lang-install:
	cd $(LANG_DIR) && npm install

web-install:
	cd $(WEB_DIR) && npm install

build: lang-build web-build

lang-build:
	cd $(LANG_DIR) && npm run build

web-build: lang-build
	rm -rf $(WEB_DIR)/node_modules/.vite
	cd $(WEB_DIR) && npm run build

test:
	cd $(LANG_DIR) && node test/test-parser.mjs

dev: lang-build
	rm -rf $(WEB_DIR)/node_modules/.vite
	cd $(WEB_DIR) && npx vite

preview: web-build
	cd $(WEB_DIR) && npm run preview

clean: clean-cache
	rm -rf $(LANG_DIR)/dist
	rm -rf $(WEB_DIR)/dist

clean-cache:
	rm -rf $(WEB_DIR)/node_modules/.vite
