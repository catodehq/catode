import { useNavigate } from '@solidjs/router';
import type { JSX } from 'solid-js';
import { webhooks } from '@/api/resources';
import {
  DetailBody,
  DetailHeader,
  DetailTitle,
} from '@/components/detailView';
import { AutomationForm } from '@/routes/automation/AutomationForm';
import type { AutomationValues } from '@/routes/automation/AutomationForm';

export function WebhookCreate(): JSX.Element {
  const navigate = useNavigate();

  const create = async (values: AutomationValues): Promise<void> => {
    const created = await webhooks.create(values);
    navigate(`/webhooks/${encodeURIComponent(created.name)}`);
  };

  return (
    <>
      <DetailHeader>
        <DetailTitle>New webhook</DetailTitle>
      </DetailHeader>
      <DetailBody>
        <AutomationForm
          withSchedule={false}
          submitLabel="Create webhook"
          onSubmit={create}
        />
      </DetailBody>
    </>
  );
}
