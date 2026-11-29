import { ResultDetailsPageContent } from "@/components/results/ResultDetailsPageContent";

type ResultPageProps = {
  params: Promise<{
    resultId: string;
  }>;
};

export default async function ResultPage({ params }: ResultPageProps) {
  const { resultId } = await params;

  return <ResultDetailsPageContent resultId={resultId} />;
}
