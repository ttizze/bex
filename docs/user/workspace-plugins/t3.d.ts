type WorkspaceProps<State extends object> = {
  readonly platform: "mobile" | "desktop";
  readonly state: Readonly<Partial<State>>;
  readonly setState: (patch: Partial<State>) => void;
};

declare namespace JSX {
  interface Element {
    readonly tag: string;
  }
  interface ElementChildrenAttribute {
    children: unknown;
  }
  type Child = Element | boolean | null | undefined | readonly Child[];
  type Group = {
    children?: Child;
    style?: {
      gap?: number;
      padding?: number;
      borderRadius?: number;
      backgroundColor?: string;
      alignItems?: "flex-start" | "center" | "flex-end" | "stretch";
      justifyContent?: "flex-start" | "center" | "flex-end" | "space-between";
    };
  };
  type Text = Label & {
    style?: { color?: string; fontSize?: number; textAlign?: "left" | "center" | "right" };
  };
  type Label = { label?: string; children?: string | number | (string | number)[] };
  interface IntrinsicElements {
    stack: Group;
    row: Group;
    card: Group;
    title: Text;
    text: Text;
    caption: Text;
    field: { label: string; value: string | number; onSubmit: (value: string) => void };
    button: Label & { onPress: () => void; disabled?: boolean; primary?: boolean };
    copy: Label & { value: string };
    file: Label & { path: string };
    browser: Label & { url: string };
    video: { path: string; start?: number; end?: number };
  }
}
