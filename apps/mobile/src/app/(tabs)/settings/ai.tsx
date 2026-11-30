import { useRouter } from "expo-router";
import { AIProfilesList } from "../../../components/ai-profiles-list";

export default function AISettingsScreen() {
  const router = useRouter();

  return (
    <AIProfilesList
      onOpenProfile={(id) => router.push({ pathname: "/ai-profile/[id]", params: { id } })}
      onAdd={() => router.push("/ai-profile/new")}
      onOpenAssistant={() => router.push("/settings/assistant")}
    />
  );
}
