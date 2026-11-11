# nexora
**nexora** is a Cosmos SDK `v0.53.6` application backed by CometBFT `v0.38.21`, created with
[Ignite CLI](https://ignite.com/cli). It is the canonical Go implementation for this repository.

## Verified local status

`go mod verify`, `go test -mod=readonly ./...`, `go test -mod=readonly -race ./...`, `go vet ./...`,
and `make install` passed on 2026-11-11. A disposable single-validator node initialized from fresh
genesis, produced blocks, served RPC/gRPC/REST, accepted a bank transaction, restarted, and preserved
state. Exact commands, exit codes, and the verified commit are in
[`../docs/PHASE1_COSMOS_SDK_FOUNDATION_AUDIT.md`](../docs/PHASE1_COSMOS_SDK_FOUNDATION_AUDIT.md).

The exchange module is still a scaffold: order messages validate input and return
`ErrOrderNotReady`. CI on the verified commit and a multi-validator testnet are outstanding. This is
not a mainnet-ready chain, and `stake` is a development denomination, not approved NEX tokenomics.

## Get started

```
ignite chain serve
```

`serve` command installs dependencies, builds, initializes, and starts your blockchain in development.

### Configure

Your blockchain in development can be configured with `config.yml`. To learn more, see the [Ignite CLI docs](https://docs.ignite.com).

### Web Frontend

Additionally, Ignite CLI offers a frontend scaffolding feature (based on Vue) to help you quickly build a web frontend for your blockchain:

Use: `ignite scaffold vue`
This command can be run within your scaffolded blockchain project.


For more information see the [monorepo for Ignite front-end development](https://github.com/ignite/web).

## Release
To release a new version of your blockchain, create and push a new tag with `v` prefix. A new draft release with the configured targets will be created.

```
git tag v0.1
git push origin v0.1
```

After a draft release is created, make your final changes from the release page and publish it.

### Install
To install the latest version of your blockchain node's binary, execute the following command on your machine:

```
curl https://get.ignite.com/indramaulanacode/nexora@latest! | sudo bash
```
`indramaulanacode/nexora` should match the `username` and `repo_name` of the Github repository to which the source code was pushed. Learn more about [the install process](https://github.com/ignite/installer).

## Learn more

- [Ignite CLI](https://ignite.com/cli)
- [Tutorials](https://docs.ignite.com/guide)
- [Ignite CLI docs](https://docs.ignite.com)
- [Cosmos SDK docs](https://docs.cosmos.network)
