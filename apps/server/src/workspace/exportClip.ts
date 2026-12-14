import type { WorkspaceClip } from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { isWithinRoot } from "./KnownWorkspaces.ts";

export const exportClip = Effect.fn("workspace.exportClip")(
  function* (workspaceRoot: string, clip: WorkspaceClip) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const random = yield* SecureRandom.SecureRandom;
    const root = yield* fs.realPath(workspaceRoot);
    const source = yield* fs.realPath(path.resolve(root, clip.path));
    if (!isWithinRoot(path, source, root) || (yield* fs.stat(source)).type !== "File")
      return { error: "source" } as const;

    // Publish only a complete encode. link fails on collision and the scoped directory
    // owns all partial files, including on timeout or cancellation.
    const temp = yield* fs.makeTempDirectoryScoped({ directory: root, prefix: ".t3-clip-" });
    const output = path.join(temp, "clip.mp4");
    const command = ChildProcess.make(
      "ffmpeg",
      [
        "-nostdin",
        "-n",
        "-v",
        "error",
        "-abort_on",
        "empty_output_stream",
        "-protocol_whitelist",
        "file",
        "-f",
        "mov",
        "-ss",
        String(clip.start),
        "-threads",
        "2",
        "-i",
        source,
        "-t",
        String(clip.end - clip.start),
        "-map",
        "0:v:0",
        "-map",
        "0:a:0?",
        "-c:v",
        "libx264",
        "-threads",
        "2",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-movflags",
        "+faststart",
        output,
      ],
      { env: yield* HostProcess.Environment, stdin: "ignore", stdout: "ignore", stderr: "ignore" },
    );
    const exit = yield* spawner.exitCode(command).pipe(
      Effect.timeout("10 minutes"),
      Effect.catchTags({
        PlatformError: (error) =>
          error.reason._tag === "NotFound" ? Effect.succeed(null) : Effect.fail(error),
      }),
    );
    if (exit === null) return { error: "ffmpeg" } as const;
    if (exit !== 0) return { error: "export" } as const;
    const name = "clip-" + (yield* random.uuidV4()) + ".mp4";
    yield* fs.link(output, path.join(root, name));
    return { path: name };
  },
  Effect.scoped,
  Effect.orElseSucceed(() => ({ error: "export" }) as const),
);
