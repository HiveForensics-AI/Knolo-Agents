#!/usr/bin/env bash
set -euo pipefail
tracked=$(git ls-files)
# Vendored UI, token, image, and sandbox packages ship published dist/.
vendored_dist='^packages/(ui|icons|markdown|code-themes|design-tokens|images|sandbox|sandbox-krun-linux-x64|sandbox-krun-darwin-arm64)/dist(/|$)'
for pattern in '(^|/)(node_modules|target|dist|\.venv|coverage)(/|$)' '(^|/)(requirements[^/]*\.txt|Pipfile|poetry\.lock|pyproject\.toml|setup\.py|setup\.cfg)$' '\.(pem|key|p12|pfx)$' '(^|/)\.env($|\.)'; do
  # Prefer rg when present; fall back to grep so CI runners without ripgrep still work.
  if command -v rg >/dev/null 2>&1; then
    matches=$(printf '%s\n' "$tracked" | rg -i "$pattern" | rg -v "$vendored_dist" || true)
  else
    matches=$(printf '%s\n' "$tracked" | grep -Eie "$pattern" | grep -Ev "$vendored_dist" || true)
  fi
  if [ -n "$matches" ]; then printf '%s\n' "$matches"; echo "forbidden tracked artifact" >&2; exit 1; fi
done
# Product comparisons are allowed in README prose; legacy integrations,
# credentials, and source-level identity references remain forbidden.
legacy="lang"'chain|lang'"graph|lang"'smith|LANGCHAIN_API_KEY|LANGSMITH_API_KEY'
if git grep -IniE "$legacy" -- ':!scripts/hygiene.sh' ':!scripts/check-links.mjs' ':!README.md' ':!**/README.md' ':!**/Cargo.toml' ':!**/package.json' ':!packages/evals/lab/catalog/**' ':!nix/models.all.json'; then echo "forbidden legacy identity" >&2; exit 1; fi
if find . -type l -print -quit | grep -q .; then echo "symlinks require explicit review" >&2; exit 1; fi
for dir in node_modules target dist .venv coverage; do
  if [ "$dir" = dist ]; then
    if find . -type d -name dist -not -path './.git/*' \
      -not -path './packages/ui/dist' -not -path './packages/ui/dist/*' \
      -not -path './packages/icons/dist' -not -path './packages/icons/dist/*' \
      -not -path './packages/markdown/dist' -not -path './packages/markdown/dist/*' \
      -not -path './packages/code-themes/dist' -not -path './packages/code-themes/dist/*' \
      -not -path './packages/design-tokens/dist' -not -path './packages/design-tokens/dist/*' \
      -not -path './packages/images/dist' -not -path './packages/images/dist/*' \
      -not -path './packages/sandbox/dist' -not -path './packages/sandbox/dist/*' \
      -not -path './packages/sandbox-krun-linux-x64/dist' -not -path './packages/sandbox-krun-linux-x64/dist/*' \
      -not -path './packages/sandbox-krun-darwin-arm64/dist' -not -path './packages/sandbox-krun-darwin-arm64/dist/*' \
      -not -path './.knolo-staging/*' \
      -print -quit | grep -q .; then echo "generated directory present: $dir" >&2; exit 1; fi
  elif find . -type d -name "$dir" -not -path './.git/*' -print -quit | grep -q .; then
    echo "generated directory present: $dir" >&2
    exit 1
  fi
done

