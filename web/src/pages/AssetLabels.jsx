import { useResource } from '../lib/useResource.js';
import { useScope } from '../components/Shell.jsx';
import { AssetQrCode } from '../components/AssetQrCode.jsx';
import { ErrorState, Icon, Loading, PageHead } from '../components/ui.jsx';

export default function AssetLabelsPage() {
  const { business } = useScope();
  const { data: assets, loading, error, reload } = useResource('/assets', { business });

  const sortedAssets = [...(assets || [])].sort((a, b) =>
    a.code.localeCompare(b.code)
  );
  const labelPages = [];
  for (let i = 0; i < sortedAssets.length; i += 9) {
    labelPages.push(sortedAssets.slice(i, i + 9));
  }

  return (
    <div className="asset-label-page">
      <PageHead
        eyebrow="Assets · QR labels"
        title="Print QR labels"
        description="Print labels for the assets in your current company scope."
      >
        <button
          className="btn btn-primary asset-label-print-button"
          type="button"
          onClick={() => window.print()}
          disabled={loading || Boolean(error) || !sortedAssets.length}
        >
          <Icon.print /> Print labels / Save PDF
        </button>
      </PageHead>

      {loading ? (
        <Loading label="Loading assets" />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : sortedAssets.length === 0 ? (
        <div className="empty">
          <h4>No assets to print</h4>
          <p>Register an asset first.</p>
        </div>
      ) : (
        <>
          <p className="asset-label-print-note">
            Choose “Save as PDF” in the print dialog to create a PDF.
          </p>

          <div className="asset-qr-sheet">
            {labelPages.map((page, pageIndex) => (
              <div className="asset-qr-page" key={page[0]?.code || pageIndex}>
                {page.map((asset) => (
                  <article className="asset-qr-label" key={asset.code}>
                    <AssetQrCode code={asset.code} size={100} />
                    <div className="asset-qr-label-text">
                      <strong>{asset.code}</strong>
                      <span>{asset.assetType?.name || 'Asset'}</span>
                      <span>{asset.employee?.name ? `Employee: ${asset.employee.name}` : 'Unassigned'}</span>
                    </div>
                  </article>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}