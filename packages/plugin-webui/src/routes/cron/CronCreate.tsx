import { useNavigate } from '@solidjs/router';
import type { JSX } from 'solid-js';
import { cron } from '@/api/resources';
import {
  DetailBody,
  DetailHeader,
  DetailTitle,
} from '@/components/detailView';
import { AutomationForm } from '@/routes/automation/AutomationForm';
import type { AutomationValues } from '@/routes/automation/AutomationForm';

export function CronCreate(): JSX.Element {
  const navigate = useNavigate();

  const create = async (values: AutomationValues): Promise<void> => {
    const created = await cron.create({
      ...values,
      schedule: values.schedule ?? '',
    });
    navigate(`/cron/${encodeURIComponent(created.name)}`);
  };

  return (
    <>
      <DetailHeader>
        <DetailTitle>New cron</DetailTitle>
      </DetailHeader>
      <DetailBody>
        <AutomationForm
          withSchedule
          submitLabel="Create cron"
          onSubmit={create}
        />
      </DetailBody>
    </>
  );
}
