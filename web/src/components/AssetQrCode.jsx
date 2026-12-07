import { QRCodeSVG } from 'qrcode.react';

export function assetUrl(code) {
  return new URL(
    `/assets/${encodeURIComponent(code)}`,
    window.location.origin
  ).toString();
}

export function AssetQrCode({ code, size = 96 }) {
  if (!code) return null;

  return (
    <QRCodeSVG
      value={assetUrl(code)}
      size={size}
      level="M"
      includeMargin
    />
  );
}