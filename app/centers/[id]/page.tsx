import NexusScreen from "../../components/site-pages";

export default async function CenterProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <NexusScreen screen="center-detail" centerId={id} />;
}
