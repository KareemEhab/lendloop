// Kept out of AdminView, a client module: the server page reads this list,
// and a client module's exports are only references on the server.
export const ADMIN_TABS = [
  { id: "loans", label: "Loans" },
  { id: "lenders", label: "Lenders" },
  { id: "automation", label: "Automation" },
  { id: "history", label: "History" },
] as const;
export type AdminTab = (typeof ADMIN_TABS)[number]["id"];
