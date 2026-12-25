import { LearnedToday, Lessons, useLessonBackConfirmation, useLessonIntroOnboarding } from "@koloda/srs-react";
import { Layout, useRouteFocus } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_/dashboard")({
  component: DashboardRoute,
  loader: async ({ context: { queryClient, queries } }) => {
    const { getLessonsQuery, getTodayReviewTotalsQuery } = queries;
    await Promise.all([
      queryClient.ensureQueryData(getLessonsQuery()),
      queryClient.ensureQueryData(getTodayReviewTotalsQuery()),
    ]);
    return { title: msg`title.dashboard` };
  },
});

function DashboardRoute() {
  const ref = useRouteFocus();
  useLessonIntroOnboarding();
  useLessonBackConfirmation();

  return (
    <>
      <Layout.Sidebar>
        <LearnedToday />
      </Layout.Sidebar>
      <Layout.Content isAlwaysVisible>
        <Layout.Container ref={ref} tabIndex={-1}>
          <Lessons />
        </Layout.Container>
      </Layout.Content>
    </>
  );
}
