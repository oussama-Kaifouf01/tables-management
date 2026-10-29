#!/bin/sh
set -eu

repository_root=$(git rev-parse --show-toplevel)
git -C "$repository_root" config core.hooksPath .githooks
chmod +x "$repository_root/.githooks/pre-commit"
printf '%s\n' 'Git pre-commit checks are enabled for this checkout.'
