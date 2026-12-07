import { useParams } from 'react-router-dom';
import { useResource } from '../lib/useResource.js';
import { AssetQrCode } from '../components/AssetQrCode.jsx';
import { Card, ErrorState, Loading, PageHead, StatusPill } from '../components/ui.jsx';
import { fdate, money } from '../lib/format.js';

export default function AssetDetailPage() {
  const { code } = useParams();
  const { data: asset, loading, error, reload } = useResource(
    `/assets/${encodeURIComponent(code)}`
  );

  if (loading) return <Loading label="Loading asset details" />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!asset) return null;

  const details = [
    ['Category', asset.assetType?.name],
    ['Business', asset.business?.name],
    ['Status', <StatusPill status={asset.status} />],
    ['Custodian', asset.employee?.name],
    ['Location', asset.currentStation?.name],
    ['Description', asset.detail || asset.laptopName],
    ['Acquired', fdate(asset.procurementDate)],
    ['Cost', money(asset.cost)],
  ];

  return (
    <div>
      <PageHead
        eyebrow="Asset"
        title={asset.code}
        description="Asset information from the register."
      />

      <div className="split">
        <Card title="Asset details">
          <div className="asset-detail-list">
            {details.map(([label, value]) => (
              <div className="asset-detail-row" key={label}>
                <span>{label}</span>
                <strong>{value || '—'}</strong>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Asset QR code">
          <div className="asset-detail-qr">
            <AssetQrCode code={asset.code} size={180} />
          </div>
          <div className="sub">
            Scan this code to open this asset page.
          </div>
        </Card>
      </div>
    </div>
  );
}