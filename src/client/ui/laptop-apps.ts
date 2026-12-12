/** The tab-bar apps that open on the laptop; kept apart from Laptop so the boot bundle need not load them. */
export type LaptopApp = "linkedout" | "work" | "payslips";

export const APP_TITLES: Record<LaptopApp, string> = { linkedout: "LinkedOut", work: "Kaam", payslips: "Paisa" };
