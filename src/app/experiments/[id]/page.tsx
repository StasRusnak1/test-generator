import { ExperimentDetailsPageContent } from "@/components/experiments/ExperimentDetailsPageContent";

type ExperimentDetailsPageProps = {
  params: Promise<{
    id: string;
  }>;
};

export default async function ExperimentDetailsPage({
  params,
}: ExperimentDetailsPageProps) {
  const { id } = await params;

  return <ExperimentDetailsPageContent experimentId={decodeURIComponent(id)} />;
}
