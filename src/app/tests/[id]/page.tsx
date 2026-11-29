import { TestDetailsPageContent } from "@/components/tests/TestDetailsPageContent";

type TestDetailsPageProps = {
  params: Promise<{
    id: string;
  }>;
};

export default async function TestDetailsPage({
  params,
}: TestDetailsPageProps) {
  const { id } = await params;

  return <TestDetailsPageContent testId={id} />;
}
