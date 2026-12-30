import Link from "next/link";

/**
 * <PageTitle> — the Master Storybook crumb bar: "Rishi Terminal / <page>"
 * on the left, the page's own badges and the 9-Field Metric Registry entry
 * on the right. Server component (zero client JS).
 */
export function PageTitle({
  pageTitle,
  badges,
  registryButton,
}: {
  pageTitle: string;
  badges?: React.ReactNode;
  /** A button element (client) that opens the Metric Registry drawer. */
  registryButton?: React.ReactNode;
}) {
  return (
    <div className="v81 crumb-bar" data-page-title>
      <div>
        <Link href="/" className="crumb-home">Rishi Terminal</Link>
        <span aria-hidden="true"> / </span>
        <strong>{pageTitle}</strong>
      </div>
      <div className="crumb-side">
        {badges}
        {registryButton}
      </div>
    </div>
  );
}
