// oxlint-disable-next-line effecttsgo/node-builtin-import -- loopback page for the host browser
import * as NodeHttp from "node:http";
import { expect } from "e2e";
import { test, WEB } from "./t3.ts";

test(
  "A workspace plugin follows its project and opens a file and a local page in the current thread",
  WEB,
  async ({ t3, app, screen, browser }) => {
    const server = NodeHttp.createServer((request, response) => {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(`<!doctype html><title>${request.url === "/preview" ? "Project preview" : "Other page"}</title>
        <body style="height:100vh;font:20px system-ui;padding:20px" onpointerdown="document.title = 'Preview selected'">
          <h2>Project preview</h2><p>Served by the paired host.</p>
        </body>`);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("No page port");
      const project = await t3.project("demo", { "README.md": "# Pinned document" });
      const thread = await t3.thread({ project, title: "Development", messages: ["First thread"] });
      const second = await t3.thread({
        project,
        title: "Documentation",
        messages: ["Second thread"],
      });
      await t3.open(thread);
      const button = (name: string) => screen.getByRole("button", name, { exact: true });
      await button("Workspace plugins").tap();
      await button("Use example").tap();
      await button("Install or update").tap();
      await expect(button("README.md")).toBeVisible();

      await t3.open(second);
      await button("README.md").tap();
      await expect(button("Close README.md")).toBeVisible();
      await expect(screen.getByText("Pinned document", { exact: false })).toBeVisible();
      await app.screenshot("pinned-file");

      await button("Workspace plugins").tap();
      await button("Edit Dev").tap();
      const manifest = screen.getByRole("textbox", "Plugin manifest");
      await expect(manifest).toHaveValue(/localhost:3000/);
      await manifest.fill(
        JSON.stringify({
          apiVersion: 1,
          id: "dev",
          name: "Dev",
          layout: "grid",
          sidebar: [
            { type: "file", path: "README.md", label: "Docs" },
            { type: "browser", url: `http://localhost:${address.port}/preview`, label: "Preview" },
          ],
        }),
      );
      await button("Install or update").tap();
      await button("Preview").tap();
      await expect(screen.getByText("Project preview", { exact: true })).toBeVisible();
      // The tab title can arrive before the browser has painted a frame and accepts input.
      await browser.locator('canvas[width]:has(~ textarea[aria-label="Browser page"])').tap();
      await expect(screen.getByText("Preview selected", { exact: true })).toBeVisible();
      await app.screenshot("localhost-web");
      await button("Workspace plugins").tap();
      await screen.getByRole("switch", "Dev").tap();
      await expect(button("Docs")).toBeHidden();
      await button("Remove Dev").tap();
      await expect(screen.getByRole("switch", "Dev")).toBeHidden();
      await manifest.fill(`// @t3 sidebar preview Inline preview
import { WebView } from "@t3/plugin";
export default function Preview() {
  return <WebView title="Project page" url="http://localhost:${address.port}/preview" height={260} />;
}`);
      await button("Install or update").tap();
      await button("Run trusted code").tap();
      const frame = browser.frameLocator('iframe[title="Project page"]');
      await expect(frame.getByText("Served by the paired host.")).toBeVisible();
      await app.screenshot("inline-preview");
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  },
);

test(
  "A TSX plugin shares edits between threads and accepts source updates",
  WEB,
  async ({ t3, screen, app, browser }) => {
    const project = await t3.project("clips");
    const first = await t3.thread({ project, title: "Clips", messages: ["First"] });
    const next = await t3.thread({ project, title: "Titles", messages: ["Second"] });
    await t3.open(first);
    const button = (name: string) => screen.getByRole("button", name, { exact: true });
    const source = screen.getByRole("textbox", "Plugin manifest");
    const program = `// @t3 sidebar cuts Take notes
import { useState, useEffect } from "react";
import { Field, File } from "@t3/plugin";
function useTakes() {
  const [n,setN]=useState(0);
  useEffect(()=>{setN(1)},[]);
  return [n,()=>setN(v=>v+1)];
}
export default function Notes({state,setState}) {
  const [n,bump]=useTakes();
  return <section style={{display:"grid",gap:10, padding:10}}>
    <h3 style={{color: "#0A806A"}}>Take notes</h3>
    <Field label="Scene name" value={state.name ?? ""} onSubmit={name=>setState({name})} />
    <button onClick={bump}>Local {n}</button>
    <button onClick={()=>setState({take:(state.take ?? 0)+1})}>{state.name || "Intro"} · Take {state.take ?? 0}</button>
    <File path="README.md" label="Script"/>
  </section>
}`;
    await button("Workspace plugins").tap();
    await source.fill(program);
    await button("Install or update").tap();
    await expect(button("Intro · Take 0")).toBeHidden();
    await button("Run trusted code").tap();
    await button("Local 1").tap();
    await expect(button("Local 2")).toBeVisible();
    await expect(button("Intro · Take 0")).toBeVisible();
    await screen.getByRole("textbox", "Scene name").fill("Garden");
    await button("Apply").tap();
    await button("Garden · Take 0").tap();
    await expect(button("Garden · Take 1")).toBeVisible();
    await expect(button("Local 2")).toBeVisible();
    await t3.open(next);
    await button("Run trusted code").tap();
    await expect(button("Garden · Take 1")).toBeVisible();
    await button("Workspace plugins").tap();
    await button("Edit Take notes").tap();
    await source.fill(program.replace("· Take", "· Shot"));
    await button("Install or update").tap();
    await expect(button("Garden · Shot 1")).toBeHidden();
    await button("Run trusted code").tap();
    await expect(button("Garden · Shot 1")).toBeVisible();
    await button("Script").tap();
    await expect(button("Close README.md")).toBeVisible();
    await app.screenshot("sidebar-tsx");
    await button("Workspace plugins").tap();
    await button("Try Clip Studio").tap();
    await button("Install or update").tap();
    await button("Clip Studio").tap();
    await button("Run trusted code").tap();
    await expect(screen.getByText("Duration · 5.0 s")).toBeVisible();
    const start = screen.getByRole("textbox", "IN (s)");
    await start.fill("1.0");
    await start.press("Enter");
    await expect(screen.getByText("Duration · 4.0 s")).toBeVisible();
    await expect(button("Close Clip Studio")).toBeVisible();
    await expect(browser.locator('iframe[title="Trim range"]')).toBeHidden();
    await button("Show timeline").tap();
    const timeline = browser.frameLocator('iframe[title="Trim range"]');
    await expect(timeline.getByText("4.0 s selected")).toBeVisible();
    await timeline.getByRole("slider", "Trim start").press("ArrowRight");
    await expect(screen.getByText("Duration · 3.9 s")).toBeVisible();
    await start.fill("1.0");
    await start.press("Enter");
    await expect(timeline.getByText("4.0 s selected")).toBeVisible();
    await app.screenshot("studio");
    await button("Hide timeline").tap();
    await expect(browser.locator('iframe[title="Trim range"]')).toBeHidden();
    await button("Close Clip Studio").tap();
    await button("Clip Studio").tap();
    await expect(screen.getByText("Duration · 4.0 s")).toBeVisible();
  },
);
