import { sampleEventDay } from '../../../utils/sample-event-day';
import { PreviewTemplate } from './preview-template';

// Built ahead of time, the page would keep the sample day of the last deploy.
export const dynamic = 'force-dynamic';

export default function PreviewTemplatePage() {
  return <PreviewTemplate sampleDay={sampleEventDay()} />;
}
