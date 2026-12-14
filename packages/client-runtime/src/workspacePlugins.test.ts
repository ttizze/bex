import {
  applyServerSettingsWirePatch,
  AuthSettingsWriteScope,
  DEFAULT_SERVER_SETTINGS,
  diffServerSettingsWire,
  ProjectId,
  requiredScopesForServerSettingsPatch,
  ServerSettingsPatch,
} from "@t3tools/contracts";
import { applyServerSettingsPatch } from "@t3tools/shared/serverSettings";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";
import {
  exampleWorkspacePlugin,
  projectPlugins,
  workspaceBrowserUrl,
  workspaceInstallation,
} from "./workspacePlugins.ts";

const decodePatch = Schema.decodeUnknownSync(ServerSettingsPatch);
const project = ProjectId.make("p");
const add = (value: unknown) =>
  workspaceInstallation(project, "plugin", JSON.stringify(value), [], () => "pin");

it("round trips project pins through the settings wire, including the final removal", () => {
  const change = add(exampleWorkspacePlugin);
  const patch = decodePatch({ workspacePlugin: change });
  expect(requiredScopesForServerSettingsPatch(patch)).toEqual([AuthSettingsWriteScope]);
  const desktop = applyServerSettingsPatch(DEFAULT_SERVER_SETTINGS, patch);
  const phone = applyServerSettingsWirePatch(
    DEFAULT_SERVER_SETTINGS,
    diffServerSettingsWire(DEFAULT_SERVER_SETTINGS, desktop),
  );
  expect(projectPlugins(phone, project)).toEqual([{ ...exampleWorkspacePlugin, enabled: true }]);
  expect(projectPlugins(phone, ProjectId.make("other"))).toEqual([]);
  const removed = applyServerSettingsPatch(phone, {
    workspacePlugin: { projectId: project, remove: "dev" },
  });
  expect(
    applyServerSettingsWirePatch(desktop, diffServerSettingsWire(phone, removed)).workspacePlugins,
  ).toEqual({});
});

it("normalizes browser input and re-enables a quick pin without duplicating it", () => {
  expect(workspaceBrowserUrl("localhost:3000/app?q=1#tab")).toBe(
    "http://localhost:3000/app?q=1#tab",
  );
  expect(workspaceBrowserUrl("javascript:alert(1)")).toBeNull();
  const pin = workspaceInstallation(project, "file", ".\\src\\main.ts", [], () => "pin");
  if (!pin || !("install" in pin)) throw new Error("Expected a file pin");
  expect(pin.install.sidebar).toEqual([{ type: "file", path: "src/main.ts" }]);
  expect(
    workspaceInstallation(
      project,
      "file",
      "src/main.ts",
      [{ ...pin.install, enabled: false }],
      () => "second",
    ),
  ).toEqual({ projectId: project, id: "pin", enabled: true });
});

it("rejects executable content, malformed manifests, credentials and unsafe paths", () => {
  for (const url of [
    "javascript:alert(1)",
    "data:text/html,x",
    "file:///tmp/test",
    "https://u:p@host/",
  ]) {
    expect(add({ ...exampleWorkspacePlugin, sidebar: [{ type: "browser", url }] })).toBeNull();
  }
  for (const path of ["../x", "a/../x", "/tmp/x", "C:\\tmp\\x", "\\\\host\\x", "a//b", "a\nb"]) {
    expect(workspaceInstallation(project, "file", path, [], () => "pin")).toBeNull();
  }
  for (const extra of [
    { apiVersion: 2 },
    { script: "run()" },
    { sidebar: [] },
    { sidebar: [{ type: "file", path: "x", onClick: "run()" }] },
    { sidebar: Array.from({ length: 41 }, (_, i) => ({ type: "file", path: String(i) })) },
  ]) {
    expect(add({ ...exampleWorkspacePlugin, ...extra })).toBeNull();
  }
});
