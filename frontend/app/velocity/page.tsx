import { PitcherMeta } from "@/components/live";
import { VelocityView } from "@/components/live-velocity-chart";
import { PageHeader } from "@/components/page-header";

export default function VelocityPage({ searchParams }: { searchParams: { pitcher?: string | string[] } }) {
  const selected = typeof searchParams.pitcher === "string" ? searchParams.pitcher : undefined;

  return (
    <div className="mx-auto flex max-w-350 flex-col gap-6">
      <PageHeader
        eyebrow="Analytics"
        title="Velocity & Movement"
        description="Pitch-by-pitch velocity tracking with per-arsenal breakdowns."
        meta={<PitcherMeta items={["top", "avg"]} selected={selected} />}
      />

      <VelocityView basePath="/velocity" selected={selected} />
    </div>
  );
}
