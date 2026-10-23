#!/usr/bin/env bash
set -Eeuo pipefail

# Reproducible Phase 1 bootstrap. This generates a separate Cosmos SDK app and
# the initial exchange module/message APIs, without changing the existing prototype.
readonly EXPECTED_IGNITE_VERSION="v29.10.1"
readonly EXPECTED_GO_VERSION="go1.26.10"
readonly EXPECTED_BUF_VERSION="v1.75.0"
readonly MODULE_PATH="github.com/indramaulanacode/nexora"

fail() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

command -v git >/dev/null 2>&1 || fail "git is required."
command -v go >/dev/null 2>&1 || fail "Go $EXPECTED_GO_VERSION is required for the pinned scaffold toolchain."
command -v ignite >/dev/null 2>&1 || fail "Ignite CLI is missing. Install the pinned version with: curl -sSf https://get.ignite.com/cli@v29.10.1! | bash"

# Keep Ignite's global configuration and Buf's module cache out of read-only
# home directories. Callers can still provide their own writable locations.
export IGNT_CONFIG_DIR="${IGNT_CONFIG_DIR:-${TMPDIR:-/tmp}/nexora-ignite-config}"
export BUF_CACHE_DIR="${BUF_CACHE_DIR:-${TMPDIR:-/tmp}/nexora-buf-cache}"
export GOTOOLCHAIN=local
mkdir -p -- "$IGNT_CONFIG_DIR" "$BUF_CACHE_DIR"

go_version="$(go env GOVERSION 2>/dev/null)" || fail "Could not determine the Go version."
if [[ "$go_version" != "$EXPECTED_GO_VERSION" ]]; then
  fail "Expected Go $EXPECTED_GO_VERSION for reproducible tool resolution; detected $go_version."
fi

repo_root="$(git rev-parse --show-toplevel 2>/dev/null)" || fail "Run this script from inside a Nexora Git checkout."
target_dir="$repo_root/chain-sdk"

version_output="$(ignite version 2>&1)" || fail "Could not read Ignite CLI version: $version_output"
if ! grep -Fq "$EXPECTED_IGNITE_VERSION" <<<"$version_output"; then
  fail "Expected Ignite CLI $EXPECTED_IGNITE_VERSION; detected: $version_output. Install the pinned version before retrying."
fi

if [[ -e "$target_dir" ]]; then
  fail "$target_dir already exists. This script will not overwrite an existing scaffold. Back it up and move it elsewhere before retrying."
fi

printf 'Go toolchain: '
go version
printf 'Ignite CLI: %s\n' "$version_output"
printf 'Scaffolding module %s into %s\n' "$MODULE_PATH" "$target_dir"

cd "$repo_root"
ignite scaffold chain "$MODULE_PATH" \
  --address-prefix nex \
  --no-module \
  --skip-git \
  --path "$target_dir"

[[ -d "$target_dir" ]] || fail "Ignite exited without creating $target_dir."
[[ -f "$target_dir/go.mod" ]] || fail "Generated scaffold has no go.mod."

# Ignite may initialize a nested Git repository. Nexora is a monorepo; remove
# only the scaffold's own .git metadata so the generated files belong to the
# repository's existing root Git repository.
if [[ -d "$target_dir/.git" ]]; then
  rm -rf -- "$target_dir/.git"
fi

grep -Fq 'github.com/cosmos/cosmos-sdk v0.53.6' "$target_dir/go.mod" ||
  fail "Expected Cosmos SDK v0.53.6 in generated go.mod; inspect the pinned Ignite template/version."

go -C "$target_dir" mod edit -toolchain="$EXPECTED_GO_VERSION" -require="github.com/bufbuild/buf@$EXPECTED_BUF_VERSION"
grep -Fq "github.com/bufbuild/buf $EXPECTED_BUF_VERSION" "$target_dir/go.mod" ||
  fail "Expected Buf CLI $EXPECTED_BUF_VERSION in generated go.mod."

(
  cd "$target_dir"
  printf '\nScaffolding the Nexora exchange module with a bank dependency...\n'
  ignite scaffold module exchange --dep bank --yes
  printf '\nScaffolding order placement and cancellation messages...\n'
  ignite scaffold message place-order symbol:string side:string price:string quantity:string --module exchange --no-simulation --yes
  ignite scaffold message cancel-order order-id:string --module exchange --no-simulation --yes
)

[[ -f "$target_dir/x/exchange/keeper/msg_server_place_order.go" ]] ||
  fail "The scaffold did not generate the exchange place-order message server."
[[ -f "$target_dir/x/exchange/keeper/msg_server_cancel_order.go" ]] ||
  fail "The scaffold did not generate the exchange cancel-order message server."

printf '\nResolving generated Go dependencies...\n'
(
  cd "$target_dir"
  go mod tidy
  printf '\nRunning Go tests...\n'
  go test ./...
  printf '\nBuilding the node and packages...\n'
  go build ./...
)

printf '\nScaffold and build checks passed. Review generated source and go.sum before committing.\n'
printf 'The exchange module has generated message boilerplate only; matching, persistent order-book logic, escrow, and mainnet readiness are not implemented.\n'
