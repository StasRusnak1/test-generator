import { GenerationRunDetailsPageContent } from "@/components/generation-runs/GenerationRunDetailsPageContent";

type GenerationRunDetailsPageProps = {
  params: Promise<{
    id: string;
  }>;
};

export default async function GenerationRunDetailsPage({
  params,
}: GenerationRunDetailsPageProps) {
  const { id } = await params;

  return <GenerationRunDetailsPageContent runId={id} />;
}
