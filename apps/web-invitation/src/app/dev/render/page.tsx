import { assertDevOnly } from './dev-guard';
import { RenderFixture } from './render-fixture';

export const metadata = { title: 'Dev render fixture', robots: { index: false, follow: false } };

export default function DevRenderPage() {
  assertDevOnly();
  return <RenderFixture />;
}
