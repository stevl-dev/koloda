import { startParamlessConversationAtom } from "@koloda/assistant-react/engine";
import { useRouter } from "expo-router";
import { useSetAtom } from "jotai";
import { NEW_CONVERSATION } from "../../../components/assistant-chat";
import { ConversationsList } from "../../../components/conversations-list";

export default function AssistantScreen() {
  const router = useRouter();
  const startNew = useSetAtom(startParamlessConversationAtom);

  return (
    <ConversationsList
      onOpen={(id) => router.push({ pathname: "/conversation/[id]", params: { id } })}
      onNew={() => {
        startNew();
        router.push({ pathname: "/conversation/[id]", params: { id: NEW_CONVERSATION } });
      }}
    />
  );
}
