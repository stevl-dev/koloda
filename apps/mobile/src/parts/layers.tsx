import { createContext, useCallback, useContext, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { StyleSheet, View } from "react-native";
import type { ViewInstance } from "react-native";

type LayerEntry = { id: string; isModal: boolean; content: ReactNode };

type Layers = {
  rootRef: RefObject<ViewInstance | null>;
  show: (entry: LayerEntry) => void;
  hide: (id: string) => void;
};

const LayersContext = createContext<Layers | null>(null);

export function useLayers(): Layers {
  const layers = useContext(LayersContext);
  if (!layers) throw new Error("A layer needs `LayersHost` above it");
  return layers;
}

export type LayersHostProps = {
  children: ReactNode;
};

// WHY: layers are drawn in the app's own window, not in React Native's `Modal`. A `Modal` is a window of its own, and
// keyboard events come only from the main one (`ReactRootView.java`), so a sheet's field could end up under the keyboard.
export function LayersHost({ children }: LayersHostProps) {
  const rootRef = useRef<ViewInstance>(null);
  const [entries, setEntries] = useState<LayerEntry[]>([]);
  const show = useCallback(
    (entry: LayerEntry) =>
      setEntries((current) =>
        current.some(({ id }) => id === entry.id)
          ? current.map((other) => (other.id === entry.id ? entry : other))
          : [...current, entry],
      ),
    [],
  );
  const hide = useCallback((id: string) => setEntries((current) => current.filter((entry) => entry.id !== id)), []);
  const layers = useMemo(() => ({ rootRef, show, hide }), [show, hide]);
  const topModal = entries.findLastIndex(({ isModal }) => isModal);

  return (
    <LayersContext.Provider value={layers}>
      <View ref={rootRef} collapsable={false} style={styles.root}>
        {/* INVARIANT: a screen reader reaches nothing behind the topmost modal layer. */}
        {/* WHY: without `collapsable={false}` React Native flattens the view while the prop below is "auto". A layer
            that opens or closes then moves every screen to another native parent, off the window and back. */}
        <View
          collapsable={false}
          importantForAccessibility={topModal >= 0 ? "no-hide-descendants" : "auto"}
          style={styles.root}
        >
          {children}
        </View>
        {entries.map(({ id, content }, index) => (
          <View
            key={id}
            collapsable={false}
            importantForAccessibility={index < topModal ? "no-hide-descendants" : "auto"}
            pointerEvents="box-none"
            style={StyleSheet.absoluteFill}
          >
            {content}
          </View>
        ))}
      </View>
    </LayersContext.Provider>
  );
}

export type LayerProps = {
  /** False for a layer that only shows something and takes no touch. */
  isModal?: boolean;
  children: ReactNode;
};

/** Draws its children over the whole app, above the layers opened before it. */
export function Layer({ isModal = true, children }: LayerProps) {
  const id = useId();
  const { show, hide } = useLayers();

  useLayoutEffect(() => show({ id, isModal, content: children }), [show, id, isModal, children]);
  useLayoutEffect(() => () => hide(id), [hide, id]);
  return null;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
