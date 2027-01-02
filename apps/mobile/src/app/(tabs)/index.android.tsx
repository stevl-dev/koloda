import { useRouter } from "expo-router";
import { LessonsList } from "../../components/lessons-list";

export default function LessonsTab() {
  const router = useRouter();

  return (
    <LessonsList
      onStart={(type, deckId) =>
        router.push({ pathname: "/lesson", params: deckId === null ? { type } : { type, deckId } })
      }
    />
  );
}
