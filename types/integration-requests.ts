export const INTEGRATION_REQUEST_STATUSES = ["new", "planned", "done", "declined"] as const;
export type IntegrationRequestStatus = (typeof INTEGRATION_REQUEST_STATUSES)[number];

/** A service an account asked to have in the catalog. */
export type IntegrationRequest = {
  id: string;
  name: string;
  purpose: string | null;
  url: string | null;
  status: IntegrationRequestStatus;
  /** ISO instant. */
  createdAt: string;
};

/** What an admin reads: the request and who sent it. */
export type AdminIntegrationRequest = IntegrationRequest & {
  userId: string;
  userName: string | null;
  userEmail: string | null;
};
