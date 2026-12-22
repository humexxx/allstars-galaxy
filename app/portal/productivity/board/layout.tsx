import type { ReactNode } from "react";

import { PortalPageContainer } from "@/components/portal/page-container";

export default function BoardLayout({ children }: { children: ReactNode }): React.ReactElement {
  return (
    <div className="@container/board flex flex-1 flex-col">
      <PortalPageContainer>{children}</PortalPageContainer>
    </div>
  );
}
