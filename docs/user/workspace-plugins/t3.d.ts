declare module "@t3/plugin" {
  import type { ComponentType } from "react";

  export type WorkspaceProps<State extends object> = {
    readonly platform: "mobile" | "desktop";
    readonly threadId: string;
    readonly projectId: string;
    readonly state: Readonly<Partial<State>>;
    readonly setState: (patch: Partial<State>) => Promise<void>;
  };
  export const File: ComponentType<{ path: string; label?: string }>;
  export const Browser: ComponentType<{ url: string; label?: string }>;
  export const WebView: ComponentType<
    { title: string; height?: number } & (
      | { url: string }
      | { html: string; data?: unknown; onMessage?: (value: unknown) => void }
    )
  >;
  export type WebProps<Data> = { data: Data; send: (value: unknown) => void };
  export const Field: ComponentType<{
    label: string;
    value: string | number;
    onSubmit: (value: string) => void;
  }>;
  export const Button: ComponentType<{
    label: string;
    onPress: () => void;
    primary?: boolean;
    disabled?: boolean;
  }>;
  export const Copy: ComponentType<{ label: string; value: string }>;
  export const Video: ComponentType<{ path: string; start: number; end: number }>;
}

declare module "@t3/web" {
  const html: string;
  export default html;
}
