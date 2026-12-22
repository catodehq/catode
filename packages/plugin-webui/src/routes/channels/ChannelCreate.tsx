import { useNavigate } from '@solidjs/router';
import type { JSX } from 'solid-js';
import { channels } from '@/api/resources';
import {
  DetailBody,
  DetailHeader,
  DetailTitle,
} from '@/components/detailView';
import { ChannelForm } from '@/routes/channels/ChannelForm';
import type { ChannelFormValues } from '@/routes/channels/ChannelForm';

export function ChannelCreate(): JSX.Element {
  const navigate = useNavigate();

  const create = async (values: ChannelFormValues): Promise<void> => {
    const created = await channels.create(values);
    navigate(`/channels/${encodeURIComponent(created.name)}`);
  };

  return (
    <>
      <DetailHeader>
        <DetailTitle>New channel</DetailTitle>
      </DetailHeader>
      <DetailBody>
        <ChannelForm
          submitLabel="Create channel"
          onSubmit={create}
        />
      </DetailBody>
    </>
  );
}
