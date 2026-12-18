import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/page_header";
import { publication_tabs, type PublicationTab } from "@/common/publication_tabs";

type PublicationHeaderProps = { ws: string; id: string; name: ReactNode; tab: PublicationTab; description?: ReactNode; actions?: ReactNode };

/** The heading of every publication page: back to Publications, the name, and the publication's tabs. */
export function PublicationHeader({ ws, id, name, tab, description, actions }: PublicationHeaderProps) {
  return (
    <PageHeader
      crumbs={
        <>
          <Link href={`/w/${ws}`}>Publications</Link> /
        </>
      }
      title={name}
      description={description}
      actions={actions}
      tabs={publication_tabs(`/w/${ws}/p/${id}`, tab)}
    />
  );
}
