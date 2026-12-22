# Run Knolo Agent in an isolated environment

Use an isolated environment to limit the files, credentials, processes, and network services that generated commands can access or affect.

You can isolate the complete Knolo Agent process or keep Knolo Agent on the host and route selected tools into an isolated environment.

## Choose an isolation method

| Method | Where Knolo Agent runs | What is isolated | Credential handling | Best for |
|---|---|---|---|---|
| Plain Docker | Container | Knolo Agent, built-in tools, `!` commands, and extensions | Credentials passed into the container | A straightforward local container boundary |
| Docker Sandboxes | Managed sandbox | Knolo Agent, built-in tools, `!` commands, and extensions | Provider credentials remain on the host and are substituted by the proxy | Managed local isolation without exposing the real provider key |
| OpenShell | Local or remote sandbox | Knolo Agent, built-in tools, `!` commands, and extensions | Policy-controlled credentials and inference routing | Filesystem, process, network, and credential policies |
| Sandbox extension | Host | Built-in tools and `!` commands | Stored Knolo Agent credentials remain on the host, but commands inherit host environment variables | A local micro-VM for tool execution while retaining the host interface |

The method changes where extensions run. When the complete Knolo Agent process runs inside an isolated environment, its extensions run there too. When host Knolo Agent delegates built-in tools through Sandbox, other extension tools still run on the host unless they also delegate their work.

## Decide what Knolo Agent can access

An isolated process can still affect resources you expose to it:

- A read-write host mount lets Knolo Agent modify those host files.
- Mounting `~/.knolo-agent/agent` exposes your Knolo Agent credentials, settings, extensions, and sessions.
- Environment variables passed into a container are available to processes inside it.
- Network access may allow code or tool output to leave the environment.
- Tool-only isolation does not constrain the host Knolo Agent process or extension tools that do not use the isolated backend.

Expose only the working folder, credentials, and network destinations needed for the task. Use read-only mounts or copy files into and out of the environment when you do not want writes to affect the host.

## Run Knolo Agent in plain Docker

Plain Docker provides the simplest whole-process container boundary.

### Build the image

Create `Dockerfile.knolo`:

```dockerfile
FROM node:24-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends bash ca-certificates git ripgrep \
  && rm -rf /var/lib/apt/lists/*
RUN npm install -g --ignore-scripts @knolo/agent

WORKDIR /workspace
ENTRYPOINT ["knolo-agent"]
```

Build it from the directory containing the file:

```bash
docker build -t knolo-sandbox -f Dockerfile.knolo .
```

### Start Knolo Agent

From the working folder you want Knolo Agent to access, run:

```bash
docker run --rm -it \
  -e ANTHROPIC_API_KEY \
  -v "$PWD:/workspace" \
  -v knolo-agent-home:/root/.knolo-agent/agent \
  knolo-sandbox
```

Replace `ANTHROPIC_API_KEY` with the credential required by your provider. The named `knolo-agent-home` volume keeps container-local settings, credentials, and sessions between runs.

Do not mount the host's `~/.knolo-agent/agent` unless the container should have access to your host Knolo Agent configuration and credentials.

### Verify the workspace

Inside Knolo Agent, run:

```text
!pwd
```

The command should report `/workspace`. Changes under `/workspace` write through to the mounted host folder. Remove the bind mount or use a read-only mount when that is not acceptable.

## Run Knolo Agent with Docker Sandboxes

[Docker Sandboxes](https://docs.docker.com/ai/sandboxes/) runs the complete Knolo Agent process inside a managed sandbox. Its proxy can keep the real provider credential on the host and substitute it when requests leave the sandbox.

Configure credentials before creating the sandbox. Do not run `/login` inside the sandbox because that writes a real credential into it.

### Use a Claude Pro or Max token

Generate the token with `claude setup-token` on a machine with Claude Code. If an `anthropic` secret is already configured, remove it first so the proxy does not add an API-key header alongside the bearer token:

```bash
sbx secret rm anthropic

sbx secret set-custom \
  --host api.anthropic.com \
  --env ANTHROPIC_OAUTH_TOKEN \
  --placeholder 'sk-ant-oat01-{rand}'
```

`sbx secret set-custom` reads the real token from standard input. The sandbox receives an OAuth-shaped placeholder, which the proxy replaces only for requests to the configured host.

For an Anthropic API key, use `sbx secret set anthropic` instead.

### Start Knolo Agent

Run this from the working folder you want mounted:

```bash
sbx run --kit "docker.io/sbx/knolo-kit:latest" knolo-agent
```

For an existing sandbox, run Knolo Agent non-interactively with:

```bash
sbx exec <sandbox-name> -- knolo-agent -p "list the failing tests"
```

See the [Knolo Agent kit documentation](https://github.com/docker/sbx-kits-contrib/tree/main/knolo) for other providers, troubleshooting, and image pinning.

## Run Knolo Agent with OpenShell

[NVIDIA OpenShell](https://docs.nvidia.com/openshell/about/overview) provides local or remote sandboxes with filesystem, process, network, credential, and inference policies.

### Select a gateway

Every sandbox requires an active gateway:

```bash
openshell gateway add <gateway-url> --name <name>
openshell gateway select <name>
```

### Create the sandbox

```bash
openshell sandbox create --name knolo-sandbox --from knolo-agent -- knolo-agent
```

Knolo Agent, its built-in tools, `!` commands, and extension tools run inside the OpenShell boundary.

### Transfer files to a remote sandbox

A remote gateway does not bind-mount your host working folder. Clone the repository inside the sandbox or transfer files explicitly:

```bash
openshell sandbox upload knolo-sandbox ./working-folder /workspace
openshell sandbox download knolo-sandbox /workspace/working-folder ./working-folder-out
```

OpenShell inference routing can keep raw model credentials outside the sandbox. When configured, point Knolo Agent at the corresponding OpenAI-compatible or Anthropic-compatible endpoint exposed by the gateway.

## Route tools through Sandbox

[Sandbox](../../sandbox) is a local Linux micro-VM. Its example extension keeps the Knolo process and file-based provider credentials on the host while routing the built-in tools and user `!` commands into the VM.

Commands inside the VM inherit the host process environment. Provider keys supplied through environment variables can therefore be visible inside the VM. Do not use this pattern as a credential boundary unless you remove sensitive variables or change the extension's environment handling.

Sandbox requires Node.js 23.6 or newer and QEMU installed through your operating-system package manager.

### Install the extension

From a Knolo Agent source checkout:

```bash
mkdir -p ~/.knolo-agent/agent/extensions
cp -R packages/coding-agent/examples/extensions/sandbox ~/.knolo-agent/agent/extensions/sandbox
cd ~/.knolo-agent/agent/extensions/sandbox
npm install --ignore-scripts
```

### Start Knolo Agent

Run Knolo Agent from the working folder you want mounted:

```bash
cd /path/to/working-folder
knolo-agent -e ~/.knolo-agent/agent/extensions/sandbox
```

The extension mounts the host working folder at `/workspace` in the VM and overrides `read`, `write`, `edit`, `bash`, `grep`, `find`, and `ls`. File changes under `/workspace` write through to the host.

Other extension tools still run on the host unless they explicitly delegate their operations. Review the [Sandbox example](../examples/extensions/sandbox/) before adding tools that could bypass the VM boundary.
