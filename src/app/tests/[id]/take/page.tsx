import { TakeTestPageContent } from "@/components/tests/TakeTestPageContent";

type TakeTestPageProps = {
  params: Promise<{
    id: string;
  }>;
};

export default async function TakeTestPage({ params }: TakeTestPageProps) {
  const { id } = await params;

  return <TakeTestPageContent testId={id} />;
}
