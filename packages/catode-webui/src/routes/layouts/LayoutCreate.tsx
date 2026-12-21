import { useNavigate } from '@solidjs/router';
import type { JSX } from 'solid-js';
import { layouts } from '@/api/resources';
import type { LayoutInput } from '@/api/types';
import {
  DetailBody,
  DetailHeader,
  DetailTitle,
} from '@/components/detailView';
import { LayoutForm } from '@/routes/layouts/LayoutForm';

export function LayoutCreate(): JSX.Element {
  const navigate = useNavigate();

  const create = async (values: LayoutInput): Promise<void> => {
    const created = await layouts.create(values);
    navigate(`/layouts/${encodeURIComponent(created.name)}`);
  };

  return (
    <>
      <DetailHeader>
        <DetailTitle>New layout</DetailTitle>
      </DetailHeader>
      <DetailBody>
        <LayoutForm
          submitLabel="Create layout"
          onSubmit={create}
        />
      </DetailBody>
    </>
  );
}
