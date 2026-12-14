import type { WorkspaceBundleInput, WorkspaceBundle } from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import type { ServerSettingsService } from "../serverSettings.ts";
import { isWithinRoot } from "./KnownWorkspaces.ts";

// Browser-only dependencies must never be evaluated by the native plugin loader.
const webEntry = `import {createRoot} from "react-dom/client";
import {Web} from "@t3/web";
const root = createRoot(document.getElementById("root"));
window.t3.onData(data => root.render(<Web data={data} send={window.t3.send}/>));`;

// The outer plugin shares React with the app, including for transitive imports.
const peers = new Set([
  "react",
  "react/jsx-runtime",
  "react/jsx-dev-runtime",
  "react-dom",
  "react-dom/client",
  "react-native",
  "@t3/plugin",
]);
const spec =
  /^((?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*)@(\d+\.\d+\.\d+(?:-[\da-zA-Z.-]+)?)$/;

function dependencies(source: string) {
  const declarations = new Map<string, string>();
  for (const line of source.split("\n")) {
    if (!line.trim()) continue;
    if (!line.trimStart().startsWith("//")) break;
    const directive = /^\/\/\s*@npm\s+(.+)$/.exec(line.trim());
    if (!directive) continue;
    for (const entry of directive[1]!.split(/\s+/)) {
      const match = spec.exec(entry);
      if (
        !match ||
        match[1] === "@t3/web" ||
        peers.has(match[1]!) ||
        declarations.has(match[1]!) ||
        declarations.size >= 32
      )
        return null;
      declarations.set(match[1]!, match[2]!);
    }
  }
  return declarations;
}

const encodeManifest = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));
const install = Effect.fn("workspace.installDependencies")(function* (
  root: string,
  dependencies: Map<string, string>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  yield* fs.writeFileString(
    path.join(root, "package.json"),
    yield* encodeManifest({
      private: true,
      dependencies: Object.fromEntries(dependencies),
    }),
  );
  const command = ChildProcess.make(
    "npm",
    [
      "install",
      "--ignore-scripts",
      "--legacy-peer-deps",
      "--no-bin-links",
      "--no-audit",
      "--no-fund",
      "--prefer-offline",
      "--no-package-lock",
      "--fetch-retries=1",
      "--allow-directory=none",
      "--allow-file=none",
      "--allow-git=none",
      "--allow-remote=none",
    ],
    {
      cwd: root,
      env: yield* HostProcess.Environment,
      stdin: "ignore",
      stdout: "ignore",
      stderr: "ignore",
    },
  );
  return yield* spawner.exitCode(command).pipe(Effect.timeout("90 seconds"));
});

export const compileWorkspacePlugin = Effect.fn("workspace.compile")(
  function* ({ source, platform }: Pick<WorkspaceBundleInput, "source" | "platform">) {
    const [plugin, web, extra] = source.split(/^\/\/ @web[ \t]*\r?$/m);
    if (!plugin?.trim() || extra !== undefined || web?.trim() === "")
      return { error: "Expected a plugin and at most one non-empty // @web section." };
    const deps = dependencies(plugin);
    if (!deps)
      return {
        error:
          "Use one exact version per dependency, e.g. // @npm lodash-es@4.17.21. React is provided by T3.",
      };
    // An embedded page owns a separate React root, with no access to native modules.
    if (web) {
      for (const name of ["react", "react-dom"]) deps.set(name, "19.3.0");
    }
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const directory = yield* fs.makeTempDirectoryScoped({ prefix: "t3-plugin-" });
    const root = yield* fs.realPath(directory);
    if (deps.size && (yield* install(root, deps)) !== 0)
      return {
        error: "npm install failed. Check the package names, versions and host connectivity.",
      };
    return yield* Effect.tryPromise({
      try: async (): Promise<WorkspaceBundle> => {
        const { build } = await import("esbuild-wasm");
        const bundle = (sourcefile: "web.tsx" | "plugin.tsx", embedded?: string) => {
          const page = sourcefile === "web.tsx";
          const native = !page && platform === "mobile";
          const entry = path.join(root, sourcefile);
          return build({
            stdin: {
              contents: page ? webEntry : plugin,
              sourcefile,
              loader: "tsx",
              resolveDir: root,
            },
            outfile: "bundle.js",
            bundle: true,
            write: false,
            format: page ? "iife" : "cjs",
            jsx: "automatic",
            platform: "browser",
            target: "es2019",
            absWorkingDir: root,
            logLevel: "silent",
            minifyIdentifiers: page,
            minifySyntax: true,
            minifyWhitespace: true,
            legalComments: "none",
            define: { "process.env.NODE_ENV": '"production"', __DEV__: "false" },
            conditions: native ? ["react-native"] : ["browser"],
            mainFields: native
              ? ["react-native", "browser", "module", "main"]
              : ["browser", "module", "main"],
            tsconfigRaw: {},
            plugins: [
              {
                name: "workspace",
                setup(builder) {
                  builder.onResolve({ filter: /.*/ }, (args) => {
                    if (!page && peers.has(args.path)) return { path: args.path, external: true };
                    if (args.path === "@t3/web" && args.importer === entry)
                      return embedded === undefined
                        ? { errors: [{ text: "Add a // @web section exporting a Web component." }] }
                        : { path: args.path, namespace: "web" };
                    if (
                      (args.importer === entry || args.namespace === "web") &&
                      !Array.from(deps.keys()).some(
                        (name) => args.path === name || args.path.startsWith(name + "/"),
                      )
                    )
                      return {
                        errors: [
                          {
                            text:
                              "Declare the package in a // @npm name@version line: " + args.path,
                          },
                        ],
                      };
                    return undefined;
                  });
                  if (embedded !== undefined)
                    builder.onLoad({ filter: /.*/, namespace: "web" }, () => ({
                      contents: embedded,
                      resolveDir: root,
                      loader: page ? "tsx" : "text",
                    }));
                  builder.onLoad({ filter: /.*/, namespace: "file" }, (args) => {
                    if (!isWithinRoot(path, args.path, path.join(root, "node_modules")))
                      return {
                        errors: [{ text: "Only installed plugin packages can be bundled" }],
                      };
                    return undefined;
                  });
                },
              },
            ],
          });
        };
        let html: string | undefined;
        if (web) {
          const page = await bundle("web.tsx", web);
          const script = page.outputFiles.find((file) => file.path.endsWith(".js"))?.text;
          const styles = page.outputFiles.find((file) => file.path.endsWith(".css"))?.text;
          if (!script) return { error: "Missing WebView script." };
          html =
            (styles ? "<style>" + styles + "</style>" : "") +
            '<div id="root"></div><script>' +
            script +
            "</script>";
        }
        const result = await bundle("plugin.tsx", html);
        const code = result.outputFiles[0]?.text;
        if (!code || code.length > 4194304 || result.outputFiles.length !== 1)
          return { error: "Expected one JavaScript bundle under 4 MiB." };
        return { code };
      },
      catch: (cause) =>
        cause instanceof Error ? cause.message.slice(0, 800) : "Compilation failed",
    }).pipe(Effect.catch((error) => Effect.succeed({ error })));
  },
  Effect.scoped,
  Effect.orElseSucceed(() => ({ error: "Cannot prepare this plugin. Check npm on the host." })),
);

export const bundleWorkspacePlugin = Effect.fn("workspace.bundle")(function* (
  service: Pick<ServerSettingsService["Service"], "getSettings">,
  input: WorkspaceBundleInput,
) {
  const settings = yield* service.getSettings;
  const projects = settings.workspacePlugins;
  const plugin = Object.hasOwn(projects, input.projectId)
    ? projects[input.projectId]?.find((item) => item.id === input.id)
    : undefined;
  if (!plugin?.enabled || plugin.program?.source !== input.source)
    return { error: "Plugin changed or is unavailable. Review the new source." };
  return yield* compileWorkspacePlugin(input);
});
