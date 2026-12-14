import {
  type InstalledWorkspacePlugin,
  type ProjectId,
  type ServerSettings,
  WorkspaceItem,
  WorkspacePlugin,
  type WorkspacePluginChange,
} from "@t3tools/contracts";
import { normalizePreviewUrl } from "@t3tools/shared/preview";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const decodeManifest = Schema.decodeOption(Schema.fromJsonString(WorkspacePlugin));
const decodePlugin = Schema.decodeUnknownOption(WorkspacePlugin);
const decodeItem = Schema.decodeUnknownOption(WorkspaceItem);
const EMPTY: readonly InstalledWorkspacePlugin[] = [];

export function projectPlugins(
  settings: Pick<ServerSettings, "workspacePlugins"> | undefined,
  projectId: ProjectId,
) {
  const plugins = settings?.workspacePlugins;
  return plugins && Object.hasOwn(plugins, projectId) ? (plugins[projectId] ?? EMPTY) : EMPTY;
}

export function workspaceItemTarget(item: WorkspaceItem) {
  return item.type === "file" ? item.path : item.url;
}

export function workspacePluginSource(plugin: InstalledWorkspacePlugin) {
  const { enabled: _enabled, revision: _revision, data: _data, ...manifest } = plugin;
  const source = plugin.program?.source;
  return source && !plugin.sidebar.length && source.startsWith("// @t3 ")
    ? source
    : JSON.stringify(manifest, null, 2);
}

export function workspacePluginDetail(plugin: InstalledWorkspacePlugin) {
  if (plugin.program) return plugin.id + ".tsx";
  return plugin.sidebar.length === 1 && plugin.sidebar[0]
    ? workspaceItemTarget(plugin.sidebar[0])
    : plugin.id;
}

export function workspaceItemLabel(item: WorkspaceItem) {
  if (item.label) return item.label;
  if (item.type === "file") return item.path.split("/").at(-1) ?? item.path;
  return new URL(item.url).host;
}

export function workspaceBrowserUrl(input: string): string | null {
  try {
    const url = normalizePreviewUrl(input);
    return Option.isSome(decodeItem({ type: "browser", url })) ? url : null;
  } catch {
    return null;
  }
}

export const exampleWorkspacePlugin = {
  apiVersion: 1,
  id: "dev",
  name: "Dev",
  layout: "list",
  sidebar: [
    { type: "file", path: "README.md" },
    { type: "browser", url: "http://localhost:3000" },
  ],
} as const satisfies WorkspacePlugin;

export type WorkspaceInput = "file" | "browser" | "plugin";

export function workspaceInstallation(
  projectId: ProjectId,
  type: WorkspaceInput,
  input: string,
  plugins: readonly InstalledWorkspacePlugin[],
  newId: () => string,
): WorkspacePluginChange | null {
  if (type === "plugin") {
    const source = input.trim();
    const header = /^\/\/\s*@t3\s+(sidebar|panel)\s+(\S+)\s+([^\r\n]+)\r?\n/.exec(source);
    const install = Option.getOrNull(
      header
        ? decodePlugin({
            apiVersion: 1,
            id: header[2],
            name: header[3]?.trim(),
            sidebar: [],
            program: { source, placement: header[1] },
          })
        : decodeManifest(source, { onExcessProperty: "error" }),
    );
    return install && { projectId, install };
  }
  const item = Option.getOrNull(
    decodeItem(
      type === "file"
        ? { type, path: input.trim().replaceAll("\\", "/").replace(/^\.\//, "") }
        : { type, url: workspaceBrowserUrl(input) },
    ),
  );
  if (!item) return null;
  const match = plugins.find(
    ({ sidebar }) =>
      sidebar.length === 1 &&
      sidebar[0]?.type === type &&
      workspaceItemTarget(sidebar[0]) === workspaceItemTarget(item),
  );
  if (match) return { projectId, id: match.id, enabled: true };
  return {
    projectId,
    install: {
      apiVersion: 1,
      id: newId(),
      name: workspaceItemLabel(item).slice(0, 120).trim(),
      sidebar: [item],
    },
  };
}

export function workspaceViewInput(
  projectId: ProjectId,
  plugin: InstalledWorkspacePlugin,
  platform: "desktop" | "mobile",
) {
  return { projectId, id: plugin.id, platform, revision: plugin.revision ?? 0 };
}

export const studioExample = `// @t3 panel clip-studio Clip Studio
type Cut = { path?: string; start?: number; end?: number };
export default function Studio({ state, setState, platform }: {
  state: Cut; setState: (change: Cut) => void; platform: string;
}) {
  const { path = "video.mp4", start = 0, end = 5 } = state;
  function Marker({ edge, time }: { edge: "start" | "end"; time: number }) {
    const valid = (next: number) => next >= 0 && next <= 43200 && (edge === "start" ? next < end : next > start);
    const move = (next: number) => {
      if (!valid(next)) throw Error("Enter seconds with IN before OUT");
      setState({[edge]: next});
    };
    const before = Math.round(time * 10 - 1) / 10;
    const after = Math.round(time * 10 + 1) / 10;
    return <card>
      <field label={edge === "start" ? "IN (s)" : "OUT (s)"} value={time.toFixed(1)}
        onSubmit={(s: string) => move(Math.round(Number(s) * 10) / 10)} />
      <row>
        <button disabled={!valid(before)} onPress={() => move(before)}>−0.1</button>
        <button disabled={!valid(after)} onPress={() => move(after)}>+0.1</button>
      </row>
    </card>;
  }
  const markers = [<Marker edge="start" time={start}/>, <Marker edge="end" time={end}/>];
  const cut = JSON.stringify({ path, start, end });
  return <stack>
    <field label="Source video" value={path} onSubmit={(value: string) => setState({ path: value.trim() })}/>
    <video path={path} start={start} end={end}/>
    {platform === "mobile" ? <stack>{markers}</stack> : <row>{markers}</row>}
    <text>Duration · {(end - start).toFixed(1)} s</text>
    <row>
      <button onPress={() => setState({ start: 0, end: 5 })}>Reset</button>
      <copy value={cut}>Copy edit</copy>
    </row>
  </stack>;
}`;
