// The loader passes this module through to plugins. Importing React Native's
// global types into the DOM app would change the signatures of browser timers.
declare module "react-native-web" {
  const components: Readonly<Record<string, unknown>>;
  export = components;
}
