import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { hostInfo } from '@/api/resources';
import type {
  DeviceInfo,
  HostInfo,
} from '@/api/types';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { createLiveResource } from '@/lib/createLiveResource';
import {
  formatBytes,
  formatUptime,
} from '@/lib/format';
import {
  Panel,
  PanelBody,
  PanelHeader,
  PanelTitle,
  StatLabel,
  Stats,
  StatValue,
} from '@/routes/dashboard/parts';

const primaryAddress = (info: HostInfo): string => {
  const primary = info.network.interfaces.find((iface) => iface.primary) ?? info.network.interfaces[0];
  const v4 = primary?.addresses.find((address) => address.family === 'IPv4');
  return v4 !== undefined && primary !== undefined ? `${v4.address} (${primary.name})` : '—';
};

const osLabel = (info: HostInfo): string => {
  if (info.os === null) {
    return '—';
  }
  return [
    info.os.dist ?? info.os.os,
    info.os.release,
  ].filter(Boolean).join(' ');
};

export function DeviceCard(props: { info: DeviceInfo | undefined }): JSX.Element {
  const host = createLiveResource(
    hostInfo.get,
    ['host-info'],
  );

  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>
          <MaterialSymbol
            size={16}
            symbol="memory"
          />
          Device
        </PanelTitle>
      </PanelHeader>
      <PanelBody>
        <Stats>
          <StatLabel>Name</StatLabel>
          <StatValue>{props.info?.name ?? '—'}</StatValue>
          <StatLabel>Hostname</StatLabel>
          <StatValue>{props.info?.hostname ?? '—'}</StatValue>
          <StatLabel>Uptime</StatLabel>
          <StatValue>{props.info ? formatUptime(props.info.uptime) : '—'}</StatValue>
          <Show when={host()}>
            {(h) => (
              <>
                <StatLabel>Address</StatLabel>
                <StatValue>{primaryAddress(h())}</StatValue>
                <StatLabel>OS</StatLabel>
                <StatValue>{osLabel(h())}</StatValue>
                <StatLabel>CPU</StatLabel>
                <StatValue>
                  {h().cpu ? `${h().cpu?.cpuDesc ?? h().cpu?.hardwareDesc ?? h().cpu?.arch ?? ''} · ${(h().cpu?.cores ?? 0).toString()} cores` : '—'}
                </StatValue>
                <StatLabel>Memory</StatLabel>
                <StatValue>{h().cpu ? formatBytes(h().cpu?.totalMemory ?? 0) : '—'}</StatValue>
              </>
            )}
          </Show>
        </Stats>
      </PanelBody>
    </Panel>
  );
}
