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
