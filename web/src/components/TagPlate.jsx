import { code39 } from '../lib/barcode.js';
import { AssetQrCode } from './AssetQrCode.jsx';

/**
 * The riveted asset tag. Renders live while the entry form is being filled and
 * prints as a physical label, so the code on screen is the code on the item.
 */
export function TagPlate({ code, org, category, acquired, custodian, station }) {
  const bars = code ? code39(code) : null;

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

      {bars ? (
        <div className="tag-bars">
          <svg viewBox={`0 0 ${bars.width} 100`} preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
            {bars.bars.map((b, i) => (
              <rect key={i} x={b.x} y="0" width={b.width} height="100" fill="#0B1B26" />
            ))}
          </svg>
        </div>
      ) : (
        <div className="tag-bars empty">Enter the asset code</div>
      )}

      {code && (
        <div className="tag-qr" aria-label="Asset QR code">
          <AssetQrCode code={code} size={88} />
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
