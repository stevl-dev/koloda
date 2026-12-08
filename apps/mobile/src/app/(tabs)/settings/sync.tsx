import { ScrollView, StyleSheet } from "react-native";
import { ImageDownloadsSetting } from "../../../components/image-downloads-setting";
import { SyncPanel } from "../../../components/sync-panel";

export default function SyncSettingsScreen() {
  return (
    <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
      <SyncPanel />
      <ImageDownloadsSetting kind="images" />
      <ImageDownloadsSetting kind="media" />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 16, gap: 16 },
});
