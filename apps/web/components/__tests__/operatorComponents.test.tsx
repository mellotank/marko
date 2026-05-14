import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AudioLevelMeter } from '@/components/AudioLevelMeter';
import { CaptionDisplay } from '@/components/CaptionDisplay';
import { CaptureStatus } from '@/components/CaptureStatus';
import { DeviceSelector } from '@/components/DeviceSelector';
import { GlossaryEditor } from '@/components/GlossaryEditor';
import { PipelineMonitor } from '@/components/PipelineMonitor';

function createAudioDevice(overrides: Partial<MediaDeviceInfo>): MediaDeviceInfo {
  return {
    deviceId: overrides.deviceId ?? 'device-1',
    groupId: overrides.groupId ?? 'group-1',
    kind: overrides.kind ?? 'audioinput',
    label: overrides.label ?? 'Studio microphone',
    toJSON: () => ({})
  } as MediaDeviceInfo;
}

describe('operator UI components', () => {
  it('renders selectable device labels and falls back for unlabeled devices', () => {
    const onSelect = vi.fn();

    render(
      <DeviceSelector
        devices={[
          createAudioDevice({ deviceId: 'known', label: 'USB Audio Interface' }),
          createAudioDevice({ deviceId: 'unknown', label: '' })
        ]}
        selectedDeviceId="known"
        onSelect={onSelect}
      />
    );

    expect(screen.getByRole('option', { name: 'USB Audio Interface' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Device unknown' })).toBeTruthy();

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'unknown' } });

    expect(onSelect).toHaveBeenCalledWith('unknown');
  });

  it('truncates long device ids when unlabeled devices expose an id', () => {
    render(
      <DeviceSelector
        devices={[createAudioDevice({ deviceId: 'abcdef1234567890zyxwvuts', label: '' })]}
        selectedDeviceId="abcdef1234567890zyxwvuts"
        onSelect={vi.fn()}
      />
    );

    expect(screen.getByRole('option', { name: 'Device abcdef12…zyxwvuts' })).toBeTruthy();
  });

  it('shows a disabled no-device option when no inputs are available', () => {
    render(<DeviceSelector devices={[]} selectedDeviceId={null} onSelect={vi.fn()} />);

    expect((screen.getByRole('combobox') as HTMLSelectElement).disabled).toBe(true);
    expect(screen.getByRole('option', { name: 'No audio devices found' })).toBeTruthy();
  });

  it('clamps inactive audio levels to zero', () => {
    render(<AudioLevelMeter level={88} active={false} />);

    expect(screen.getByRole('meter', { name: 'Microphone input level' }).getAttribute('aria-valuenow')).toBe('0');
    expect(screen.getByText('0%')).toBeTruthy();
  });

  it('renders human-readable capture and relay statuses', () => {
    render(<CaptureStatus captureState="requesting_permission" wsState="reconnecting" />);

    expect(screen.getByText('Requesting permission…')).toBeTruthy();
    expect(screen.getByText('Reconnecting')).toBeTruthy();
  });

  it('parses a valid glossary and exposes serialized text', () => {
    const onGlossaryChange = vi.fn();
    render(<GlossaryEditor onGlossaryChange={onGlossaryChange} initialText="ธรรม | Dhamma | keep transliterated" />);

    fireEvent.click(screen.getByRole('button', { name: 'Parse glossary' }));

    expect(screen.getByText('1 entry ready')).toBeTruthy();
    expect(onGlossaryChange).toHaveBeenCalledWith('ธรรม | Dhamma | keep transliterated');
  });

  it('shows glossary parse errors and blocks application with null', () => {
    const onGlossaryChange = vi.fn();
    render(<GlossaryEditor onGlossaryChange={onGlossaryChange} initialText="missing separator" />);

    fireEvent.click(screen.getByRole('button', { name: 'Parse glossary' }));

    expect(screen.getByText('1 parse error')).toBeTruthy();
    expect(screen.getByText('Line 1: missing separator')).toBeTruthy();
    expect(onGlossaryChange).toHaveBeenCalledWith(null);
  });

  it('renders derived mic status and relay/provider/broadcast pipeline stages', () => {
    render(
      <PipelineMonitor
        captureState="capturing"
        stages={[
          { stage: 'relay', state: 'connected', message: 'Relay socket active' },
          { stage: 'provider', state: 'degraded', message: 'Gemini session warming up' },
          { stage: 'broadcast', state: 'error', message: 'No subscribers acknowledged' }
        ]}
      />
    );

    expect(screen.getByLabelText('Mic Connected')).toBeTruthy();
    expect(screen.getByText('Audio capture active')).toBeTruthy();
    expect(screen.getByText('Relay socket active')).toBeTruthy();
    expect(screen.getByText('Gemini session warming up')).toBeTruthy();
    expect(screen.getByText('No subscribers acknowledged')).toBeTruthy();
  });

  it('renders interim captions separately from final captions', () => {
    render(<CaptionDisplay interimCaption="God is love…" finalCaptions={['God is love.', 'Let us pray.']} />);

    expect(screen.getByLabelText('Interim translation').textContent).toBe('God is love…');
    expect(screen.getByText('God is love.')).toBeTruthy();
    expect(screen.getByText('Let us pray.')).toBeTruthy();
  });
});
