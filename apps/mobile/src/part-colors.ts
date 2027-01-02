import { useThemeId } from "./colors";

type ButtonColors = {
  top: string;
  bottom: string;
  edge: string;
  label: string;
  off: string;
  offEdge: string;
  offLabel: string;
};

type ButtonKind = "main" | "grey" | "red";

type PartRole =
  | "scrim"
  | "highlight"
  | "shadow"
  | "hairline"
  | "edge"
  | "sheet"
  | "handle"
  | "popover"
  | "popoverEdge"
  | "popoverOn"
  | "tabBar"
  | "tabLine"
  | "tabOn"
  | "tabOnEdge"
  | "box"
  | "toggleTrack"
  | "toggleOnTop"
  | "toggleOn"
  | "toggleOnEdge"
  | "skeleton"
  | "againTop"
  | "again"
  | "againEdge"
  | "againWrong"
  | "diffSlot"
  | "switchOn"
  | "switchOnEdge"
  | "switchKnob"
  | "switchOff"
  | "switchOffEdge"
  | "check"
  | "checkEdge"
  | "checkMark"
  | "barDone"
  | "barBlue"
  | "barRed"
  | "barGreen"
  | "typeBlue"
  | "typeRed"
  | "typeGreen";

export type PartColors = Record<PartRole, string> & { buttons: Record<ButtonKind, ButtonColors> };

// INVARIANT: one group per theme id in `LIGHT_THEMES` and `DARK_THEMES` (`@koloda/app`), for the parts only Android
// draws. Each color is a mix of the desktop theme's palette in `libs/ui/src/lib/styles/themes`, as `scheme-dark.css` and
// `scheme-light.css` beside it mix them, resolved because React Native reads no `color-mix()` or `oklch()`. A theme
// that changes needs them computed again.
// WHY: in three themes the blue or the red of a button is darker than the theme's own, so its label keeps a contrast
// of 4.5.
export const PART_COLORS: Record<string, PartColors> = {
  "kolibri-dark": {
    scrim: "rgba(1, 4, 9, 0.66)",
    highlight: "rgba(255, 255, 255, 0.06)",
    shadow: "rgba(0, 0, 0, 0.4)",
    hairline: "#282624",
    edge: "#282624",
    sheet: "#1e1d1b",
    handle: "#3c3b39",
    popover: "#191816",
    popoverEdge: "#242321",
    popoverOn: "#22211f",
    tabBar: "#11100e",
    tabLine: "#21201e",
    tabOn: "#1f1e1c",
    tabOnEdge: "#2c2b28",
    box: "#11100e",
    toggleTrack: "#1a1917",
    toggleOnTop: "#32312f",
    toggleOn: "#2b2a28",
    toggleOnEdge: "#232323",
    skeleton: "#21201e",
    againTop: "#31221f",
    again: "#291b18",
    againEdge: "#1c1716",
    againWrong: "#412422",
    diffSlot: "#532b28",
    switchOn: "#624bbb",
    switchOnEdge: "#6d57c8",
    switchKnob: "#d5d4d2",
    switchOff: "#171614",
    switchOffEdge: "#444341",
    check: "#624bbb",
    checkEdge: "#6d57c8",
    checkMark: "#d5d4d2",
    barDone: "#a6a4a2",
    barBlue: "#005590",
    barRed: "#8c2c2f",
    barGreen: "#00651c",
    typeBlue: "#5da4e5",
    typeRed: "#dc5d5d",
    typeGreen: "#6db272",
    buttons: {
      main: {
        top: "#1978c2",
        bottom: "#066fb8",
        edge: "#1466a6",
        label: "#f7fdff",
        off: "#1a3954",
        offEdge: "#1a354d",
        offLabel: "#afbec9",
      },
      grey: {
        top: "#32312f",
        bottom: "#2b2a28",
        edge: "#232323",
        label: "#d5d4d2",
        off: "#1c1b19",
        offEdge: "#191817",
        offLabel: "#585551",
      },
      red: {
        top: "#b72532",
        bottom: "#ac1729",
        edge: "#9c1826",
        label: "#fff9f9",
        off: "#531c1b",
        offEdge: "#4c1b1a",
        offLabel: "#cbb2b0",
      },
    },
  },
  "github-dark": {
    scrim: "rgba(1, 4, 9, 0.66)",
    highlight: "rgba(255, 255, 255, 0.06)",
    shadow: "rgba(0, 0, 0, 0.4)",
    hairline: "#272b31",
    edge: "#272b31",
    sheet: "#1c222a",
    handle: "#3e444d",
    popover: "#161a20",
    popoverEdge: "#23272e",
    popoverOn: "#20252b",
    tabBar: "#0d1117",
    tabLine: "#1f232a",
    tabOn: "#1d2128",
    tabOnEdge: "#2b3036",
    box: "#0d1117",
    toggleTrack: "#181c22",
    toggleOnTop: "#31373d",
    toggleOn: "#2a2f35",
    toggleOnEdge: "#272727",
    skeleton: "#1f232a",
    againTop: "#322326",
    again: "#2a1c1f",
    againEdge: "#1d1819",
    againWrong: "#462526",
    diffSlot: "#5a2b2b",
    switchOn: "#0069e5",
    switchOnEdge: "#1976f3",
    switchKnob: "#f0f6fc",
    switchOff: "#14181e",
    switchOffEdge: "#474c53",
    check: "#0069e5",
    checkEdge: "#1976f3",
    checkMark: "#0d1117",
    barDone: "#9198a1",
    barBlue: "#0048a7",
    barRed: "#9b0003",
    barGreen: "#007c00",
    typeBlue: "#4493f8",
    typeRed: "#f85149",
    typeGreen: "#3fb950",
    buttons: {
      main: {
        top: "#1268d6",
        bottom: "#005fcc",
        edge: "#0657ba",
        label: "#f8fcff",
        off: "#123362",
        offEdge: "#12305b",
        offLabel: "#aebccf",
      },
      grey: {
        top: "#31373d",
        bottom: "#2a2f35",
        edge: "#272727",
        label: "#f0f6fc",
        off: "#1a1e24",
        offEdge: "#181b1e",
        offLabel: "#444a52",
      },
      red: {
        top: "#d01b12",
        bottom: "#c50000",
        edge: "#b50603",
        label: "#fff9f8",
        off: "#5b1e1c",
        offEdge: "#551d1b",
        offLabel: "#ceb3b0",
      },
    },
  },
  "atom-one-dark": {
    scrim: "rgba(1, 4, 9, 0.66)",
    highlight: "rgba(255, 255, 255, 0.06)",
    shadow: "rgba(0, 0, 0, 0.4)",
    hairline: "#383d45",
    edge: "#383d45",
    sheet: "#2d3139",
    handle: "#424750",
    popover: "#2e323a",
    popoverEdge: "#363a43",
    popoverOn: "#353941",
    tabBar: "#21252b",
    tabLine: "#343840",
    tabOn: "#32373f",
    tabOnEdge: "#393c45",
    box: "#21252b",
    toggleTrack: "#2f333b",
    toggleOnTop: "#434750",
    toggleOn: "#3b3f48",
    toggleOnEdge: "#373738",
    skeleton: "#343840",
    againTop: "#42373d",
    again: "#3a2f35",
    againEdge: "#2d2a2c",
    againWrong: "#51393e",
    diffSlot: "#623f45",
    switchOn: "#1d6f00",
    switchOnEdge: "#287811",
    switchKnob: "#abb2bf",
    switchOff: "#2d3139",
    switchOffEdge: "#4c515a",
    check: "#196100",
    checkEdge: "#276d14",
    checkMark: "#282c34",
    barDone: "#828997",
    barBlue: "#004c95",
    barRed: "#6d232b",
    barGreen: "#006000",
    typeBlue: "#61afef",
    typeRed: "#e06c75",
    typeGreen: "#98c379",
    buttons: {
      main: {
        top: "#1577bf",
        bottom: "#006eb5",
        edge: "#1065a4",
        label: "#f7fdff",
        off: "#26496b",
        offEdge: "#274564",
        offLabel: "#b4c4d1",
      },
      grey: {
        top: "#434750",
        bottom: "#3b3f48",
        edge: "#373738",
        label: "#abb2bf",
        off: "#30343d",
        offEdge: "#2f3136",
        offLabel: "#494f5a",
      },
      red: {
        top: "#bb394b",
        bottom: "#b12f43",
        edge: "#a12e3e",
        label: "#fff9f9",
        off: "#66343c",
        offEdge: "#5f323a",
        offLabel: "#d1babc",
      },
    },
  },
  "kolibri-light": {
    scrim: "rgba(31, 35, 40, 0.45)",
    highlight: "rgba(255, 255, 255, 0.18)",
    shadow: "rgba(0, 0, 0, 0.16)",
    hairline: "#cfcdca",
    edge: "#dbd9d6",
    sheet: "#f7f5f2",
    handle: "#cfcdca",
    popover: "#f7f5f2",
    popoverEdge: "#e0dedb",
    popoverOn: "#ebe9e6",
    tabBar: "#f7f5f2",
    tabLine: "#e4e2e0",
    tabOn: "#f2f0ed",
    tabOnEdge: "#dbd9d6",
    box: "#f2f0ed",
    toggleTrack: "#e4e2e0",
    toggleOnTop: "#f5f3f0",
    toggleOn: "#eeece9",
    toggleOnEdge: "#cdcbc8",
    skeleton: "#e0dedb",
    againTop: "#faedea",
    again: "#f3e6e3",
    againEdge: "#dfdfdf",
    againWrong: "#edd2cd",
    diffSlot: "#e9c3bf",
    switchOn: "#6759b2",
    switchOnEdge: "#514298",
    switchKnob: "#ffffff",
    switchOff: "#ebe9e6",
    switchOffEdge: "#a5a4a1",
    check: "#6759b2",
    checkEdge: "#514298",
    checkMark: "#ffffff",
    barDone: "#4c4a48",
    barBlue: "#69b0f3",
    barRed: "#f67a78",
    barGreen: "#56b852",
    typeBlue: "#0f72bb",
    typeRed: "#a31727",
    typeGreen: "#007908",
    buttons: {
      main: {
        top: "#1a78c2",
        bottom: "#0f72bb",
        edge: "#1969a9",
        label: "#f7fdff",
        off: "#98badc",
        offEdge: "#97b6d3",
        offLabel: "#dae9f5",
      },
      grey: {
        top: "#e7e5e2",
        bottom: "#e0dedb",
        edge: "#d4d4d4",
        label: "#272625",
        off: "#edebe8",
        offEdge: "#e7e6e4",
        offLabel: "#9f9c98",
      },
      red: {
        top: "#aa202d",
        bottom: "#a31727",
        edge: "#931824",
        label: "#fff9f9",
        off: "#d99893",
        offEdge: "#d19691",
        offLabel: "#f5dcda",
      },
    },
  },
  "github-light": {
    scrim: "rgba(31, 35, 40, 0.45)",
    highlight: "rgba(255, 255, 255, 0.18)",
    shadow: "rgba(0, 0, 0, 0.16)",
    hairline: "#d7d9dc",
    edge: "#e1e1e2",
    sheet: "#ffffff",
    handle: "#d7d9dc",
    popover: "#ffffff",
    popoverEdge: "#e6e6e7",
    popoverOn: "#f2f3f3",
    tabBar: "#ffffff",
    tabLine: "#ebebec",
    tabOn: "#fafafa",
    tabOnEdge: "#e1e1e2",
    box: "#fafafa",
    toggleTrack: "#ebebec",
    toggleOnTop: "#fcfcfc",
    toggleOn: "#f5f5f5",
    toggleOnEdge: "#d4d4d4",
    skeleton: "#e6e6e7",
    againTop: "#fff8f7",
    again: "#fef1f0",
    againEdge: "#eaeaea",
    againWrong: "#fddedb",
    diffSlot: "#fbd0cc",
    switchOn: "#0969da",
    switchOnEdge: "#0050bf",
    switchKnob: "#ffffff",
    switchOff: "#f2f3f3",
    switchOffEdge: "#a6a8ab",
    check: "#0969da",
    checkEdge: "#0050bf",
    checkMark: "#ffffff",
    barDone: "#59636e",
    barBlue: "#5aa4ff",
    barRed: "#ff585b",
    barGreen: "#54b166",
    typeBlue: "#0969da",
    typeRed: "#d1242f",
    typeGreen: "#1a7f37",
    buttons: {
      main: {
        top: "#156fe1",
        bottom: "#0969da",
        edge: "#0e61c8",
        label: "#f8fcff",
        off: "#99bef3",
        offEdge: "#97b9ea",
        offLabel: "#dbe9fc",
      },
      grey: {
        top: "#ededee",
        bottom: "#e6e6e7",
        edge: "#dcdcdc",
        label: "#1f2328",
        off: "#f4f4f4",
        offEdge: "#efefef",
        offLabel: "#abb2bb",
      },
      red: {
        top: "#d82d35",
        bottom: "#d1242f",
        edge: "#c1242d",
        label: "#fff9f8",
        off: "#f4a7a0",
        offEdge: "#eca49e",
        offLabel: "#fde0dd",
      },
    },
  },
  "atom-one-light": {
    scrim: "rgba(31, 35, 40, 0.45)",
    highlight: "rgba(255, 255, 255, 0.18)",
    shadow: "rgba(0, 0, 0, 0.16)",
    hairline: "#d6d6d8",
    edge: "#e0e1e2",
    sheet: "#fafafa",
    handle: "#d6d6d8",
    popover: "#fafafa",
    popoverEdge: "#e5e5e6",
    popoverOn: "#efeff0",
    tabBar: "#fafafa",
    tabLine: "#e9e9ea",
    tabOn: "#f6f6f6",
    tabOnEdge: "#e0e1e2",
    box: "#f6f6f6",
    toggleTrack: "#e9e9ea",
    toggleOnTop: "#f8f9f9",
    toggleOn: "#f1f2f2",
    toggleOnEdge: "#d0d1d1",
    skeleton: "#e5e5e6",
    againTop: "#fff6f4",
    again: "#faefed",
    againEdge: "#e8e8e8",
    againWrong: "#fbe0db",
    diffSlot: "#fad5cf",
    switchOn: "#50a14f",
    switchOnEdge: "#368837",
    switchKnob: "#ffffff",
    switchOff: "#efeff0",
    switchOffEdge: "#afb0b3",
    check: "#50a14f",
    checkEdge: "#368837",
    checkMark: "#ffffff",
    barDone: "#696c77",
    barBlue: "#75b2ff",
    barRed: "#ff6b5b",
    barGreen: "#69ba67",
    typeBlue: "#4078f2",
    typeRed: "#e45649",
    typeGreen: "#50a14f",
    buttons: {
      main: {
        top: "#346ce7",
        bottom: "#2e66e0",
        edge: "#2c5fcd",
        label: "#f8fcff",
        off: "#9cbaf3",
        offEdge: "#9ab6ea",
        offLabel: "#dce8fc",
      },
      grey: {
        top: "#ececed",
        bottom: "#e5e5e6",
        edge: "#dbdbdb",
        label: "#383a42",
        off: "#f1f1f1",
        offEdge: "#ececec",
        offLabel: "#bfbfc3",
      },
      red: {
        top: "#cb4537",
        bottom: "#c43e31",
        edge: "#b43c30",
        label: "#fff9f8",
        off: "#e9a99e",
        offEdge: "#e1a69d",
        offLabel: "#fae1dc",
      },
    },
  },
};

export function usePartColors(): PartColors {
  return PART_COLORS[useThemeId()]!;
}
