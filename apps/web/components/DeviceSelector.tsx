import React from 'react';

const DEVICE_ID_PREVIEW_LENGTH = 8;

function formatDeviceLabel(device: MediaDeviceInfo): string {
  if (device.label) {
    return device.label;
  }

  if (!device.deviceId) {
    return 'Unlabeled audio input';
  }

  if (device.deviceId.length <= DEVICE_ID_PREVIEW_LENGTH * 2) {
    return `Device ${device.deviceId}`;
  }

  return `Device ${device.deviceId.slice(0, DEVICE_ID_PREVIEW_LENGTH)}…${device.deviceId.slice(-DEVICE_ID_PREVIEW_LENGTH)}`;
}

interface DeviceSelectorProps {
  devices: MediaDeviceInfo[];
  selectedDeviceId: string | null;
  onSelect: (id: string) => void;
  disabled?: boolean;
}

export function DeviceSelector({ devices, selectedDeviceId, onSelect, disabled = false }: DeviceSelectorProps) {
  const hasDevices = devices.length > 0;

  return (
    <label style={{ display: 'grid', gap: '0.5rem' }}>
      <span style={{ fontWeight: 600 }}>Audio input device</span>
      <select
        value={selectedDeviceId ?? ''}
        onChange={(event) => onSelect(event.target.value)}
        disabled={disabled || !hasDevices}
        style={{
          width: '100%',
          border: '1px solid #cbd5e1',
          borderRadius: '0.5rem',
          padding: '0.75rem',
          fontSize: '1rem'
        }}
      >
        {!hasDevices ? (
          <option value="" disabled>
            No audio devices found
          </option>
        ) : (
          devices.map((device) => (
            <option key={device.deviceId} value={device.deviceId}>
              {formatDeviceLabel(device)}
            </option>
          ))
        )}
      </select>
    </label>
  );
}
