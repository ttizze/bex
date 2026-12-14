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

export function workspacePluginDetail(plugin: InstalledWorkspacePlugin) {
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
    const install = Option.getOrNull(decodeManifest(input, { onExcessProperty: "error" }));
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
