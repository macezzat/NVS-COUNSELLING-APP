import { Suspense } from "react";
import { RecordPage } from "@/components/hr/RecordPage";
import { PageLoading } from "@/components/PageLoading";

/** The closed archive of a member of staff: Human Resources only. */
export default function StaffArchivePage(props: PageProps<"/[lang]/hr/[staff]/archive">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <RecordPage params={props.params} archive />
    </Suspense>
  );
}
