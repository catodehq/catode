import { useNavigate } from '@solidjs/router';
import type { JSX } from 'solid-js';
import { scripts } from '@/api/resources';
import type { ScriptInput } from '@/api/types';
import {
  DetailBody,
  DetailHeader,
  DetailTitle,
} from '@/components/detailView';
import { ScriptForm } from '@/routes/scripts/ScriptForm';

export function ScriptCreate(): JSX.Element {
  const navigate = useNavigate();

  const create = async (values: ScriptInput): Promise<void> => {
    const created = await scripts.create(values);
    navigate(`/scripts/${encodeURIComponent(created.name)}`);
  };

  return (
    <>
      <DetailHeader>
        <DetailTitle>New script</DetailTitle>
      </DetailHeader>
      <DetailBody>
        <ScriptForm
          submitLabel="Create script"
          onSubmit={create}
        />
      </DetailBody>
    </>
  );
}
