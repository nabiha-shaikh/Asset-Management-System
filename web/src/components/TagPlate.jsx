import { AssetQrCode } from './AssetQrCode.jsx';

/**
 * The riveted asset tag. Renders live while the entry form is being filled and
 * prints as a physical label, so the code on screen is the code on the item.
 */
export function TagPlate({ code, org, category, acquired, custodian, station }) {
  

  return (
    <div className="tag-plate">
      <span className="rivet tl" /><span className="rivet tr" />
      <span className="rivet bl" /><span className="rivet br" />

      <div className="tag-top">
        <span className="lbl">Property of</span>
        <span className="org">{org || '—'}</span>
      </div>

      <div className={'tag-code' + (code ? '' : ' placeholder')}>
        {code || 'Code pending'}
      </div>

  {code && (
  <div className="tag-qr" aria-label="Asset QR code">
    <AssetQrCode code={code} size={120} />
  </div>
  )}

      <div className="tag-meta">
        <div><div className="k">Category</div><div className="v">{category || '—'}</div></div>
        <div><div className="k">Acquired</div><div className="v">{acquired || '—'}</div></div>
        <div><div className="k">Custodian</div><div className="v">{custodian || '—'}</div></div>
        <div><div className="k">Station</div><div className="v">{station || '—'}</div></div>
      </div>
    </div>
  );
}
