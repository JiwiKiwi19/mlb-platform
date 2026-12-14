import { PitcherMeta, StrikeZoneView } from "@/components/live";
import { PageHeader } from "@/components/page-header";

export default function StrikeZonePage({ searchParams }: { searchParams: { pitcher?: string | string[] } }) {
  const selected = typeof searchParams.pitcher === "string" ? searchParams.pitcher : undefined;

  return (
    <div className="mx-auto flex max-w-350 flex-col gap-6">
      <PageHeader
        eyebrow="Spatial"
        title="Strike Zone Intelligence"
        description="Locate every pitch within the rule-book zone, with the full pitch log alongside."
        meta={<PitcherMeta items={["inZone", "zonePct"]} selected={selected} />}
      />

      <StrikeZoneView basePath="/strike-zone" selected={selected} />
    </div>
  );
}
