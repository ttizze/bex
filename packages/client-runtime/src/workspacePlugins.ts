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

export const studioExample = `// @t3 panel clip-studio Clip Studio
// @npm pretty-ms@9.2.0 @radix-ui/react-slider@1.3.6
import { useState } from "react";
import { View, Text, useColorScheme } from "react-native";
import prettyMs from "pretty-ms";
import { Button, Field, Video, Copy, WebView } from "@t3/plugin";
import type { WorkspaceProps, WebProps } from "@t3/plugin";
import timeline from "@t3/web";

type Cut = { path: string; start: number; end: number };
type Edge = "start" | "end";

export default function Studio({ state, setState, platform }: WorkspaceProps<Cut>) {
  const { path = "video.mp4", start = 0, end = 5 } = state;
  const [error, setError] = useState("");
  const [showRange, setShowRange] = useState(false);
  const color = useColorScheme() === "dark" ? "#eee" : "#232323";
  const row = { flexDirection: "row", gap: 8, flexWrap: "wrap" } as const;
  function marker(edge: Edge, time: number) {
    const valid = (next: number) => next >= 0 && next <= 43200 && (edge === "start" ? next < end : next > start);
    const move = (next: number) => {
      if (!valid(next)) return setError("Enter seconds with IN before OUT");
      setError("");
      void setState({ [edge]: next });
    };
    const before = Math.round(time * 10 - 1) / 10;
    const after = Math.round(time * 10 + 1) / 10;
    return <View key={edge} style={{ flexGrow: 1, gap: 8, padding: 12, borderRadius: 12, backgroundColor: "#80808015" }}>
      <Field label={edge === "start" ? "IN (s)" : "OUT (s)"} value={time.toFixed(1)}
        onSubmit={s => move(Math.round(Number(s) * 10) / 10)} />
      <View style={row}>
        <Button label="−0.1" disabled={!valid(before)} onPress={() => move(before)}/>
        <Button label="+0.1" disabled={!valid(after)} onPress={() => move(after)}/>
      </View>
    </View>;
  }
  return <View style={{ gap: 12 }}>
    <Field label="Source video" value={path} onSubmit={value => setState({ path: value.trim() })}/>
    <Video path={path} start={start} end={end}/>
    <Button label={showRange ? "Hide timeline" : "Show timeline"} onPress={()=>setShowRange(open=>!open)}/>
    {showRange && <WebView title="Trim range" height={100} html={timeline} data={{start,end}}
      onMessage={value=>{
        if (!Array.isArray(value) || value.length !== 2) return;
        const [a,b] = value;
        if (Number.isFinite(a) && Number.isFinite(b) && a>=0 && b>a && b<=43200) {
          setError("");
          void setState({start:a,end:b});
        }
      }}/>}

    <View style={platform === "mobile" ? {gap: 12} : row}>
      {marker("start", start)}
      {marker("end", end)}
    </View>
    {error ? <Text style={{ color: "#be5050" }}>{error}</Text> : null}
    <View style={{...row,justifyContent:"space-between"}}>
      <Text style={{color}}>Duration · {(end - start).toFixed(1)} s</Text>
      <Text style={{color}}>{prettyMs(start * 1000)} → {prettyMs(end * 1000)}</Text>
    </View>
    <View style={row}>
      <Button label="Reset" onPress={() => setState({start:0,end:5})}/>
      <Copy label="Copy edit" value={JSON.stringify({path,start,end})}/>
    </View>
  </View>;
}

// @web
import * as Slider from "@radix-ui/react-slider";

export function Web({data: {start, end}, send}: WebProps<Pick<Cut, "start"|"end">>) {
  const max = Math.min(43200, Math.max(10, Math.ceil(end/10)*10));
  const grip = {display:"block", width:16, height:36, borderRadius:6, background:"#fff", boxShadow:"0 1px 5px #0006"};
  return <div style={{padding:"12px 18px", background:"#112837", color:"#d5eee9", borderRadius:14, fontVariantNumeric:"tabular-nums"}}>
    <div style={{display:"flex", justifyContent:"space-between"}}>
      <strong>{start.toFixed(1)} s – {end.toFixed(1)} s</strong>
      <span style={{color:"#62e4bc"}}>{(end-start).toFixed(1)} s selected</span>
    </div>
    <Slider.Root key={start+":"+end} defaultValue={[start,end]} min={0} max={max} step={0.1} minStepsBetweenThumbs={1}
      onValueCommit={send} style={{position:"relative",display:"flex",alignItems:"center",height:44,touchAction:"none",userSelect:"none"}}>
      <Slider.Track style={{background:"#355160",height:20,flex:1,position:"relative",borderRadius:4}}>
        <Slider.Range style={{position:"absolute",background:"#38cda5",height:"100%",borderRadius:4}}/>
      </Slider.Track>
      <Slider.Thumb aria-label="Trim start" style={grip}/>
      <Slider.Thumb aria-label="Trim end" style={grip}/>
    </Slider.Root>
    <div style={{display:"flex",justifyContent:"space-between",fontSize:11,color:"#aac0c8"}}>
      <span>0 s</span><span>{max/2} s</span><span>{max} s</span>
    </div>
  </div>;
}`;
