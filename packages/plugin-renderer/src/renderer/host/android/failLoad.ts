import { getErrorRecordByDescription } from 'chromium-net-errors';

const PREFIX = /^(net::)?ERR_/;
const FAILED = -2;

export type FailLoadDetails = {
  errorCode: number;
  errorDescription: string;
};

/** Android names a failed load; the renderer tells the errors apart by Chromium's number for that name. */
export function failLoadDetails(description: string): FailLoadDetails {
  const name = description.trim().replace(
    PREFIX,
    '',
  );
  const record = getErrorRecordByDescription(name);
  if (record === undefined) {
    return {
      errorCode: FAILED,
      errorDescription: 'FAILED',
    };
  }
  return {
    errorCode: record.code,
    errorDescription: record.description,
  };
}
