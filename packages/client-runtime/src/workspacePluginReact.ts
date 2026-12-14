import * as React from "react";
import * as jsxDevRuntime from "react/jsx-dev-runtime";
import * as jsxRuntime from "react/jsx-runtime";
import {
  WorkspaceClip,
  WorkspaceItem,
  WorkspaceStateJson,
  type InstalledWorkspacePlugin,
  type ProjectId,
  type ScopedThreadRef,
  type WorkspaceBundleInput,
  type WorkspaceBundle,
  type ServerSettings,
  type WorkspacePluginChange,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";

export type PluginVideo = Omit<WorkspaceClip, "threadId">;
export type PluginField = {
  label: string;
  value: string | number;
  onSubmit: (value: string) => void;
};
export type PluginButton = {
  label: string;
  disabled?: boolean;
  primary?: boolean;
  onPress: () => void;
};
export type PluginLink = { path: string; label?: string };
export type PluginBrowser = { url: string; label?: string };
export type PluginCopy = { value: string; label: string };
export type PluginPage = {
  title: string;
  height?: number;
} & ({ url: string } | { html: string; data?: unknown; onMessage?: (value: unknown) => void });

// Only inline documents get a data channel. Navigation to a URL must never
// hand the next page a live connection to the plugin.
export function pluginDocument(html: string) {
  return (
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;font:14px system-ui;color-scheme:light dark}</style>
<script>
(() => {
  const native = window.ReactNativeWebView;
  const channel = native ? null : new MessageChannel();
  let receive;
  window.t3 = {
    onData(fn) { receive = fn },
    send(value) {
      const json = JSON.stringify(value);
      if (native) native.postMessage(json);
      else channel.port1.postMessage(json);
    },
    receive(json) { receive?.(JSON.parse(json)) }
  };
  if (channel) {
    channel.port1.onmessage = e => window.t3.receive(e.data);
    addEventListener("DOMContentLoaded", () => parent.postMessage("t3-webview", "*", [channel.port2]), {once:true});
  }
})();
</script>` + html
  );
}

export function receivePluginMessage(json: unknown, send: ((value: unknown) => void) | undefined) {
  if (!send || typeof json !== "string") return;
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return;
  }
  send(value);
}

export const validPluginItem = Schema.is(WorkspaceItem);
export const validPluginClip = Schema.is(WorkspaceClip);
const validData = Schema.is(WorkspaceStateJson);

const PluginHost = React.createContext<{
  threadRef: ScopedThreadRef;
  onOpen?: () => void;
} | null>(null);
export function usePluginHost() {
  const value = React.useContext(PluginHost);
  if (!value) throw Error("Missing plugin host");
  return value;
}

type Values = Record<string, unknown>;
type PluginProps = {
  platform: WorkspaceBundleInput["platform"];
  projectId: ProjectId;
  threadId: ScopedThreadRef["threadId"];
  state: Values;
  setState: (patch: Values) => Promise<void>;
};
type App = React.ComponentType<PluginProps>;
type Module = { exports: { default?: App } };
export type PluginFactory = (
  require: (name: string) => unknown,
  module: Module,
  exports: Module["exports"],
) => void;

export function loadPlugin(factory: PluginFactory, modules: Record<string, unknown>) {
  const module: Module = { exports: {} };
  const imports = new Map(
    Object.entries({
      react: React,
      "react/jsx-runtime": jsxRuntime,
      "react/jsx-dev-runtime": jsxDevRuntime,
      ...modules,
    }),
  );
  factory(
    (name) => {
      if (!imports.has(name)) throw Error("Module not available on this device: " + name);
      return imports.get(name);
    },
    module,
    module.exports,
  );
  const component = module.exports.default;
  if (!component || (typeof component !== "function" && typeof component !== "object"))
    throw Error("Export a default React component");
  return component;
}

type Result<T> = { readonly _tag: "Failure" } | { readonly _tag: "Success"; readonly value: T };
type Props = {
  threadRef: ScopedThreadRef;
  projectId: ProjectId;
  plugin: InstalledWorkspacePlugin;
  platform: PluginProps["platform"];
  compile: (args: {
    environmentId: ScopedThreadRef["environmentId"];
    input: WorkspaceBundleInput;
  }) => Promise<Result<WorkspaceBundle>>;
  save: (args: {
    environmentId: ScopedThreadRef["environmentId"];
    input: { patch: { workspacePlugin: WorkspacePluginChange } };
  }) => Promise<Result<ServerSettings>>;
  load: (code: string) => Promise<App> | App;
  renderReview: (input: {
    source: string;
    busy: boolean;
    error: string;
    run: () => void;
  }) => React.ReactNode;
  onOpen?: () => void;
};
type State = { app: App | null; error: string; busy: boolean };

// Approval is local to this client session and these exact bytes. Never execute
// new code as a side effect of receiving a settings update from another device.
const running = new Map<string, { source: string; app: App }>();
const message = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

export function WorkspacePlugin(props: Props) {
  const { plugin, threadRef, projectId } = props;
  const data = React.useMemo<Values>(() => JSON.parse(plugin.data ?? "{}"), [plugin.data]);
  if (!plugin.enabled || !plugin.program) return null;
  const scope = JSON.stringify([threadRef.environmentId, projectId, plugin.id]);
  const { source } = plugin.program;
  return React.createElement(PluginSession, {
    ...props,
    data,
    scope,
    source,
    key: JSON.stringify([scope, threadRef.threadId, source]),
  });
}

class PluginSession extends React.Component<
  Props & { scope: string; source: string; data: Values },
  State
> {
  override state: State = { app: this.approved(), error: "", busy: false };
  private pending = Promise.resolve();
  private saved: InstalledWorkspacePlugin | undefined;
  private closed = false;
  private approved() {
    const cached = running.get(this.props.scope);
    return cached?.source === this.props.source ? cached.app : null;
  }
  static getDerivedStateFromError(cause: unknown): State {
    return { app: null, error: message(cause), busy: false };
  }
  override componentDidCatch() {
    running.delete(this.props.scope);
  }
  override componentDidMount() {
    this.closed = false;
  }
  override componentWillUnmount() {
    this.closed = true;
  }

  private readonly run = async () => {
    if (this.state.busy) return;
    const { scope, source, platform, threadRef, plugin, projectId, compile, load } = this.props;
    this.setState({ busy: true, error: "" });
    try {
      const result = await compile({
        environmentId: threadRef.environmentId,
        input: { platform, projectId, id: plugin.id, source },
      });
      if (this.closed) return;
      if (result._tag === "Failure") throw Error("Could not load the plugin from the host");
      if ("error" in result.value) throw Error(result.value.error);
      const app = await load(result.value.code);
      if (this.closed) return;
      running.set(scope, { source, app });
      this.setState({ app, busy: false });
    } catch (cause) {
      this.setState({ busy: false, error: message(cause) });
    }
  };

  private readonly commit = (patch: Values) => {
    this.pending = this.pending
      .then(async () => {
        if (this.closed) return;
        const { threadRef, projectId, plugin, save } = this.props;
        const base = this.latest();
        const revision = base.revision ?? 0;
        const data = JSON.stringify({ ...JSON.parse(base.data ?? "{}"), ...patch });
        if (!validData(data)) throw Error("Shared plugin state must be a JSON object up to 16 KiB");
        if (data === base.data) return;
        const result = await save({
          environmentId: threadRef.environmentId,
          input: { patch: { workspacePlugin: { projectId, id: plugin.id, revision, data } } },
        });
        if (result._tag === "Failure") throw Error("Unable to update plugin");
        const current = result.value.workspacePlugins[projectId]?.find(
          (item) => item.id === plugin.id,
        );
        if (current?.revision !== revision + 1 || current.data !== data)
          throw Error("Another client changed this plugin. Review the current values and retry.");
        this.saved = current;
      })
      .catch((cause) => this.setState({ app: null, error: message(cause) }));
    return this.pending;
  };
  private latest() {
    const { plugin } = this.props;
    return this.saved && (this.saved.revision ?? 0) > (plugin.revision ?? 0) ? this.saved : plugin;
  }
  override render() {
    const { source, renderReview, threadRef, projectId, platform, onOpen } = this.props;
    const { app, busy, error } = this.state;
    if (!app) return renderReview({ source, busy, error, run: this.run });
    return React.createElement(
      PluginHost.Provider,
      { value: { threadRef, ...(onOpen ? { onOpen } : {}) } },
      React.createElement(app, {
        threadId: threadRef.threadId,
        projectId,
        platform,
        state: this.props.data,
        setState: this.commit,
      }),
    );
  }
}
