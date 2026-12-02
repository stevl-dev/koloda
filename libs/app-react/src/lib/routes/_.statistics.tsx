import { Statistics } from "@koloda/srs-react";
import { Layout } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_/statistics")({
  component: StatisticsRoute,
  loader: async ({ context: { queryClient, queries } }) => {
    const { getDecksQuery, getStatisticsQuery } = queries;
    await Promise.all([
      queryClient.ensureQueryData(getDecksQuery()),
      queryClient.ensureQueryData(getStatisticsQuery({})),
    ]);
    return { title: msg`title.statistics` };
  },
});

function StatisticsRoute() {
  return (
    <Layout.Content isAlwaysVisible>
      <Statistics />
    </Layout.Content>
  );
}
