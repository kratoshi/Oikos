import type { FollowUpStage } from "../../api/firstTimers";

export const FOLLOW_UP_STAGES: Array<{
  value: FollowUpStage;
  label: string;
  accent: string;
  badge: string;
}> = [
  {
    value: "new",
    label: "New",
    accent: "border-t-sky-500",
    badge: "bg-sky-100 text-sky-800",
  },
  {
    value: "contacted",
    label: "Contacted",
    accent: "border-t-amber-500",
    badge: "bg-amber-100 text-amber-800",
  },
  {
    value: "visited_called",
    label: "Visited/Called",
    accent: "border-t-violet-500",
    badge: "bg-violet-100 text-violet-800",
  },
  {
    value: "assigned",
    label: "Assigned",
    accent: "border-t-cyan-600",
    badge: "bg-cyan-100 text-cyan-800",
  },
  {
    value: "integrated",
    label: "Integrated",
    accent: "border-t-emerald-600",
    badge: "bg-emerald-100 text-emerald-800",
  },
  {
    value: "inactive",
    label: "Inactive/Lost",
    accent: "border-t-stone-500",
    badge: "bg-stone-200 text-stone-700",
  },
];

export const RELATIONSHIP_STAGES: FollowUpStage[] = ["assigned", "integrated"];
