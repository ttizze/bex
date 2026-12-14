import * as Schema from "effect/Schema";
import { ProjectId, TrimmedNonEmptyString } from "./baseSchemas.ts";

const PluginId = TrimmedNonEmptyString.check(Schema.isPattern(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/));
const Label = TrimmedNonEmptyString.check(Schema.isMaxLength(120));
const Target = TrimmedNonEmptyString.check(
  Schema.isMaxLength(2048),
  Schema.makeFilter((text) => !/\p{Cc}/u.test(text)),
);

export const WorkspaceItem = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("file"),
    path: Target.check(
      Schema.makeFilter(
        (path) =>
          !path.includes("\\") &&
          !path.includes(":") &&
          path.split("/").every((part) => part !== "" && part !== "." && part !== ".."),
      ),
    ),
    label: Schema.optionalKey(Label),
  }),
  Schema.Struct({
    type: Schema.Literal("browser"),
    url: Target.check(
      Schema.makeFilter((value) => {
        if (!/^https?:\/\//i.test(value)) return false;
        try {
          const url = new URL(value);
          return !url.username && !url.password;
        } catch {
          return false;
        }
      }),
    ),
    label: Schema.optionalKey(Label),
  }),
]);
export type WorkspaceItem = typeof WorkspaceItem.Type;

export const WorkspacePlugin = Schema.Struct({
  apiVersion: Schema.Literal(1),
  id: PluginId,
  name: Label,
  layout: Schema.optionalKey(Schema.Literals(["list", "grid"])),
  sidebar: Schema.Array(WorkspaceItem).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(40),
    Schema.makeFilter(
      (items) =>
        new Set(items.map((item) => (item.type === "file" ? item.path : item.url))).size ===
        items.length,
    ),
  ),
});
export type WorkspacePlugin = typeof WorkspacePlugin.Type;

export const InstalledWorkspacePlugin = Schema.Struct({
  ...WorkspacePlugin.fields,
  enabled: Schema.Boolean,
});
export type InstalledWorkspacePlugin = typeof InstalledWorkspacePlugin.Type;

// Change one installation, so edits on a phone cannot overwrite other plugins on the desktop.
export const WorkspacePluginChange = Schema.Union([
  Schema.Struct({ projectId: ProjectId, install: WorkspacePlugin }),
  Schema.Struct({ projectId: ProjectId, id: PluginId, enabled: Schema.Boolean }),
  Schema.Struct({ projectId: ProjectId, remove: PluginId }),
]);
export type WorkspacePluginChange = typeof WorkspacePluginChange.Type;
