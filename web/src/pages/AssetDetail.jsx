import { useParams } from 'react-router-dom';
import { useResource } from '../lib/useResource.js';
import { AssetQrCode } from '../components/AssetQrCode.jsx';
import { AssetCredentialsAction } from '../components/AssetCredentialsForm.jsx';
import { Card, ErrorState, Icon, Loading, PageHead } from '../components/ui.jsx';
import { useAuth } from '../components/Shell.jsx';
import { fdate, today } from '../lib/format.js';

export default function AssetDetailPage() {
  const { code } = useParams();
  const { user } = useAuth();
  const { data: asset, loading, error, reload } = useResource(
    `/assets/${encodeURIComponent(code)}`
  );

  if (loading) return <Loading label="Loading asset details" />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!asset) return null;

  const receiptDetails = [
    ['Equipment', asset.laptopName || asset.assetType?.name],
    ['Asset code', asset.code],
    ['Category', asset.assetType?.name],
    ['Custodian', asset.employee?.name],
    ['Department', asset.employee?.dept],
    ['Business', asset.business?.name],
    ['Location', asset.currentStation?.name],
    ['Status', asset.status],
    ['Procurement date', fdate(asset.procurementDate)],
    ['Description', asset.detail],
    ['Receipt date', fdate(today())],
  ];

  return (
    <div className="asset-receipt-page">
      <PageHead
        eyebrow="Asset receipt"
        title={asset.code}
        description="Custody receipt generated from the current asset register."
      >
        <button className="btn btn-primary" type="button" onClick={() => window.print()}>
          <Icon.print /> Print receipt
        </button>
        {user?.role === 'ADMIN' && <AssetCredentialsAction code={asset.code} />}
      </PageHead>

      <Card
        title="Asset custody receipt"
        sub="Confirm the asset and current custodian against the register."
        className="asset-receipt-card"
      >
        <div className="asset-receipt-grid">
          <div className="asset-receipt-details">
            {receiptDetails.map(([label, value]) => (
              <div className="asset-receipt-row" key={label}>
                <span>{label}</span>
                <strong>{value || '—'}</strong>
              </div>
            ))}
          </div>
          <div className="asset-receipt-qr">
            <AssetQrCode code={asset.code} size={150} />
            <span>Scan to verify asset</span>
          </div>
        </div>

        <div className="asset-receipt-signatures">
          <div className="asset-receipt-signature">Received by · {asset.employee?.name || 'Custodian'}</div>
          <div className="asset-receipt-signature">Issued by</div>
        </div>

        <p className="asset-receipt-security">
          Laptop passwords are not printed on receipts. Administrators can access them in the protected Credentials portal.
        </p>
      </Card>
    </div>
  );
}