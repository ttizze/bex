import { isTPlus } from "../lib/mobileBranding";
import Constants from "expo-constants";

const appVariant = Constants.expoConfig?.extra?.appVariant;

export const BRAND_MARK_SOURCE = isTPlus
  ? require("../../assets/tplusplus.png")
  : appVariant === "development"
    ? require("../../../../assets/dev/blueprint-web-apple-touch-180.png")
    : appVariant === "preview"
      ? require("../../../../assets/nightly/nightly-web-apple-touch-180.png")
      : require("../../../../assets/prod/t3-black-web-apple-touch-180.png");
