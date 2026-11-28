export type OutlookCandidate = {
  id: string;
  sender: string;
  title: string;
  receivedAt: string;
  url: string;
  summary: string;
  projectIds: string[];
};

export type OutlookState = {
  configured: boolean;
  state: "disconnected" | "connected" | "reconnect" | "retry";
  lastChecked: string | null;
  candidates: OutlookCandidate[];
};
