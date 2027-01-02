import type * as Motion from "./motion";

// WHY: nearly every Android part animates or can be dragged, so these stand in for every Android suite; on iPhone only
// a few suites need them, and mock them themselves.
jest.mock("react-native-reanimated", () => jest.requireActual<typeof Motion>("./motion").reanimated);
jest.mock("react-native-worklets", () => jest.requireActual<typeof Motion>("./motion").worklets);
jest.mock("react-native-gesture-handler", () => jest.requireActual<typeof Motion>("./motion").gestures);
// WHY: `expo-router/testing-library` replaces the first two with the packages' own mocks, and those need the native
// module that Jest lacks.
jest.mock("react-native-reanimated/mock", () => jest.requireActual<typeof Motion>("./motion").reanimated);
jest.mock("react-native-worklets/src/mock", () => jest.requireActual<typeof Motion>("./motion").worklets);
