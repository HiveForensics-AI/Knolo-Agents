# Builds the Debug Knolo Roam.app and runs it in the foreground against a Knolo Roam server from this checkout. See README.md.
#
#   make run             start the default Knolo in the background unless it runs, then the app (Ctrl-C quits the app)
#   make run KNOLO=...   the same for the Knolo of that name (knolo-roam --knolo); the app lists it, pick it in the window's
#                        switcher
#   make start           only start the Knolo;  make stop: stop it;  make status: whether it runs
#
# The Knolo outlives the app: the app only connects to it, so quitting the app leaves it running (make stop ends it).

CHECKOUT ?= $(abspath ../roam)
REPO_ROOT := $(abspath $(CHECKOUT)/../..)
# KNOLO_ROAM_NODE as the UI tests take it, else Homebrew's node@26 when installed, else the PATH's.
NODE ?= $(or $(KNOLO_ROAM_NODE),$(wildcard /opt/homebrew/opt/node@26/bin/node),node)
KNOLO ?=

APP_BIN := build/dd/Build/Products/Debug/Knolo Roam.app/Contents/MacOS/Knolo Roam
ROAM_CMD = cd "$(CHECKOUT)" && $(NODE) --conditions=source --disable-warning=ExperimentalWarning src/bin.ts
ROAM_ARGS = $(if $(KNOLO),--knolo "$(KNOLO)")

.PHONY: build run start stop status checkout-ready clean

# xcodebuild needs Xcode: when xcode-select names the Command Line Tools, use /Applications/Xcode.app.
ifeq ($(DEVELOPER_DIR),)
ifneq ($(findstring CommandLineTools,$(shell xcode-select -p 2>/dev/null)),)
export DEVELOPER_DIR := $(wildcard /Applications/Xcode.app/Contents/Developer)
endif
endif

build:
	xcodebuild -scheme Knolo -destination 'platform=macOS,arch=arm64' -derivedDataPath build/dd -quiet build

# Knolo Roam needs Node 26.15.1 or newer and the checkout's dependencies; without them the Knolo would never answer.
checkout-ready:
	@$(NODE) -e 'const [a,b,c]=process.versions.node.split(".").map(Number);process.exit(a>26||(a===26&&(b>15||(b===15&&c>=1)))?0:1)' \
		|| { echo "Knolo Roam needs Node 26.15.1 or newer ($(NODE) is $$($(NODE) --version)); pass NODE=<path>"; exit 1; }
	@test -d "$(REPO_ROOT)/node_modules" || { echo "Run in $(REPO_ROOT): npm ci --ignore-scripts"; exit 1; }

start: checkout-ready
	$(ROAM_CMD) start $(ROAM_ARGS)

stop:
	$(ROAM_CMD) stop $(ROAM_ARGS)

status:
	$(ROAM_CMD) status $(ROAM_ARGS)

run: build start
	"$(APP_BIN)"

clean:
	rm -rf build
