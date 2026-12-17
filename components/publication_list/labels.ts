import type { PublicationStatus } from "@/types/enums";

export const STATUS_LABEL: Record<PublicationStatus, string> = {
  draft: "Draft",
  unlisted: "Unlisted",
  live: "Live",
  archived: "Archived",
};

export const STATUS_HELP: Record<PublicationStatus, string> = {
  draft: "Only your team can see it",
  unlisted: "Anyone with the link",
  live: "Public and embeddable",
  archived: "Hidden from lists and readers",
};
