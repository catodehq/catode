import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { describeError } from '@/api/client';
import {
  channels,
  cron,
  layouts,
  lock,
  notifications,
  outputs,
  system,
  webhooks,
} from '@/api/resources';
import { ContentColumn } from '@/components/shell';
import { Card } from '@/components/ui/Card';
import { createLiveQuery } from '@/lib/createLiveQuery';
import { createLiveResource } from '@/lib/createLiveResource';
import { createPolledResource } from '@/lib/createPolledResource';
import {
  countOf,
  formatUptime,
} from '@/lib/format';
import { AutomationCard } from '@/routes/dashboard/AutomationCard';
import { DeviceCard } from '@/routes/dashboard/DeviceCard';
import { LayoutsCard } from '@/routes/dashboard/LayoutsCard';
import { LockCard } from '@/routes/dashboard/LockCard';
import { NotifyCard } from '@/routes/dashboard/NotifyCard';
import { OutputsCard } from '@/routes/dashboard/OutputsCard';
import {
  Dot,
  Grid,
  Hero,
  HeroName,
  HeroSub,
  Page,
  Pill,
  Pills,
} from '@/routes/dashboard/parts';
import { ScreenshotCard } from '@/routes/dashboard/ScreenshotCard';
import { isFlashEntry } from '@/routes/outputs/context';

const UPTIME_MS = 5_000;

export function Dashboard(): JSX.Element {
  const [info] = createPolledResource(
    system.info,
    UPTIME_MS,
  );
  const outputList = createLiveResource(
    outputs.list,
    ['outputs'],
  );
  const layoutList = createLiveResource(
    layouts.list,
    ['layouts'],
  );
  const lockState = createLiveResource(
    lock.get,
    ['lock'],
  );
  const notificationList = createLiveResource(
    notifications.list,
    ['notifications'],
  );
  const channelList = createLiveResource(
    channels.list,
    ['channels'],
  );
  const cronList = createLiveResource(
    cron.list,
    ['cron'],
  );
  const webhookList = createLiveResource(
    webhooks.list,
    ['webhooks'],
  );
  const latestShots = createLiveQuery('screenshots:latest-per-renderer');

  const visibleLayouts = () => (layoutList() ?? []).filter((layout) => layout.visible).length;
  const displayingCount = () => (outputList() ?? []).filter((entry) => !isFlashEntry(entry)).length;
  const flashingCount = () => (outputList() ?? []).filter(isFlashEntry).length;

  return (
    <ContentColumn>
      <Page>
        <Show when={info.error}>
          <Card tone="danger">{describeError(info.error)}</Card>
        </Show>

        <Hero>
          <div>
            <HeroName>{info()?.name ?? 'catode'}</HeroName>
            <HeroSub>
              {info() ? `${info()?.hostname ?? ''} · up ${formatUptime(info()?.uptime ?? 0)}` : 'Connecting to the gateway…'}
            </HeroSub>
          </div>
          <Pills>
            <Show
              when={info()}
              fallback={(
                <Pill tone="bad">
                  <Dot />
                  Offline
                </Pill>
              )}
            >
              <Pill tone="ok">
                <Dot />
                Online
              </Pill>
            </Show>
            <Show
              when={lockState()?.locked}
              fallback={<Pill>Unlocked</Pill>}
            >
              <Pill tone="warn">Locked</Pill>
            </Show>
            <Pill>
              {`${countOf(
                displayingCount(),
                'output',
              )} live`}
            </Pill>
            <Show when={flashingCount() > 0}>
              <Pill tone="warn">{`${flashingCount().toString()} flashing`}</Pill>
            </Show>
            <Pill>{`${visibleLayouts().toString()} / ${(layoutList()?.length ?? 0).toString()} layouts visible`}</Pill>
          </Pills>
        </Hero>

        <Grid>
          <ScreenshotCard latestPerRenderer={latestShots()} />
          <DeviceCard info={info()} />
          <OutputsCard
            list={outputList()}
            channels={channelList()}
          />
          <LayoutsCard list={layoutList()} />
          <LockCard state={lockState()} />
          <NotifyCard list={notificationList()} />
          <AutomationCard
            crons={cronList()}
            webhooks={webhookList()}
          />
        </Grid>
      </Page>
    </ContentColumn>
  );
}
