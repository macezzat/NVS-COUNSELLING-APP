import { Suspense } from "react";
import { RecordPage } from "@/components/hr/RecordPage";
import { PageLoading } from "@/components/PageLoading";

/** The current record of a member of staff: HR for everyone, each person for themselves. */
export default function StaffRecordPage(props: PageProps<"/[lang]/hr/[staff]">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <RecordPage params={props.params} archive={false} />
    </Suspense>
  );
}
